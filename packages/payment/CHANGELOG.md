## @lunora/payment [1.0.0-alpha.291](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.290...@lunora/payment@1.0.0-alpha.291) (2026-12-22)

- build(deps)!: update dependencies and fix all audit findings (#2113)

## @lunora/payment [1.0.0-alpha.290](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.289...@lunora/payment@1.0.0-alpha.290) (2026-12-22)

- fix(payment): stop recording unpaid autumn top-ups as revenue (#2088)

## @lunora/payment [1.0.0-alpha.289](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.288...@lunora/payment@1.0.0-alpha.289) (2026-12-22)

- release every package

## @lunora/payment [1.0.0-alpha.288](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.287...@lunora/payment@1.0.0-alpha.288) (2026-12-16)

- feat(server): add forbid() policies and nudge towards rls("required") (#1901)

## @lunora/payment [1.0.0-alpha.287](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.286...@lunora/payment@1.0.0-alpha.287) (2026-12-05)

- fix: make names, errors and signatures consistent across packages (#1844)

## @lunora/payment [1.0.0-alpha.286](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.285...@lunora/payment@1.0.0-alpha.286) (2026-12-04)

- feat(payment)!: gate the dev provider on the shared dev rule (#1841)

## @lunora/payment [1.0.0-alpha.285](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.284...@lunora/payment@1.0.0-alpha.285) (2026-12-04)

- feat(payment): add an offline dev payment provider (#1838)

## @lunora/payment [1.0.0-alpha.284](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.283...@lunora/payment@1.0.0-alpha.284) (2026-12-01)

- deps(payment)!: move the Polar adapter to @polar-sh/sdk 1 (#1800)
- deps!: update pglite, es-module-lexer, creem and @c15t/react to their latest majors (#1794)

## @lunora/payment [1.0.0-alpha.283](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.282...@lunora/payment@1.0.0-alpha.283) (2026-11-28)

- fix(payment)!: count a refund once by naming it on the payment row (#1734)

## @lunora/payment [1.0.0-alpha.282](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.281...@lunora/payment@1.0.0-alpha.282) (2026-11-27)

- fix(payment): stop concurrent events overwriting a payment row (#1727)

## @lunora/payment [1.0.0-alpha.281](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.280...@lunora/payment@1.0.0-alpha.281) (2026-11-27)

- fix: address review findings on the dispute, audit and sdk-stamp changes (#1724)

## @lunora/payment [1.0.0-alpha.280](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.279...@lunora/payment@1.0.0-alpha.280) (2026-11-27)

- fix(payment): count a lost dispute and a refund on one payment (#1719)

## @lunora/payment [1.0.0-alpha.279](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.278...@lunora/payment@1.0.0-alpha.279) (2026-11-25)

- feat(payment)!: add getSubscriptionStatus, a live provider read (#1706)

## @lunora/payment [1.0.0-alpha.278](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.277...@lunora/payment@1.0.0-alpha.278) (2026-11-24)

- feat(payment)!: add scoped facade for server work (#1704)

## @lunora/payment [1.0.0-alpha.277](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.276...@lunora/payment@1.0.0-alpha.277) (2026-11-24)

- fix(advisor): let reviewed WARN and INFO findings be accepted (#1685)

## @lunora/payment [1.0.0-alpha.276](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.275...@lunora/payment@1.0.0-alpha.276) (2026-11-23)

- fix(payment)!: stop double refunds and a paid subscriber losing access (#1653)

## @lunora/payment [1.0.0-alpha.275](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.274...@lunora/payment@1.0.0-alpha.275) (2026-11-17)

- fix(payment): bound the usage sweep's scan of deferred rows (#1611)

## @lunora/payment [1.0.0-alpha.274](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.273...@lunora/payment@1.0.0-alpha.274) (2026-11-16)

- fix(payment)!: keep Stripe usage unreported when no customer exists (#1567)

## @lunora/payment [1.0.0-alpha.273](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.272...@lunora/payment@1.0.0-alpha.273) (2026-11-14)

- fix(payment): send checkout quantity to Polar as seats (#1563)
- fix(payment): retry a Stripe checkout that replays a finished session (#1571)
- fix(payment): report a replayed refund to the observer (#1573)
- fix(payment): merge same-state past_due and paused subscription events (#1556)
- fix(payment): ignore non-payment Stripe checkout sessions (#1558)

## @lunora/payment [1.0.0-alpha.272](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.271...@lunora/payment@1.0.0-alpha.272) (2026-11-13)

- security(payment)!: owner-checked subscription changes, replace the raw adapter with provider (#1544)

## @lunora/payment [1.0.0-alpha.271](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.270...@lunora/payment@1.0.0-alpha.271) (2026-11-08)

- feat(payment): refuse a second live subscription per reference when asked (#1510)

## @lunora/payment [1.0.0-alpha.270](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.269...@lunora/payment@1.0.0-alpha.270) (2026-11-05)

- fix: resolve registry and saas kit defects found reviewing the bench (#1481)

## @lunora/payment [1.0.0-alpha.269](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.268...@lunora/payment@1.0.0-alpha.269) (2026-11-03)

- fix(ci): mark test fixtures so the secrets scan passes (#1470)

## @lunora/payment 1.0.0-alpha.269 (2026-11-03)

- Updated dependency @lunora/server@1.0.0-alpha.268
- Updated dependency @lunora/values@1.0.0-alpha.95

## @lunora/payment [1.0.0-alpha.268](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.267...@lunora/payment@1.0.0-alpha.268) (2026-11-03)

### Build System

* **typecheck:** check lint:types with tsrs instead of tsc ([#1450](https://github.com/anolilab/lunora/issues/1450)) ([34dab36](https://github.com/anolilab/lunora/commit/34dab36db2d19fdfa95dcedf470994fa660002b4))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.267
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.186

## @lunora/payment [1.0.0-alpha.267](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.266...@lunora/payment@1.0.0-alpha.267) (2026-11-03)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.266
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.185

## @lunora/payment [1.0.0-alpha.266](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.265...@lunora/payment@1.0.0-alpha.266) (2026-11-02)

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


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.84
* **@lunora/server:** upgraded to 1.0.0-alpha.264
* **@lunora/values:** upgraded to 1.0.0-alpha.93
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.183

## @lunora/payment [1.0.0-alpha.265](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.264...@lunora/payment@1.0.0-alpha.265) (2026-11-02)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.83
* **@lunora/server:** upgraded to 1.0.0-alpha.263
* **@lunora/values:** upgraded to 1.0.0-alpha.92
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.182

## @lunora/payment [1.0.0-alpha.264](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.263...@lunora/payment@1.0.0-alpha.264) (2026-11-02)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.82
* **@lunora/server:** upgraded to 1.0.0-alpha.262
* **@lunora/values:** upgraded to 1.0.0-alpha.91
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.181

## @lunora/payment [1.0.0-alpha.263](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.262...@lunora/payment@1.0.0-alpha.263) (2026-10-31)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.81
* **@lunora/server:** upgraded to 1.0.0-alpha.261
* **@lunora/values:** upgraded to 1.0.0-alpha.90
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.180

## @lunora/payment [1.0.0-alpha.262](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.261...@lunora/payment@1.0.0-alpha.262) (2026-10-31)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.260
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.179

## @lunora/payment [1.0.0-alpha.261](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.260...@lunora/payment@1.0.0-alpha.261) (2026-10-31)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.80
* **@lunora/server:** upgraded to 1.0.0-alpha.259
* **@lunora/values:** upgraded to 1.0.0-alpha.89
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.178

## @lunora/payment [1.0.0-alpha.260](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.259...@lunora/payment@1.0.0-alpha.260) (2026-10-30)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.79
* **@lunora/server:** upgraded to 1.0.0-alpha.258
* **@lunora/values:** upgraded to 1.0.0-alpha.88
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.177

## @lunora/payment [1.0.0-alpha.259](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.258...@lunora/payment@1.0.0-alpha.259) (2026-10-30)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.78
* **@lunora/server:** upgraded to 1.0.0-alpha.257
* **@lunora/values:** upgraded to 1.0.0-alpha.87
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.176

## @lunora/payment [1.0.0-alpha.258](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.257...@lunora/payment@1.0.0-alpha.258) (2026-10-30)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.256
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.175

## @lunora/payment [1.0.0-alpha.257](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.256...@lunora/payment@1.0.0-alpha.257) (2026-10-30)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.255
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.174

## @lunora/payment [1.0.0-alpha.255](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.254...@lunora/payment@1.0.0-alpha.255) (2026-10-30)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.253
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.172

## @lunora/payment [1.0.0-alpha.254](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.253...@lunora/payment@1.0.0-alpha.254) (2026-10-29)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.252
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.171

## @lunora/payment [1.0.0-alpha.253](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.252...@lunora/payment@1.0.0-alpha.253) (2026-10-29)

### Features

* **saas-ui,templates:** add the admin users and subscriptions views to the kit ([#1418](https://github.com/anolilab/lunora/issues/1418)) ([3159b3d](https://github.com/anolilab/lunora/commit/3159b3d6854c4997cdfe2c5f25f20cfaf428ae74))

## @lunora/payment [1.0.0-alpha.252](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.251...@lunora/payment@1.0.0-alpha.252) (2026-10-29)

### Features

* **saas-ui,templates:** add the composed SaaS kit ([#761](https://github.com/anolilab/lunora/issues/761)) ([35f662d](https://github.com/anolilab/lunora/commit/35f662d24e5992e606a86f989f55bda210dfdd11))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.251
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.170

## @lunora/payment [1.0.0-alpha.251](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.250...@lunora/payment@1.0.0-alpha.251) (2026-10-29)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.250
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.169

## @lunora/payment [1.0.0-alpha.250](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.249...@lunora/payment@1.0.0-alpha.250) (2026-10-29)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.249
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.168

## @lunora/payment [1.0.0-alpha.249](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.248...@lunora/payment@1.0.0-alpha.249) (2026-10-28)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.248

## @lunora/payment [1.0.0-alpha.248](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.247...@lunora/payment@1.0.0-alpha.248) (2026-10-28)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.247
* **@lunora/values:** upgraded to 1.0.0-alpha.85

## @lunora/payment [1.0.0-alpha.247](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.246...@lunora/payment@1.0.0-alpha.247) (2026-10-28)

### Performance Improvements

* cache hmac keys per secret on per-message paths ([#1383](https://github.com/anolilab/lunora/issues/1383)) ([4b259f8](https://github.com/anolilab/lunora/commit/4b259f8583960cf26066423f64ee10e5e0de7c85))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.246
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.167

## @lunora/payment [1.0.0-alpha.246](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.245...@lunora/payment@1.0.0-alpha.246) (2026-10-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.244
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.165

## @lunora/payment [1.0.0-alpha.245](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.244...@lunora/payment@1.0.0-alpha.245) (2026-10-27)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.73
* **@lunora/server:** upgraded to 1.0.0-alpha.243
* **@lunora/values:** upgraded to 1.0.0-alpha.83
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.164

## @lunora/payment [1.0.0-alpha.244](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.243...@lunora/payment@1.0.0-alpha.244) (2026-10-26)

### Features

* **server:** require the table for ctx.db by-id reads and writes ([#1344](https://github.com/anolilab/lunora/issues/1344)) ([97244c5](https://github.com/anolilab/lunora/commit/97244c5eae27fb0c9ab19a71e7e0b50b02b13782))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.242
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.163

## @lunora/payment [1.0.0-alpha.243](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.242...@lunora/payment@1.0.0-alpha.243) (2026-10-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.72
* **@lunora/server:** upgraded to 1.0.0-alpha.241
* **@lunora/values:** upgraded to 1.0.0-alpha.82
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.162

## @lunora/payment [1.0.0-alpha.242](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.241...@lunora/payment@1.0.0-alpha.242) (2026-10-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.240
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.161

## @lunora/payment [1.0.0-alpha.241](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.240...@lunora/payment@1.0.0-alpha.241) (2026-10-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.239
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.160

## @lunora/payment [1.0.0-alpha.240](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.239...@lunora/payment@1.0.0-alpha.240) (2026-10-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.71
* **@lunora/server:** upgraded to 1.0.0-alpha.238
* **@lunora/values:** upgraded to 1.0.0-alpha.81
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.159

## @lunora/payment [1.0.0-alpha.239](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.238...@lunora/payment@1.0.0-alpha.239) (2026-10-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.237
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.158

## @lunora/payment [1.0.0-alpha.238](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.237...@lunora/payment@1.0.0-alpha.238) (2026-10-25)

### Bug Fixes

* bug, security and perf fixes from the 2026-10-19 audit ([#1272](https://github.com/anolilab/lunora/issues/1272)) ([7f9d455](https://github.com/anolilab/lunora/commit/7f9d455405fc23686ee253a404b7e231dc5bb702))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.70
* **@lunora/server:** upgraded to 1.0.0-alpha.236
* **@lunora/values:** upgraded to 1.0.0-alpha.80
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.157

## @lunora/payment [1.0.0-alpha.237](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.236...@lunora/payment@1.0.0-alpha.237) (2026-10-24)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.69
* **@lunora/server:** upgraded to 1.0.0-alpha.235
* **@lunora/values:** upgraded to 1.0.0-alpha.79
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.156

## @lunora/payment [1.0.0-alpha.236](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.235...@lunora/payment@1.0.0-alpha.236) (2026-10-23)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.234
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.155

## @lunora/payment [1.0.0-alpha.235](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.234...@lunora/payment@1.0.0-alpha.235) (2026-10-23)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.233

## @lunora/payment [1.0.0-alpha.234](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.233...@lunora/payment@1.0.0-alpha.234) (2026-10-22)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.232
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.154

## @lunora/payment [1.0.0-alpha.233](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.232...@lunora/payment@1.0.0-alpha.233) (2026-10-22)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.231
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.153

## @lunora/payment [1.0.0-alpha.232](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.231...@lunora/payment@1.0.0-alpha.232) (2026-10-22)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.230
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.152

## @lunora/payment [1.0.0-alpha.231](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.230...@lunora/payment@1.0.0-alpha.231) (2026-10-22)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.229
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.151

## @lunora/payment [1.0.0-alpha.230](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.229...@lunora/payment@1.0.0-alpha.230) (2026-10-20)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.68
* **@lunora/server:** upgraded to 1.0.0-alpha.228
* **@lunora/values:** upgraded to 1.0.0-alpha.78
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.150

## @lunora/payment [1.0.0-alpha.229](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.228...@lunora/payment@1.0.0-alpha.229) (2026-10-20)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.227
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.149

## @lunora/payment [1.0.0-alpha.228](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.227...@lunora/payment@1.0.0-alpha.228) (2026-10-20)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.226
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.148

## @lunora/payment [1.0.0-alpha.227](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.226...@lunora/payment@1.0.0-alpha.227) (2026-10-20)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.67
* **@lunora/server:** upgraded to 1.0.0-alpha.225
* **@lunora/values:** upgraded to 1.0.0-alpha.77
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.147

## @lunora/payment [1.0.0-alpha.226](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.225...@lunora/payment@1.0.0-alpha.226) (2026-10-20)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.66
* **@lunora/server:** upgraded to 1.0.0-alpha.224
* **@lunora/values:** upgraded to 1.0.0-alpha.76
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.146

## @lunora/payment [1.0.0-alpha.225](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.224...@lunora/payment@1.0.0-alpha.225) (2026-10-19)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.65
* **@lunora/server:** upgraded to 1.0.0-alpha.223
* **@lunora/values:** upgraded to 1.0.0-alpha.75
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.145

## @lunora/payment [1.0.0-alpha.224](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.223...@lunora/payment@1.0.0-alpha.224) (2026-10-19)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.64
* **@lunora/server:** upgraded to 1.0.0-alpha.222
* **@lunora/values:** upgraded to 1.0.0-alpha.74
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.144

## @lunora/payment [1.0.0-alpha.223](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.222...@lunora/payment@1.0.0-alpha.223) (2026-10-19)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.63
* **@lunora/server:** upgraded to 1.0.0-alpha.221
* **@lunora/values:** upgraded to 1.0.0-alpha.73
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.143

## @lunora/payment [1.0.0-alpha.222](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.221...@lunora/payment@1.0.0-alpha.222) (2026-10-18)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.220

## @lunora/payment [1.0.0-alpha.221](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.220...@lunora/payment@1.0.0-alpha.221) (2026-10-18)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.218
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.141

## @lunora/payment [1.0.0-alpha.220](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.219...@lunora/payment@1.0.0-alpha.220) (2026-10-18)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.62
* **@lunora/server:** upgraded to 1.0.0-alpha.217
* **@lunora/values:** upgraded to 1.0.0-alpha.72
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.140

## @lunora/payment [1.0.0-alpha.219](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.218...@lunora/payment@1.0.0-alpha.219) (2026-10-18)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.61
* **@lunora/server:** upgraded to 1.0.0-alpha.216
* **@lunora/values:** upgraded to 1.0.0-alpha.71
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.139

## @lunora/payment [1.0.0-alpha.218](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.217...@lunora/payment@1.0.0-alpha.218) (2026-10-18)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.60
* **@lunora/server:** upgraded to 1.0.0-alpha.215
* **@lunora/values:** upgraded to 1.0.0-alpha.70
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.138

## @lunora/payment [1.0.0-alpha.217](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.216...@lunora/payment@1.0.0-alpha.217) (2026-10-18)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.214
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.137

## @lunora/payment [1.0.0-alpha.216](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.215...@lunora/payment@1.0.0-alpha.216) (2026-10-18)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.213
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.136

## @lunora/payment [1.0.0-alpha.215](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.214...@lunora/payment@1.0.0-alpha.215) (2026-10-18)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.59
* **@lunora/server:** upgraded to 1.0.0-alpha.212
* **@lunora/values:** upgraded to 1.0.0-alpha.69
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.135

## @lunora/payment [1.0.0-alpha.214](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.213...@lunora/payment@1.0.0-alpha.214) (2026-10-17)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.58
* **@lunora/server:** upgraded to 1.0.0-alpha.211
* **@lunora/values:** upgraded to 1.0.0-alpha.68
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.134

## @lunora/payment [1.0.0-alpha.213](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.212...@lunora/payment@1.0.0-alpha.213) (2026-10-17)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.210
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.133

## @lunora/payment [1.0.0-alpha.212](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.211...@lunora/payment@1.0.0-alpha.212) (2026-10-16)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.209

## @lunora/payment [1.0.0-alpha.211](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.210...@lunora/payment@1.0.0-alpha.211) (2026-10-16)

### Performance Improvements

* **payment:** look up each reference's customer once per reconcile tick ([#1221](https://github.com/anolilab/lunora/issues/1221)) ([5b0f658](https://github.com/anolilab/lunora/commit/5b0f6580bb818afaefe1d3b4b1de3984addf8d92))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.207

## @lunora/payment [1.0.0-alpha.210](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.209...@lunora/payment@1.0.0-alpha.210) (2026-10-15)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.206

## @lunora/payment [1.0.0-alpha.209](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.208...@lunora/payment@1.0.0-alpha.209) (2026-10-15)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.205

## @lunora/payment [1.0.0-alpha.208](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.207...@lunora/payment@1.0.0-alpha.208) (2026-10-15)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.204
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.131

## @lunora/payment [1.0.0-alpha.207](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.206...@lunora/payment@1.0.0-alpha.207) (2026-10-15)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.56
* **@lunora/server:** upgraded to 1.0.0-alpha.203
* **@lunora/values:** upgraded to 1.0.0-alpha.66
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.130

## @lunora/payment [1.0.0-alpha.206](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.205...@lunora/payment@1.0.0-alpha.206) (2026-10-15)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.202

## @lunora/payment [1.0.0-alpha.205](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.204...@lunora/payment@1.0.0-alpha.205) (2026-10-15)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.201
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.129

## @lunora/payment [1.0.0-alpha.204](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.203...@lunora/payment@1.0.0-alpha.204) (2026-10-15)

### Performance Improvements

* **payment:** read the current period's usage events through an index ([#1180](https://github.com/anolilab/lunora/issues/1180)) ([435a38f](https://github.com/anolilab/lunora/commit/435a38fa7b55596acb99ee86509a7a550e380e00))

## @lunora/payment [1.0.0-alpha.203](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.202...@lunora/payment@1.0.0-alpha.203) (2026-10-15)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.55
* **@lunora/server:** upgraded to 1.0.0-alpha.200
* **@lunora/values:** upgraded to 1.0.0-alpha.65
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.128

## @lunora/payment [1.0.0-alpha.202](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.201...@lunora/payment@1.0.0-alpha.202) (2026-10-14)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.199

## @lunora/payment [1.0.0-alpha.201](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.200...@lunora/payment@1.0.0-alpha.201) (2026-10-14)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.198
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.127

## @lunora/payment [1.0.0-alpha.200](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.199...@lunora/payment@1.0.0-alpha.200) (2026-10-14)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.197
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.126

## @lunora/payment [1.0.0-alpha.199](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.198...@lunora/payment@1.0.0-alpha.199) (2026-10-14)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.196
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.125

## @lunora/payment [1.0.0-alpha.198](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.197...@lunora/payment@1.0.0-alpha.198) (2026-10-14)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.54
* **@lunora/server:** upgraded to 1.0.0-alpha.195
* **@lunora/values:** upgraded to 1.0.0-alpha.64
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.124

## @lunora/payment [1.0.0-alpha.197](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.196...@lunora/payment@1.0.0-alpha.197) (2026-10-13)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.194
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.123

## @lunora/payment [1.0.0-alpha.196](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.195...@lunora/payment@1.0.0-alpha.196) (2026-10-12)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.53
* **@lunora/server:** upgraded to 1.0.0-alpha.193
* **@lunora/values:** upgraded to 1.0.0-alpha.63
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.122

## @lunora/payment [1.0.0-alpha.195](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.194...@lunora/payment@1.0.0-alpha.195) (2026-10-12)

### Bug Fixes

* **ratelimit:** make the D1-backed consume atomic with ctx.db.patchIf ([#1133](https://github.com/anolilab/lunora/issues/1133)) ([e137141](https://github.com/anolilab/lunora/commit/e137141443492eca6a7485341f4e6f8486864089))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.192
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.121

## @lunora/payment [1.0.0-alpha.194](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.193...@lunora/payment@1.0.0-alpha.194) (2026-10-12)

### Bug Fixes

* close audit findings from the 2026-10-10 review ([#1129](https://github.com/anolilab/lunora/issues/1129)) ([9acca87](https://github.com/anolilab/lunora/commit/9acca8722e592f61060f872e1906af1e5f44fb62))
* **payment:** store money minor units as number columns ([#1119](https://github.com/anolilab/lunora/issues/1119)) ([d496ff9](https://github.com/anolilab/lunora/commit/d496ff9398625320f2d68b1e8241346e9e3f0fcc))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.191
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.120

## @lunora/payment [1.0.0-alpha.193](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.192...@lunora/payment@1.0.0-alpha.193) (2026-10-10)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.190
* **@lunora/values:** upgraded to 1.0.0-alpha.62

## @lunora/payment [1.0.0-alpha.192](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.191...@lunora/payment@1.0.0-alpha.192) (2026-10-09)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.189

## @lunora/payment [1.0.0-alpha.191](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.190...@lunora/payment@1.0.0-alpha.191) (2026-10-09)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.188

## @lunora/payment [1.0.0-alpha.190](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.189...@lunora/payment@1.0.0-alpha.190) (2026-10-09)

### Bug Fixes

* **payment:** apply polar seat changes instead of dropping them ([#1058](https://github.com/anolilab/lunora/issues/1058)) ([0d81f7c](https://github.com/anolilab/lunora/commit/0d81f7c3d18573c331fe391f0841f13d1770224d))

## @lunora/payment [1.0.0-alpha.189](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.188...@lunora/payment@1.0.0-alpha.189) (2026-10-09)

### Bug Fixes

* **payment:** apply creem seat changes instead of dropping them ([#1057](https://github.com/anolilab/lunora/issues/1057)) ([536bb1a](https://github.com/anolilab/lunora/commit/536bb1aa1284c782e60cccf67166216bd19ec02d))

## @lunora/payment [1.0.0-alpha.188](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.187...@lunora/payment@1.0.0-alpha.188) (2026-10-08)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.187
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.119

## @lunora/payment [1.0.0-alpha.187](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.186...@lunora/payment@1.0.0-alpha.187) (2026-10-08)

### Bug Fixes

* **notify:** errors range, per-message urgency, channel secrets, SW hang ([#1043](https://github.com/anolilab/lunora/issues/1043)) ([f0e6b1c](https://github.com/anolilab/lunora/commit/f0e6b1cea73d9f5f05b793a1ebf79306e159c148))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.52
* **@lunora/server:** upgraded to 1.0.0-alpha.186
* **@lunora/values:** upgraded to 1.0.0-alpha.61
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.118

## @lunora/payment [1.0.0-alpha.186](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.185...@lunora/payment@1.0.0-alpha.186) (2026-10-07)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.185

## @lunora/payment [1.0.0-alpha.185](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.184...@lunora/payment@1.0.0-alpha.185) (2026-10-07)

### Bug Fixes

* **server:** keep schema extension keys literal through extend() ([#1025](https://github.com/anolilab/lunora/issues/1025)) ([d717390](https://github.com/anolilab/lunora/commit/d717390fdc722495832823fe57a09d88f35d4065))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.184

## @lunora/payment [1.0.0-alpha.184](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.183...@lunora/payment@1.0.0-alpha.184) (2026-10-06)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.183
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.116

## @lunora/payment [1.0.0-alpha.183](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.182...@lunora/payment@1.0.0-alpha.183) (2026-10-06)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.182
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.115

## @lunora/payment [1.0.0-alpha.182](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.181...@lunora/payment@1.0.0-alpha.182) (2026-10-06)

### Bug Fixes

* **payment:** lazy ctx.payments, context-aware authorize, multi-reference creem ([#1001](https://github.com/anolilab/lunora/issues/1001)) ([b7d6285](https://github.com/anolilab/lunora/commit/b7d6285cad41b9a6c8f64ef048362360a6c478d0))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.181
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.114

## @lunora/payment [1.0.0-alpha.181](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.180...@lunora/payment@1.0.0-alpha.181) (2026-10-06)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.180

## @lunora/payment [1.0.0-alpha.180](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.179...@lunora/payment@1.0.0-alpha.180) (2026-10-06)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.179

## @lunora/payment [1.0.0-alpha.179](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.178...@lunora/payment@1.0.0-alpha.179) (2026-10-05)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.178

## @lunora/payment [1.0.0-alpha.178](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.177...@lunora/payment@1.0.0-alpha.178) (2026-10-03)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.177

## @lunora/payment [1.0.0-alpha.177](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.176...@lunora/payment@1.0.0-alpha.177) (2026-10-03)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.176

## @lunora/payment [1.0.0-alpha.176](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.175...@lunora/payment@1.0.0-alpha.176) (2026-10-03)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.175

## @lunora/payment [1.0.0-alpha.175](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.174...@lunora/payment@1.0.0-alpha.175) (2026-10-03)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.174

## @lunora/payment [1.0.0-alpha.174](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.173...@lunora/payment@1.0.0-alpha.174) (2026-10-03)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.173

## @lunora/payment [1.0.0-alpha.173](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.172...@lunora/payment@1.0.0-alpha.173) (2026-10-03)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.50
* **@lunora/server:** upgraded to 1.0.0-alpha.172
* **@lunora/values:** upgraded to 1.0.0-alpha.60

## @lunora/payment [1.0.0-alpha.172](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.171...@lunora/payment@1.0.0-alpha.172) (2026-10-03)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.171

## @lunora/payment [1.0.0-alpha.171](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.170...@lunora/payment@1.0.0-alpha.171) (2026-10-02)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.49
* **@lunora/server:** upgraded to 1.0.0-alpha.170
* **@lunora/values:** upgraded to 1.0.0-alpha.59

## @lunora/payment [1.0.0-alpha.170](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.169...@lunora/payment@1.0.0-alpha.170) (2026-10-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.169

## @lunora/payment [1.0.0-alpha.169](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.168...@lunora/payment@1.0.0-alpha.169) (2026-10-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.168

## @lunora/payment [1.0.0-alpha.168](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.167...@lunora/payment@1.0.0-alpha.168) (2026-10-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.167

## @lunora/payment [1.0.0-alpha.167](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.166...@lunora/payment@1.0.0-alpha.167) (2026-10-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.166

## @lunora/payment [1.0.0-alpha.166](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.165...@lunora/payment@1.0.0-alpha.166) (2026-10-01)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.165

## @lunora/payment [1.0.0-alpha.165](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.164...@lunora/payment@1.0.0-alpha.165) (2026-10-01)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.164

## @lunora/payment [1.0.0-alpha.164](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.163...@lunora/payment@1.0.0-alpha.164) (2026-09-30)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.48
* **@lunora/server:** upgraded to 1.0.0-alpha.163
* **@lunora/values:** upgraded to 1.0.0-alpha.58

## @lunora/payment [1.0.0-alpha.163](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.162...@lunora/payment@1.0.0-alpha.163) (2026-09-30)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.162

## @lunora/payment [1.0.0-alpha.162](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.161...@lunora/payment@1.0.0-alpha.162) (2026-09-30)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.161

## @lunora/payment [1.0.0-alpha.161](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.160...@lunora/payment@1.0.0-alpha.161) (2026-09-29)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.160

## @lunora/payment [1.0.0-alpha.160](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.159...@lunora/payment@1.0.0-alpha.160) (2026-09-29)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.159

## @lunora/payment [1.0.0-alpha.159](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.158...@lunora/payment@1.0.0-alpha.159) (2026-09-28)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.158

## @lunora/payment [1.0.0-alpha.158](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.157...@lunora/payment@1.0.0-alpha.158) (2026-09-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.157

## @lunora/payment [1.0.0-alpha.157](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.156...@lunora/payment@1.0.0-alpha.157) (2026-09-27)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.46
* **@lunora/server:** upgraded to 1.0.0-alpha.156
* **@lunora/values:** upgraded to 1.0.0-alpha.57

## @lunora/payment [1.0.0-alpha.156](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.155...@lunora/payment@1.0.0-alpha.156) (2026-09-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.155

## @lunora/payment [1.0.0-alpha.155](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.154...@lunora/payment@1.0.0-alpha.155) (2026-09-27)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.45
* **@lunora/server:** upgraded to 1.0.0-alpha.154
* **@lunora/values:** upgraded to 1.0.0-alpha.56

## @lunora/payment [1.0.0-alpha.154](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.153...@lunora/payment@1.0.0-alpha.154) (2026-09-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.153

## @lunora/payment [1.0.0-alpha.153](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.152...@lunora/payment@1.0.0-alpha.153) (2026-09-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.44
* **@lunora/server:** upgraded to 1.0.0-alpha.152
* **@lunora/values:** upgraded to 1.0.0-alpha.55

## @lunora/payment [1.0.0-alpha.152](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.151...@lunora/payment@1.0.0-alpha.152) (2026-09-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.43
* **@lunora/server:** upgraded to 1.0.0-alpha.150
* **@lunora/values:** upgraded to 1.0.0-alpha.54

## @lunora/payment [1.0.0-alpha.151](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.150...@lunora/payment@1.0.0-alpha.151) (2026-09-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.42
* **@lunora/server:** upgraded to 1.0.0-alpha.149
* **@lunora/values:** upgraded to 1.0.0-alpha.53

## @lunora/payment [1.0.0-alpha.150](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.149...@lunora/payment@1.0.0-alpha.150) (2026-09-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.148
* **@lunora/values:** upgraded to 1.0.0-alpha.52

## @lunora/payment [1.0.0-alpha.149](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.148...@lunora/payment@1.0.0-alpha.149) (2026-09-25)

### Bug Fixes

* **payment:** key Polar webhook HMAC with the secret's utf-8 bytes ([#835](https://github.com/anolilab/lunora/issues/835)) ([f62e82b](https://github.com/anolilab/lunora/commit/f62e82b01ffd6c6cd2426eeee5b4285b4592bf9c))

## @lunora/payment [1.0.0-alpha.148](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.147...@lunora/payment@1.0.0-alpha.148) (2026-09-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.147

## @lunora/payment [1.0.0-alpha.147](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.146...@lunora/payment@1.0.0-alpha.147) (2026-09-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.146

## @lunora/payment [1.0.0-alpha.146](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.145...@lunora/payment@1.0.0-alpha.146) (2026-09-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.145

## @lunora/payment [1.0.0-alpha.145](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.144...@lunora/payment@1.0.0-alpha.145) (2026-09-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.144

## @lunora/payment [1.0.0-alpha.144](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.143...@lunora/payment@1.0.0-alpha.144) (2026-09-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.143

## @lunora/payment [1.0.0-alpha.143](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.142...@lunora/payment@1.0.0-alpha.143) (2026-09-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.142

## @lunora/payment [1.0.0-alpha.142](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.141...@lunora/payment@1.0.0-alpha.142) (2026-09-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.141

## @lunora/payment [1.0.0-alpha.141](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.140...@lunora/payment@1.0.0-alpha.141) (2026-09-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.140

## @lunora/payment [1.0.0-alpha.140](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.139...@lunora/payment@1.0.0-alpha.140) (2026-09-24)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.41
* **@lunora/server:** upgraded to 1.0.0-alpha.139
* **@lunora/values:** upgraded to 1.0.0-alpha.51

## @lunora/payment [1.0.0-alpha.139](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.138...@lunora/payment@1.0.0-alpha.139) (2026-09-24)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.138

## @lunora/payment [1.0.0-alpha.138](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.137...@lunora/payment@1.0.0-alpha.138) (2026-09-24)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.40
* **@lunora/server:** upgraded to 1.0.0-alpha.137
* **@lunora/values:** upgraded to 1.0.0-alpha.50

## @lunora/payment [1.0.0-alpha.137](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.136...@lunora/payment@1.0.0-alpha.137) (2026-09-23)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.135

## @lunora/payment [1.0.0-alpha.136](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.135...@lunora/payment@1.0.0-alpha.136) (2026-09-22)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.134

## @lunora/payment [1.0.0-alpha.135](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.134...@lunora/payment@1.0.0-alpha.135) (2026-09-22)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.133

## @lunora/payment [1.0.0-alpha.134](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.133...@lunora/payment@1.0.0-alpha.134) (2026-09-21)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.132

## @lunora/payment [1.0.0-alpha.133](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.132...@lunora/payment@1.0.0-alpha.133) (2026-09-19)

### Bug Fixes

* **payment:** three defects on the money path ([#759](https://github.com/anolilab/lunora/issues/759)) ([cfd776d](https://github.com/anolilab/lunora/commit/cfd776dbf7953e62c3ed93cc1715a89addbdb6bb))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.131

## @lunora/payment [1.0.0-alpha.132](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.131...@lunora/payment@1.0.0-alpha.132) (2026-09-19)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.130

## @lunora/payment [1.0.0-alpha.131](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.130...@lunora/payment@1.0.0-alpha.131) (2026-09-13)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.39
* **@lunora/server:** upgraded to 1.0.0-alpha.129
* **@lunora/values:** upgraded to 1.0.0-alpha.49

## @lunora/payment [1.0.0-alpha.130](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.129...@lunora/payment@1.0.0-alpha.130) (2026-09-13)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.38
* **@lunora/server:** upgraded to 1.0.0-alpha.128
* **@lunora/values:** upgraded to 1.0.0-alpha.48

## @lunora/payment [1.0.0-alpha.129](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.128...@lunora/payment@1.0.0-alpha.129) (2026-09-13)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.37
* **@lunora/server:** upgraded to 1.0.0-alpha.127
* **@lunora/values:** upgraded to 1.0.0-alpha.47

## @lunora/payment [1.0.0-alpha.128](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.127...@lunora/payment@1.0.0-alpha.128) (2026-09-12)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.126

## @lunora/payment [1.0.0-alpha.127](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.126...@lunora/payment@1.0.0-alpha.127) (2026-09-12)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.125

## @lunora/payment [1.0.0-alpha.126](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.125...@lunora/payment@1.0.0-alpha.126) (2026-09-12)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.124

## @lunora/payment [1.0.0-alpha.125](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.124...@lunora/payment@1.0.0-alpha.125) (2026-09-12)

### Bug Fixes

* **payment:** correct refund totals and entitlements ([#725](https://github.com/anolilab/lunora/issues/725)) ([2ca1d28](https://github.com/anolilab/lunora/commit/2ca1d28a81fb0c85d91e302c45205b7c44099389))
* **payment:** stop the ledger recording money that never moved ([#727](https://github.com/anolilab/lunora/issues/727)) ([f9f0630](https://github.com/anolilab/lunora/commit/f9f0630b7c67b1ece56c63873c73a76d38d04411))

### Documentation

* align package docs with the shipped api ([#706](https://github.com/anolilab/lunora/issues/706)) ([40c24b7](https://github.com/anolilab/lunora/commit/40c24b7218d1326ced4d73c8961c6e339d89f562))

## @lunora/payment [1.0.0-alpha.124](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.123...@lunora/payment@1.0.0-alpha.124) (2026-09-12)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.36
* **@lunora/server:** upgraded to 1.0.0-alpha.121
* **@lunora/values:** upgraded to 1.0.0-alpha.45

## @lunora/payment [1.0.0-alpha.123](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.122...@lunora/payment@1.0.0-alpha.123) (2026-09-12)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.120

## @lunora/payment [1.0.0-alpha.122](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.121...@lunora/payment@1.0.0-alpha.122) (2026-09-11)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.119

## @lunora/payment [1.0.0-alpha.121](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.120...@lunora/payment@1.0.0-alpha.121) (2026-09-11)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.118
* **@lunora/values:** upgraded to 1.0.0-alpha.44

## @lunora/payment [1.0.0-alpha.120](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.119...@lunora/payment@1.0.0-alpha.120) (2026-09-10)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.117

## @lunora/payment [1.0.0-alpha.119](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.118...@lunora/payment@1.0.0-alpha.119) (2026-09-10)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.116

## @lunora/payment [1.0.0-alpha.118](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.117...@lunora/payment@1.0.0-alpha.118) (2026-09-08)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.115

## @lunora/payment [1.0.0-alpha.117](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.116...@lunora/payment@1.0.0-alpha.117) (2026-09-08)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.114

## @lunora/payment [1.0.0-alpha.116](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.115...@lunora/payment@1.0.0-alpha.116) (2026-09-08)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.113

## @lunora/payment [1.0.0-alpha.115](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.114...@lunora/payment@1.0.0-alpha.115) (2026-09-08)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.112

## @lunora/payment [1.0.0-alpha.114](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.113...@lunora/payment@1.0.0-alpha.114) (2026-09-08)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.111

## @lunora/payment [1.0.0-alpha.113](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.112...@lunora/payment@1.0.0-alpha.113) (2026-09-08)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.110

## @lunora/payment [1.0.0-alpha.112](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.111...@lunora/payment@1.0.0-alpha.112) (2026-09-07)

### Bug Fixes

* **deps:** pin the catalog entries that must not float, and repair the sweep ([#658](https://github.com/anolilab/lunora/issues/658)) ([9054697](https://github.com/anolilab/lunora/commit/9054697634d9497101ce8c697bc65fdd09ce8e65))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.109

## @lunora/payment [1.0.0-alpha.111](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.110...@lunora/payment@1.0.0-alpha.111) (2026-09-07)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.35
* **@lunora/server:** upgraded to 1.0.0-alpha.108
* **@lunora/values:** upgraded to 1.0.0-alpha.43

## @lunora/payment [1.0.0-alpha.110](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.109...@lunora/payment@1.0.0-alpha.110) (2026-09-06)

### ⚠ BREAKING CHANGES

* **payment:** `PaymentAdapter.resumeSubscription` takes an optional second `options` argument and
`SubscriptionPatch` gains an optional `idempotencyKey`.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* test(payment): pin the idempotency key dodo drops on the wire

`dodopayments@2` accepts an `idempotencyKey` per request and never sends it: its client builds the
header only `if (this.idempotencyHeader …)`, and that field is declared `protected` and assigned
nowhere in the package, so the guard is always falsy. `ClientOptions` exposes no way to set it, and
the API reference documents no header name for it — so there is nothing we could set that is known
to be honoured, and a guessed header name would only look like protection.

The key we pass on `customers.create` therefore does nothing; the store lookup in front of it is the
real guard. A new test drives the real client with an injected `fetch` and asserts no idempotency
header leaves, so a future SDK release that starts honouring the key fails loudly instead of
quietly making this note stale.

The module docblock claimed one exception to outbound keys and there were several, so it now names
each uncovered call and why it cannot carry one.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* docs(payment): mark the creem plan upgrade as un-deduped

`subscriptions.upgrade` charges the proration immediately and carries no idempotency key, so a retry
charges it again. Neither `UpgradeSubscriptionRequestEntity` nor Creem's `RequestOptions` has
anywhere to put one — checkout's `requestId` has no counterpart on this endpoint — so say that at
the call site rather than leaving it looking like an oversight.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

### Bug Fixes

* **payment:** key the mutating calls the providers let us key ([#639](https://github.com/anolilab/lunora/issues/639)) ([1fba55f](https://github.com/anolilab/lunora/commit/1fba55f16cf4773b1f0486972ea58b000a7a264c))

## @lunora/payment [1.0.0-alpha.109](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.108...@lunora/payment@1.0.0-alpha.109) (2026-09-06)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.107

## @lunora/payment [1.0.0-alpha.108](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.107...@lunora/payment@1.0.0-alpha.108) (2026-09-06)

### Bug Fixes

* **svelte,vue,config:** four loose ends, two of them false comments ([#633](https://github.com/anolilab/lunora/issues/633)) ([d86364b](https://github.com/anolilab/lunora/commit/d86364b9ea05e7e770cf041c7ff86cf1af8239ca))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.106

## @lunora/payment [1.0.0-alpha.107](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.106...@lunora/payment@1.0.0-alpha.107) (2026-09-06)

### ⚠ BREAKING CHANGES

* **payment:** a payment-mode checkout session with no `payment_status` now records `authorized`
instead of `captured`. Stripe always sends the field; the change only affects hand-built payloads.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(payment): reverse a lost chargeback on stripe

`charge.dispute.closed` was unmapped, so a lost chargeback left the payment `captured` and the
customer entitled to money the merchant no longer has. Stripe is not merchant-of-record, so it is the
only event that reports the reversal: no refund object is created, `charge.refunded` never fires, and
the PaymentIntent stays `succeeded` — which means `reconcile` re-reads the row as `captured` too, and
nothing in either path could ever move it. The Dodo adapter already treats `dispute.lost` this way.

Map it to `payment.refunded` for the disputed `amount` when `status` is `lost`, keyed on the
PaymentIntent and tagged with the dispute id so it can never consume a facade refund marker. Every
other outcome is acked without a state change: a won or `warning_closed` dispute leaves the capture
standing, and the provisional `funds_withdrawn`/`funds_reinstated` pair nets to zero.

`mapEvent` crossed the cognitive-complexity limit with the new branch, so the Checkout Session
mapping moves to its own function; the behaviour is unchanged.

The other adapters are left alone, verified against the installed SDKs: the Polar webhook catalog
(`@polar-sh/sdk@0.49.0`) carries no dispute event at all, `creem@1.6.0` publishes only the
provisional `dispute.created`, and the Autumn package ships no dispute or webhook surface.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* docs(payment): route refunds through the guarded facade

Three provider guides documented `ctx.payments.adapter.refundPayment` as the supported way to refund,
and the Dodo guide asserted the facade had no refund method at all — while the overview's canonical
`ctx.payments` table, headed "Every method authorizes the caller against the `referenceId` first",
omitted `refundPayment`, `capturePayment` and `cancelPayment` entirely.

All three exist on the facade, and the documented adapter path skips everything they do first: the
caller authorization, the over-refund check, the local refund ledger, the derived idempotency key,
and the store write. That ledger is load-bearing — Polar's refund endpoint accepts no idempotency
key, so nothing else stops a retry from issuing a second real refund.

Add the three methods to the table, point the Stripe, Polar and Dodo guides at the facade, and keep
`ctx.payments.adapter` as a documented escape hatch for the surfaces the facade does not wrap
(`updateSubscription`, `resumeSubscription`) with a callout naming exactly what a money operation
gives up there. The API surface is unchanged.

The Dodo guide's partial-refund example was dead code — the adapter rejects any `amount` with
`PROVIDER_ERROR` because a Dodo partial refund is expressed per line item — so it is replaced by a
callout saying partial refunds must come from the dashboard.

Two gates in the package's docs suite: no guide may call a money operation on `ctx.payments.adapter`,
and every method on the `LunoraPayment` interface must appear in the overview's table.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(payment): key a dodo pause off the event, not the status

`subscription.paused` was routed by its payload `status`, but Dodo's `SubscriptionStatus` is
pending|active|on_hold|cancelled|failed|expired — verified against the installed `dodopayments@2.45.1`
types, where the webhook payload's subscription extends that same enum. There is no `paused` member,
so the mapping entry for it could never fire and every deliberate pause fell through the fail-closed
default to `subscription.past_due`, which raises the dunning alert `sync.ts` emits for a failed
payment.

Take the transition from the event name instead, as the Creem adapter already does for
`subscription.scheduled_cancel`. Both states are non-entitling, so this changes no access decision —
only that a customer-initiated pause stops being reported as a payment failure.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(payment): forward every webhook header, not just stripe's

The copy-in `payment` registry item and the demo both forwarded a single `signature` string from the
edge into the shard and rebuilt the request with `{ "stripe-signature": signature }`, so the
provider-agnostic template could only ever verify Stripe. Polar and Dodo Payments sign with the
Standard-Webhooks trio (`webhook-id` / `webhook-timestamp` / `webhook-signature`), Autumn with
`svix-*`, and Creem with `creem-signature`; all of them reached `handleWebhook` unsigned and were
rejected. The template's comment also named `polar-signature`, which Polar does not send.

Forward `Object.fromEntries(request.headers)` instead and hand it to the reconstructed request, so
the configured adapter finds whichever header it verifies with and switching provider needs no edit.
* **payment:** `processWebhook` takes `{ body, headers }` instead of `{ body, signature }`. Anyone
who copied the item in updates their `httpAction` route to pass the headers.

The demo carries the same shape, which is what typechecks the pattern — nothing compiles the registry
item itself.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* refactor(payment): extract the stripe dispute case

`charge.dispute.closed` carried a ~25-line body and a ~10-line comment inline in `mapEvent`'s
switch, while the comparable `checkout.session.*` case had already been lifted into
`checkoutSessionAction`. Same size, same reason: lift it into `disputeClosedAction`.

The extracted mappers took `(base, object, currency)` — a `Pick` of the result type as an input
parameter, and a preamble every future extraction would repeat. Give them one named `StripeEvent`
instead, built once at the top of `mapEvent`.

Behaviour is unchanged: the two mappers are the same expressions with the same inputs, covered by
the existing `charge.dispute.closed` and `checkout.session.*` tests.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* docs(payment): say how long a dodo pause lasts

Keying `subscription.paused` off the event name makes the `paused` state reachable, but
`getSubscriptionStatus` reads the same `SubscriptionStatus` enum, which has no `paused` member. So
the next `reconcile` — which trusts the adapter for subscriptions — re-reports the row as `past_due`
and writes that back. Nothing breaks: both states are non-entitling, `past_due -> activate` is a
legal edge, and reconcile emits `reconcile.drift` rather than re-raising the dunning alert. But the
label is transient, and `paused -> resume` is a webhook-only edge for this provider.

Documented rather than preserved. `mergePaymentTruth` can pin a refund over provider truth because a
refund is monotone and fails safe; pinning `paused` would keep a subscription that resumed
out-of-band non-entitling forever, defeating the one sweep meant to catch a missed resume. Stripe and
Creem do carry `paused` in their status enums, so nothing changes for them.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* docs(payment): mark the refund arithmetic seam

`refundedTotalFor` resolves an `"absolute"` amount as `max(action, stored)`, which is right for a
provider's cumulative refunded-to-date total but does not see a lost-dispute reversal — that arrives
as a `"delta"` accumulated into the same field. Dispute lost for 30, then a refund of 20, resolves to
30 while 50 actually left.

Unreachable: Stripe refuses to refund a charge with a lost dispute, so that order never occurs, and
the reverse order adds to 50 correctly. Left as a `max` on purpose — summing instead would
over-count every ordinary re-delivered cumulative total, which is reachable. Comment only, so the
next reader does not re-derive it and so the note is already in place if that provider rule changes.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(payment): forward only the signature headers

The webhook route at the Worker edge forwarded `Object.fromEntries(request.headers)` into the
`processWebhook` argument and re-attached the lot to a synthetic `Request` inside the shard.
Forwarding more than one named signature header was the right fix for provider-agnosticism —
forwarding everything is more than that needs.

Nothing leaked: `handleWebhook` hands the headers to `adapter.parseWebhook` and nowhere else, and no
RPC arguments are logged. The residual is the entity headers — `content-encoding`,
`content-length`, `transfer-encoding` end up on a `Request` whose body has already been decoded to
text, describing a body that no longer exists.

So forward an allowlist of the eight headers the adapters actually verify with (`stripe-signature`,
`creem-signature`, the Standard-Webhooks trio, the `svix-*` aliases), in the example route, the
registry item and its README. A new adapter signing with a header nobody adds to that list would
fail every delivery in the deployer's production, where no gate runs, so a test derives the set from
the adapters' own `headers.get` calls and checks all three copies against it.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* chore(payment-demo): regenerate after the webhook header change

Widening `processWebhook` from `{ body, signature }` to the forwarded header map
changes its generated signature and drops the compiled fast-path validator built
for the old shape. The committed `_generated` output was left stale.

`check-generated-files.mjs` is the gate that catches this, and it is one of the
CI jobs neither lint nor test can see — it was missing from this branch's local
gate sweep, which is why CI found it first.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ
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
* **payment:** stop recording unsettled money as captured ([#627](https://github.com/anolilab/lunora/issues/627)) ([07a7d0d](https://github.com/anolilab/lunora/commit/07a7d0db4323235b93597b07b28e2442545b4eaf))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.33
* **@lunora/server:** upgraded to 1.0.0-alpha.105
* **@lunora/values:** upgraded to 1.0.0-alpha.41

## @lunora/payment [1.0.0-alpha.106](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.105...@lunora/payment@1.0.0-alpha.106) (2026-09-05)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.104

## @lunora/payment [1.0.0-alpha.105](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.104...@lunora/payment@1.0.0-alpha.105) (2026-09-05)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.32
* **@lunora/server:** upgraded to 1.0.0-alpha.103
* **@lunora/values:** upgraded to 1.0.0-alpha.40

## @lunora/payment [1.0.0-alpha.104](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.103...@lunora/payment@1.0.0-alpha.104) (2026-09-04)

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


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.31
* **@lunora/server:** upgraded to 1.0.0-alpha.102
* **@lunora/values:** upgraded to 1.0.0-alpha.39

## @lunora/payment [1.0.0-alpha.103](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.102...@lunora/payment@1.0.0-alpha.103) (2026-09-03)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.101

## @lunora/payment [1.0.0-alpha.102](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.101...@lunora/payment@1.0.0-alpha.102) (2026-09-03)

### ⚠ BREAKING CHANGES

* 34 public API changes across mail, storage, payment, replica,
studio, workflow, agent, codegen, cli and the shard runtime. The full list is in

### Bug Fixes

* audit rounds 7-11 ([#579](https://github.com/anolilab/lunora/issues/579)) ([224a42a](https://github.com/anolilab/lunora/commit/224a42a741f524e0110da55917c79fd08c90a885))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.30
* **@lunora/server:** upgraded to 1.0.0-alpha.100
* **@lunora/values:** upgraded to 1.0.0-alpha.38

## @lunora/payment [1.0.0-alpha.101](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.100...@lunora/payment@1.0.0-alpha.101) (2026-09-02)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.29
* **@lunora/server:** upgraded to 1.0.0-alpha.99
* **@lunora/values:** upgraded to 1.0.0-alpha.37

## @lunora/payment [1.0.0-alpha.100](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.99...@lunora/payment@1.0.0-alpha.100) (2026-09-01)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.28
* **@lunora/server:** upgraded to 1.0.0-alpha.98
* **@lunora/values:** upgraded to 1.0.0-alpha.36

## @lunora/payment [1.0.0-alpha.99](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.98...@lunora/payment@1.0.0-alpha.99) (2026-09-01)

### ⚠ BREAKING CHANGES

* **shard-engine:** close round-3 audit findings across the data path, guards, mirrors and tests (#541)

### Bug Fixes

* **shard-engine:** close round-3 audit findings across the data path, guards, mirrors and tests ([#541](https://github.com/anolilab/lunora/issues/541)) ([dfc2d4d](https://github.com/anolilab/lunora/commit/dfc2d4d07bf8f67214122dc7f14d83a9b1533d07))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.97

## @lunora/payment [1.0.0-alpha.98](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.97...@lunora/payment@1.0.0-alpha.98) (2026-09-01)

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


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.27
* **@lunora/server:** upgraded to 1.0.0-alpha.96
* **@lunora/values:** upgraded to 1.0.0-alpha.35

## @lunora/payment [1.0.0-alpha.97](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.96...@lunora/payment@1.0.0-alpha.97) (2026-08-31)

### Bug Fixes

* close the silent-success class across all 55 packages ([#536](https://github.com/anolilab/lunora/issues/536)) ([dad6b74](https://github.com/anolilab/lunora/commit/dad6b74b79dd336b13f0b922a6ab32d3345c9657))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.95

## @lunora/payment [1.0.0-alpha.96](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.95...@lunora/payment@1.0.0-alpha.96) (2026-08-30)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.94
* **@lunora/values:** upgraded to 1.0.0-alpha.34

## @lunora/payment [1.0.0-alpha.95](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.94...@lunora/payment@1.0.0-alpha.95) (2026-08-29)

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


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.26
* **@lunora/server:** upgraded to 1.0.0-alpha.93
* **@lunora/values:** upgraded to 1.0.0-alpha.33

## @lunora/payment [1.0.0-alpha.94](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.93...@lunora/payment@1.0.0-alpha.94) (2026-08-28)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.25
* **@lunora/server:** upgraded to 1.0.0-alpha.92
* **@lunora/values:** upgraded to 1.0.0-alpha.32

## @lunora/payment [1.0.0-alpha.93](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.92...@lunora/payment@1.0.0-alpha.93) (2026-08-28)

### Bug Fixes

* **codegen:** close eight silent-drop gaps in procedure discovery ([#513](https://github.com/anolilab/lunora/issues/513)) ([e393e49](https://github.com/anolilab/lunora/commit/e393e494c0145ad78e0f2b1e27798ed96e7039a3))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.91

## @lunora/payment [1.0.0-alpha.92](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.91...@lunora/payment@1.0.0-alpha.92) (2026-08-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.90

## @lunora/payment [1.0.0-alpha.91](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.90...@lunora/payment@1.0.0-alpha.91) (2026-08-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.89

## @lunora/payment [1.0.0-alpha.90](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.89...@lunora/payment@1.0.0-alpha.90) (2026-08-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.88

## @lunora/payment [1.0.0-alpha.89](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.88...@lunora/payment@1.0.0-alpha.89) (2026-08-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.87
* **@lunora/values:** upgraded to 1.0.0-alpha.31

## @lunora/payment [1.0.0-alpha.88](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.87...@lunora/payment@1.0.0-alpha.88) (2026-08-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.86
* **@lunora/values:** upgraded to 1.0.0-alpha.30

## @lunora/payment [1.0.0-alpha.87](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.86...@lunora/payment@1.0.0-alpha.87) (2026-08-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.85

## @lunora/payment [1.0.0-alpha.86](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.85...@lunora/payment@1.0.0-alpha.86) (2026-08-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.24
* **@lunora/server:** upgraded to 1.0.0-alpha.84
* **@lunora/values:** upgraded to 1.0.0-alpha.29

## @lunora/payment [1.0.0-alpha.85](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.84...@lunora/payment@1.0.0-alpha.85) (2026-08-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.23
* **@lunora/server:** upgraded to 1.0.0-alpha.83
* **@lunora/values:** upgraded to 1.0.0-alpha.28

## @lunora/payment [1.0.0-alpha.84](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.83...@lunora/payment@1.0.0-alpha.84) (2026-08-25)

### ⚠ BREAKING CHANGES

* authorizeShard takes a single ShardCaller object
({ identity, shardKey }) instead of two positional arguments. Both
previously-natural shapes now fail to compile, which is deliberate -- an
optional argument would have documented the trap while leaving every
un-updated gate silently breaking cron dispatch.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* fix(examples): update authorizeShard call sites

team-chat's gate no longer type-checks against the ShardCaller object.
The remaining changes are code samples and comments that would otherwise
teach the positional shape that no longer exists.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* fix(studio): mask the global data browser

The .global() browser had no mask preview at all: a table carrying a
.use(mask(...)) policy rendered in cleartext, with no toggle and no
header chips, while the sharded browser honoured the same policy on every
surface.

The policy metadata was reachable all along -- maskPolicies is
schema-wide rather than shard-scoped, and a .global() table's declared
field names join against it identically.

Covers the grid cells, header chips, the toggle, the facet sidebar, and
the drill-down filter chips. That last one is the non-obvious surface:
facet a covered column with the preview off, click a value, toggle back
on, and the chip still held the secret.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* build(api): pin re-exports to one printed signature

A subpath re-exporting another subpath's declaration printed the whole
signature again, so auth-ui's six framework ports each re-printed core's
271 declarations and the snapshot reached 39,299 lines -- a real surface
change was unreviewable inside it.

A declaration now prints in full once, under the subpath whose entry
directory contains it, and every other subpath records a pin naming where
the signature is tracked. Keyed by declaration identity rather than name,
so two subpaths exporting the same name from different files stay two
sections. The same rule the script already applied across packages, now
applied within one.

Coverage is unchanged: every export is still recorded per subpath, so
losing a re-export still fails for that port by name. auth-ui drops to
16,691 lines.

Also fixes the drift reporter, which keyed sections by bare export name:
in a multi-subpath snapshot the last section overwrote the others, so a
real signature change could summarise as no change. The gate always
compared whole files, so this affected the message, not the verdict.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* test(runtime): format and annotate the fixture bearer

The scheduler-dispatch test's authorization header trips the secret
scanner's kingfisher.http.2 rule; it is a fixture matching the stub admin
token asserted a few lines below, so it carries an inline allow naming
what it is rather than a baseline entry.

Both files also went in unformatted -- they predate the pre-commit hooks
being wired up, which is what would otherwise have caught this.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* fix(examples): regenerate every stale _generated tree

All 13 examples carried generated output predating a codegen change --
the lifecycle field on RegisteredLunoraFunction, runShardInit/runReactor
dispatch, the inTransaction predicate and the untracked ctx.runQuery
path. 26 files, and nothing had ever noticed.

Output is deterministic (two consecutive sweeps produced byte-identical
diffs) and every regenerated tree typechecks clean.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* build: gate lunora codegen output

check-generated-files.mjs proved three generators reproduce their
committed output and did not cover lunora codegen -- the repo's primary
generator -- so every _generated tree under examples/ drifted unwatched.
All 13 were stale.

The generator list now discovers an entry per example with a codegen
script, so a new example is covered as soon as it has one. Templates are
not gated because they commit no generated output at all: every one of
the 13 lists lunora/_generated in its .gitignore, so there is nothing to
hold to a generator.

The job gains the build the sweep needs, matching what the api-surface
job already pays.

The gate was also not triggering: the generated_files filter matched
manifests and generate-*.js, so a change to packages/codegen/src/emit.ts
-- the exact thing that caused this drift -- matched nothing and the job
never ran. The filter now covers packages/codegen, examples, and the
script itself.

Known limitation, unchanged and now documented: the script compares git
status codes rather than content, so drift inside a file that was already
dirty before the sweep is invisible. Harmless in CI, which starts clean;
it means a local run mid-change cannot detect drift in files you have
already modified.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* docs(studio): record why filter rows stay unmasked

The question of whether the sharded browser's filter bar should mask has
now been asked twice and answered from memory both times. The answer is
no, and the reason is an invariant rather than a preference: a filter
clause rendered in that bar is always simultaneously rendered verbatim in
the address bar, because useDataBrowser mirrors toFilterClauses through
onViewChange into ?filters=. Masking a row would blank a value legible
three inches above it while making the input uneditable.

That is what separates it from the .global() drill-down chips, which are
masked: those are read-only, fed only by a facet click, and held in local
state that never reaches the URL. The two data-derived paths into a
sharded filter are already closed at the source -- a facet click cannot
reach a covered column while the preview is on, and FK traversal seeds
search rather than filters.

Two tests now pin the halves the rationale rests on, so it fails loudly
rather than rotting into a stale comment.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* fix(sdk): chain the dart generated-check analysis

A `\` continuation followed by a comment terminates the command, so the
prose spliced mid-chain detached everything after it: the analysis ran
unchained from the `cp` that stages the smoke, in a script that runs
without `set -e`.

That is the hole the chain was added to close, still open on the one leg
this script exists to gate. The comment moves above the case label, with a
note saying why it cannot live inside the chain. No other shell file in
the repo has the pattern.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* refactor(shared): one fnv1a, not four

`shared/fnv1a.ts` argues in its own header that a shared definition is
what enforces non-drift. Four definitions existed, one of them
`shared/content-digest.ts` in the same directory, and
`notify`'s carried a comment requiring it to reproduce the algorithm
byte-for-byte or delete the wrong subscription row -- a hand-maintained
contract against a function it did not import.

Equivalence was proven before consolidating, across 4,016 inputs
including astral characters and lone surrogates, because a digest change
here picks which row gets deleted. The offset is now a parameter so
`contentDigest` can run its second pass through the same function.

`@lunora/client`'s `hashToken` is deliberately NOT folded in: it uses
`charCodeAt` and combines FNV with djb2, so it is a different digest.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* refactor(studio): share the toolbar button classes

Five copies across the data feature, several commenting themselves
"shared", two already differing in class order. A theme tweak had to land
in five files.

Two exports rather than one, because three of the five carried
`aria-pressed:` styling and two did not. The pressed classes are inert
without the attribute so a single constant would render identically --
but which buttons are toggles is the thing a reader needs.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* refactor(codegen): let tsc classify the capabilities

The gate map was `Partial`, with the unmapped keys repeated in a second
list and a test asserting the two partitioned `CapabilityKey`. The map is
now total and credential-based is spelled `null`, so an unclassified
capability fails `tsc` where it is written instead of a test at CI time
-- verified by deleting an entry and reading TS2741.

The surviving test covers what the type cannot: `CAPABILITIES` is a
runtime array, so a row added there without widening `CapabilityKey`
would still leave a real capability out of the map. That is the fail-open
`notify` had.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* fix(runtime): throw the typed error on a denied voice shard

The voice upgrade returned a bare 403 `Response` where every other shard
path throws `FORBIDDEN_SHARD`, so a denied caller there got a status with
no error code to branch on.

Deliberately NOT collapsed into `assertShardAuthorized`, despite reading
like a copy of it: that helper default-denies only a NON-default shard,
and there is no default voice shard, so routing through it would admit a
caller who names the default shard as their threadKey. The difference now
says so in a comment.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* fix(studio): mask the foreign-key hover preview

Hovering an FK cell fetched the TARGET row and rendered its first eight
fields verbatim. The grid's mask view covers the browsed table and says
nothing about another table's columns, so a target's covered columns
showed in the clear in a tooltip beside a grid masking exactly those.

The policies are deployment-wide, so the target resolves without another
fetch. The test uses a column the NAME HEURISTIC cannot catch: the first
version used `apiKey`, which the heuristic masks whichever table is
looked up, so it passed against the unfixed code and proved nothing.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* docs: fix an authorizeShard that 403s the default shard

`assertShardAuthorized` runs the callback for EVERY shard the caller
names once one is configured -- the non-default test is in the `else`,
reached only when there is no callback. So `identity?.userId === shardKey`
rejects the default shard, which is where an unsharded table lives, and an
app copying the snippet 403s every unsharded RPC it has.

The snippets are corrected across the concept docs, the scaling tutorial
and the template comments, and the package's own docs already recommended
the safe form -- the two contradicted each other on lines this branch had
just touched.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* ci: self-list lint.yml in the generated_files filter

The job's workflow now carries the `build:packages` step the codegen
sweep cannot run without. A PR editing only `lint.yml` to drop it matched
`frontend_lintable` -- so eslint ran -- but not `generated_files`, so the
generated-files job was skipped and its required check stayed green while
the guard it protects was removed. The file's own header states this
self-listing rule; four other filters already follow it.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* test: pin the AI filter grounding and drop two tautologies

The studio's rationale for leaving filter rows unmasked cited
generateFilter sending column names only, in a comment about another
package with nothing checking it. Now asserted subtractively -- everything
the caller supplied is removed from the serialised payload and the residue
must contain no user data -- rather than as a not.toContain of a value the
test never supplied, which would pass whatever the code did.

Also: a bigint equality assertion that called one pure function twice with
the same argument, and an admin-function count pinned at 50 that would
fail the day someone legitimately adds one.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

* style(studio): format useMaskView

An eslint --fix arrow-body-style rewrite landed after the file was
formatted, and the version restored from a mutation-test backup captured
that state -- so the concise body became a block body Prettier had never
seen. CI's `prettier --check .` caught it.

This is the ordering CLAUDE.md warns about, in reverse: Prettier must run
BEFORE eslint --fix, and anything restored from a backup afterwards needs
the check re-run against it.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013fJuLhuqLNnWwP1F9zqmPc

### Bug Fixes

* restore guards and gates that passed silently ([#478](https://github.com/anolilab/lunora/issues/478)) ([62af245](https://github.com/anolilab/lunora/commit/62af2456030c28cba83814e410a9dc2ea1d3e580))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.82

## @lunora/payment [1.0.0-alpha.83](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.82...@lunora/payment@1.0.0-alpha.83) (2026-08-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.81

## @lunora/payment [1.0.0-alpha.82](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.81...@lunora/payment@1.0.0-alpha.82) (2026-08-24)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.80

## @lunora/payment [1.0.0-alpha.81](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.80...@lunora/payment@1.0.0-alpha.81) (2026-08-23)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.79

## @lunora/payment [1.0.0-alpha.80](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.79...@lunora/payment@1.0.0-alpha.80) (2026-08-23)

### Bug Fixes

* **payment:** harden webhook sync and money paths ([#435](https://github.com/anolilab/lunora/issues/435)) ([b8687b0](https://github.com/anolilab/lunora/commit/b8687b0772aa7a9f417cd61fd11f6b1c9f12d71e))

## @lunora/payment [1.0.0-alpha.79](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.78...%40lunora%2Fpayment%401.0.0-alpha.79) (2026-08-18)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.78

## @lunora/payment [1.0.0-alpha.78](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.77...%40lunora%2Fpayment%401.0.0-alpha.78) (2026-08-18)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.77

## @lunora/payment [1.0.0-alpha.77](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.76...%40lunora%2Fpayment%401.0.0-alpha.77) (2026-08-18)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.76

## @lunora/payment [1.0.0-alpha.76](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.75...%40lunora%2Fpayment%401.0.0-alpha.76) (2026-08-15)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.75

## @lunora/payment [1.0.0-alpha.75](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.74...%40lunora%2Fpayment%401.0.0-alpha.75) (2026-08-14)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.22
* **@lunora/server:** upgraded to 1.0.0-alpha.74
* **@lunora/values:** upgraded to 1.0.0-alpha.27

## @lunora/payment [1.0.0-alpha.74](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.73...%40lunora%2Fpayment%401.0.0-alpha.74) (2026-08-12)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.73

## @lunora/payment [1.0.0-alpha.73](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.72...%40lunora%2Fpayment%401.0.0-alpha.73) (2026-08-11)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.72

## @lunora/payment [1.0.0-alpha.72](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.71...%40lunora%2Fpayment%401.0.0-alpha.72) (2026-08-11)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.21
* **@lunora/server:** upgraded to 1.0.0-alpha.71
* **@lunora/values:** upgraded to 1.0.0-alpha.26

## @lunora/payment [1.0.0-alpha.71](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.70...%40lunora%2Fpayment%401.0.0-alpha.71) (2026-08-10)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.70

## @lunora/payment [1.0.0-alpha.70](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.69...%40lunora%2Fpayment%401.0.0-alpha.70) (2026-08-09)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.18
* **@lunora/server:** upgraded to 1.0.0-alpha.68
* **@lunora/values:** upgraded to 1.0.0-alpha.23

## @lunora/payment [1.0.0-alpha.69](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.68...%40lunora%2Fpayment%401.0.0-alpha.69) (2026-08-09)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.17
* **@lunora/server:** upgraded to 1.0.0-alpha.67
* **@lunora/values:** upgraded to 1.0.0-alpha.22

## @lunora/payment [1.0.0-alpha.68](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.67...%40lunora%2Fpayment%401.0.0-alpha.68) (2026-08-08)

## @lunora/payment [1.0.0-alpha.67](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.66...%40lunora%2Fpayment%401.0.0-alpha.67) (2026-08-07)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.66

## @lunora/payment [1.0.0-alpha.66](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.65...%40lunora%2Fpayment%401.0.0-alpha.66) (2026-08-07)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.65

## @lunora/payment [1.0.0-alpha.65](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.64...%40lunora%2Fpayment%401.0.0-alpha.65) (2026-08-07)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.16
* **@lunora/server:** upgraded to 1.0.0-alpha.64
* **@lunora/values:** upgraded to 1.0.0-alpha.21

## @lunora/payment [1.0.0-alpha.64](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.63...%40lunora%2Fpayment%401.0.0-alpha.64) (2026-08-07)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.15
* **@lunora/server:** upgraded to 1.0.0-alpha.63
* **@lunora/values:** upgraded to 1.0.0-alpha.20

## @lunora/payment [1.0.0-alpha.63](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.62...%40lunora%2Fpayment%401.0.0-alpha.63) (2026-08-07)

## @lunora/payment [1.0.0-alpha.62](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.61...%40lunora%2Fpayment%401.0.0-alpha.62) (2026-08-04)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.14
* **@lunora/server:** upgraded to 1.0.0-alpha.62
* **@lunora/values:** upgraded to 1.0.0-alpha.19

## @lunora/payment [1.0.0-alpha.61](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.60...%40lunora%2Fpayment%401.0.0-alpha.61) (2026-08-04)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.61
* **@lunora/values:** upgraded to 1.0.0-alpha.18

## @lunora/payment [1.0.0-alpha.60](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.59...%40lunora%2Fpayment%401.0.0-alpha.60) (2026-08-04)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.13
* **@lunora/server:** upgraded to 1.0.0-alpha.60
* **@lunora/values:** upgraded to 1.0.0-alpha.17

## @lunora/payment [1.0.0-alpha.59](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.58...%40lunora%2Fpayment%401.0.0-alpha.59) (2026-08-03)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.59
* **@lunora/values:** upgraded to 1.0.0-alpha.16

## @lunora/payment [1.0.0-alpha.58](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.57...%40lunora%2Fpayment%401.0.0-alpha.58) (2026-08-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.58

## @lunora/payment [1.0.0-alpha.57](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.56...%40lunora%2Fpayment%401.0.0-alpha.57) (2026-08-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.57

## @lunora/payment [1.0.0-alpha.56](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.55...%40lunora%2Fpayment%401.0.0-alpha.56) (2026-07-31)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.56

## @lunora/payment [1.0.0-alpha.55](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.54...%40lunora%2Fpayment%401.0.0-alpha.55) (2026-07-31)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.10
* **@lunora/server:** upgraded to 1.0.0-alpha.55
* **@lunora/values:** upgraded to 1.0.0-alpha.13

## @lunora/payment [1.0.0-alpha.54](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.53...%40lunora%2Fpayment%401.0.0-alpha.54) (2026-07-31)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.54

## @lunora/payment [1.0.0-alpha.53](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.52...%40lunora%2Fpayment%401.0.0-alpha.53) (2026-07-30)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.53

## @lunora/payment [1.0.0-alpha.52](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.51...%40lunora%2Fpayment%401.0.0-alpha.52) (2026-07-30)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.52

## @lunora/payment [1.0.0-alpha.51](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.50...%40lunora%2Fpayment%401.0.0-alpha.51) (2026-07-28)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.9
* **@lunora/server:** upgraded to 1.0.0-alpha.51
* **@lunora/values:** upgraded to 1.0.0-alpha.12

## @lunora/payment [1.0.0-alpha.50](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.49...%40lunora%2Fpayment%401.0.0-alpha.50) (2026-07-28)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.50

## @lunora/payment [1.0.0-alpha.49](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.48...%40lunora%2Fpayment%401.0.0-alpha.49) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.49

## @lunora/payment [1.0.0-alpha.48](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.47...%40lunora%2Fpayment%401.0.0-alpha.48) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.48

## @lunora/payment [1.0.0-alpha.47](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.46...%40lunora%2Fpayment%401.0.0-alpha.47) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.47

## @lunora/payment [1.0.0-alpha.46](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.45...%40lunora%2Fpayment%401.0.0-alpha.46) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.46

## @lunora/payment [1.0.0-alpha.45](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.44...%40lunora%2Fpayment%401.0.0-alpha.45) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.45

## @lunora/payment [1.0.0-alpha.44](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.43...%40lunora%2Fpayment%401.0.0-alpha.44) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.44

## @lunora/payment [1.0.0-alpha.43](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.42...%40lunora%2Fpayment%401.0.0-alpha.43) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.43

## @lunora/payment [1.0.0-alpha.42](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.41...%40lunora%2Fpayment%401.0.0-alpha.42) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.42

## @lunora/payment [1.0.0-alpha.41](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.40...%40lunora%2Fpayment%401.0.0-alpha.41) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.41

## @lunora/payment [1.0.0-alpha.40](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.39...%40lunora%2Fpayment%401.0.0-alpha.40) (2026-07-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.40

## @lunora/payment [1.0.0-alpha.39](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.38...%40lunora%2Fpayment%401.0.0-alpha.39) (2026-07-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.39

## @lunora/payment [1.0.0-alpha.38](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.37...%40lunora%2Fpayment%401.0.0-alpha.38) (2026-07-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.38

## @lunora/payment [1.0.0-alpha.37](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.36...%40lunora%2Fpayment%401.0.0-alpha.37) (2026-07-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.37

## @lunora/payment [1.0.0-alpha.36](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.35...%40lunora%2Fpayment%401.0.0-alpha.36) (2026-07-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.36

## @lunora/payment [1.0.0-alpha.35](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.34...%40lunora%2Fpayment%401.0.0-alpha.35) (2026-07-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.35

## @lunora/payment [1.0.0-alpha.34](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.33...%40lunora%2Fpayment%401.0.0-alpha.34) (2026-07-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.34

## @lunora/payment [1.0.0-alpha.33](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.32...%40lunora%2Fpayment%401.0.0-alpha.33) (2026-07-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.33

## @lunora/payment [1.0.0-alpha.32](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.31...%40lunora%2Fpayment%401.0.0-alpha.32) (2026-07-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.32

## @lunora/payment [1.0.0-alpha.31](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.30...%40lunora%2Fpayment%401.0.0-alpha.31) (2026-07-25)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.8
* **@lunora/server:** upgraded to 1.0.0-alpha.31
* **@lunora/values:** upgraded to 1.0.0-alpha.11

## @lunora/payment [1.0.0-alpha.30](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.29...%40lunora%2Fpayment%401.0.0-alpha.30) (2026-07-23)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.30
* **@lunora/values:** upgraded to 1.0.0-alpha.10

## @lunora/payment [1.0.0-alpha.29](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.28...%40lunora%2Fpayment%401.0.0-alpha.29) (2026-07-21)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.29

## @lunora/payment [1.0.0-alpha.28](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.27...%40lunora%2Fpayment%401.0.0-alpha.28) (2026-07-20)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.6
* **@lunora/server:** upgraded to 1.0.0-alpha.28
* **@lunora/values:** upgraded to 1.0.0-alpha.9

## @lunora/payment [1.0.0-alpha.27](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.26...%40lunora%2Fpayment%401.0.0-alpha.27) (2026-07-19)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.27

## @lunora/payment [1.0.0-alpha.26](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.25...%40lunora%2Fpayment%401.0.0-alpha.26) (2026-07-18)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.26

## @lunora/payment [1.0.0-alpha.25](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.24...%40lunora%2Fpayment%401.0.0-alpha.25) (2026-07-17)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.5
* **@lunora/server:** upgraded to 1.0.0-alpha.25
* **@lunora/values:** upgraded to 1.0.0-alpha.8

## @lunora/payment [1.0.0-alpha.24](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.23...%40lunora%2Fpayment%401.0.0-alpha.24) (2026-07-13)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.24

## @lunora/payment [1.0.0-alpha.23](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.22...%40lunora%2Fpayment%401.0.0-alpha.23) (2026-07-11)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.4
* **@lunora/server:** upgraded to 1.0.0-alpha.23
* **@lunora/values:** upgraded to 1.0.0-alpha.7

## @lunora/payment [1.0.0-alpha.22](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.21...%40lunora%2Fpayment%401.0.0-alpha.22) (2026-07-10)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.22

## @lunora/payment [1.0.0-alpha.21](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.20...%40lunora%2Fpayment%401.0.0-alpha.21) (2026-07-08)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.3
* **@lunora/server:** upgraded to 1.0.0-alpha.21
* **@lunora/values:** upgraded to 1.0.0-alpha.6

## @lunora/payment [1.0.0-alpha.20](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.19...%40lunora%2Fpayment%401.0.0-alpha.20) (2026-07-08)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.20

## @lunora/payment [1.0.0-alpha.19](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.18...%40lunora%2Fpayment%401.0.0-alpha.19) (2026-07-07)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.18

## @lunora/payment [1.0.0-alpha.18](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.17...%40lunora%2Fpayment%401.0.0-alpha.18) (2026-07-06)

## @lunora/payment [1.0.0-alpha.17](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.16...%40lunora%2Fpayment%401.0.0-alpha.17) (2026-07-04)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.2
* **@lunora/server:** upgraded to 1.0.0-alpha.17
* **@lunora/values:** upgraded to 1.0.0-alpha.5

## @lunora/payment [1.0.0-alpha.16](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.15...%40lunora%2Fpayment%401.0.0-alpha.16) (2026-07-04)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.16

## @lunora/payment [1.0.0-alpha.15](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.14...%40lunora%2Fpayment%401.0.0-alpha.15) (2026-07-03)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.15

## @lunora/payment [1.0.0-alpha.14](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.13...%40lunora%2Fpayment%401.0.0-alpha.14) (2026-07-03)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.1
* **@lunora/server:** upgraded to 1.0.0-alpha.14
* **@lunora/values:** upgraded to 1.0.0-alpha.4

## @lunora/payment [1.0.0-alpha.13](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.12...%40lunora%2Fpayment%401.0.0-alpha.13) (2026-07-03)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.13

## @lunora/payment [1.0.0-alpha.12](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.11...%40lunora%2Fpayment%401.0.0-alpha.12) (2026-07-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.12

## @lunora/payment [1.0.0-alpha.11](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.10...%40lunora%2Fpayment%401.0.0-alpha.11) (2026-07-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.11

## @lunora/payment [1.0.0-alpha.10](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.9...%40lunora%2Fpayment%401.0.0-alpha.10) (2026-07-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.10

## @lunora/payment [1.0.0-alpha.9](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.8...%40lunora%2Fpayment%401.0.0-alpha.9) (2026-07-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.9

## @lunora/payment [1.0.0-alpha.8](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.7...%40lunora%2Fpayment%401.0.0-alpha.8) (2026-07-01)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.8

## @lunora/payment [1.0.0-alpha.7](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.6...%40lunora%2Fpayment%401.0.0-alpha.7) (2026-06-30)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.7

## @lunora/payment [1.0.0-alpha.6](https://github.com/anolilab/lunora/compare/%40lunora%2Fpayment%401.0.0-alpha.5...%40lunora%2Fpayment%401.0.0-alpha.6) (2026-06-29)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.6

## @lunora/payment [1.0.0-alpha.5](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.4...@lunora/payment@1.0.0-alpha.5) (2026-06-27)

### Features

* **queue:** add queues, pipelines, secrets bindings + studio queues page ([#30](https://github.com/anolilab/lunora/issues/30)) ([131460c](https://github.com/anolilab/lunora/commit/131460c5826f2ef600fa0ef81248ede91835dd0c)), closes [#29](https://github.com/anolilab/lunora/issues/29) [#31](https://github.com/anolilab/lunora/issues/31) [visulima#714](https://github.com/visulima/visulima/issues/714)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.5
* **@lunora/values:** upgraded to 1.0.0-alpha.3

## @lunora/payment [1.0.0-alpha.4](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.3...@lunora/payment@1.0.0-alpha.4) (2026-06-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.4

## @lunora/payment [1.0.0-alpha.3](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.2...@lunora/payment@1.0.0-alpha.3) (2026-06-27)

### Miscellaneous Chores

* update our og pacakge image ([63e6811](https://github.com/anolilab/lunora/commit/63e6811e2dfb94bc2cc38c05292b527e884660b5))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.3
* **@lunora/values:** upgraded to 1.0.0-alpha.2

## @lunora/payment [1.0.0-alpha.2](https://github.com/anolilab/lunora/compare/@lunora/payment@1.0.0-alpha.1...@lunora/payment@1.0.0-alpha.2) (2026-06-25)

### Miscellaneous Chores

* **deps:** wire fallow into every package ([896a81d](https://github.com/anolilab/lunora/commit/896a81d39a064293234bba3b734cde1036e81a67))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.2

## @lunora/payment 1.0.0-alpha.1 (2026-06-21)

### Features

* publish all packages publicly for the initial alpha release ([91781b4](https://github.com/anolilab/lunora/commit/91781b485bf7a9891805c6851fe393de5f87ef40))

### Styles

* format source with prettier and ignore generated artifacts ([c63b52a](https://github.com/anolilab/lunora/commit/c63b52a05578b8476cf627babe246acd9730c0f9))

### Miscellaneous Chores

* lunora start ([786b573](https://github.com/anolilab/lunora/commit/786b5735d986bca4df64ccf642273a085bf7d574))
* normalize package.json key order ([d7a25f0](https://github.com/anolilab/lunora/commit/d7a25f00e0f665dd113ad17e98081b9bd69a1989))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.1
* **@lunora/values:** upgraded to 1.0.0-alpha.1
