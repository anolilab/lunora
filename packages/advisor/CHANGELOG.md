## @lunora/advisor [1.0.0-alpha.312](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.311...@lunora/advisor@1.0.0-alpha.312) (2026-12-22)

- fix(advisor): keep a prefix index that findMany or a relation load walks in order (#2116)

## @lunora/advisor [1.0.0-alpha.311](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.310...@lunora/advisor@1.0.0-alpha.311) (2026-12-22)

- fix(advisor): keep a prefix index that a read takes in its own order (#2114)

## @lunora/advisor [1.0.0-alpha.310](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.309...@lunora/advisor@1.0.0-alpha.310) (2026-12-22)

- release every package

## @lunora/advisor [1.0.0-alpha.309](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.308...@lunora/advisor@1.0.0-alpha.309) (2026-12-21)

- security: stop masks, export signatures and approval prompts silently not applying (#2011)

## @lunora/advisor [1.0.0-alpha.308](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.307...@lunora/advisor@1.0.0-alpha.308) (2026-12-20)

- feat(do): evaluate alert rules on the shard alarm and list them in Studio (#1993)

## @lunora/advisor [1.0.0-alpha.307](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.306...@lunora/advisor@1.0.0-alpha.307) (2026-12-20)

- feat(shard-engine)!: derive mask index fields from the writer's schema (#1980)

## @lunora/advisor [1.0.0-alpha.306](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.305...@lunora/advisor@1.0.0-alpha.306) (2026-12-20)

- feat(advisor): flag masked tables with undeclared index fields (#1977)

## @lunora/advisor [1.0.0-alpha.305](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.304...@lunora/advisor@1.0.0-alpha.305) (2026-12-18)

- feat(bindings): read many KV keys in one operation with ctx.kv.getMany (#1942)

## @lunora/advisor [1.0.0-alpha.304](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.303...@lunora/advisor@1.0.0-alpha.304) (2026-12-16)

- feat(server): add typed application events (#1898)
- feat(cli)!: add lunora pull to copy deployed shard data into dev (#1899)

## @lunora/advisor [1.0.0-alpha.303](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.302...@lunora/advisor@1.0.0-alpha.303) (2026-12-16)

- feat(server): add forbid() policies and nudge towards rls("required") (#1901)

## @lunora/advisor [1.0.0-alpha.302](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.301...@lunora/advisor@1.0.0-alpha.302) (2026-12-09)

- feat(server)!: add defineLock for non-blocking action locks (#1868)

## @lunora/advisor [1.0.0-alpha.301](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.300...@lunora/advisor@1.0.0-alpha.301) (2026-12-04)

- fix(advisor): point public actions at a durable rate-limit store (#1823)

## @lunora/advisor [1.0.0-alpha.300](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.299...@lunora/advisor@1.0.0-alpha.300) (2026-12-04)

- fix(config): summarise exempted advisories in the bundler banner (#1821)

## @lunora/advisor [1.0.0-alpha.299](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.298...@lunora/advisor@1.0.0-alpha.299) (2026-12-01)

- deps(test)!: update vitest to 5 and CodSpeed to 6 (#1804)

## @lunora/advisor [1.0.0-alpha.298](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.297...@lunora/advisor@1.0.0-alpha.298) (2026-11-26)

- fix(auth): update better-auth to 1.7.28 (#1715)

## @lunora/advisor [1.0.0-alpha.297](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.296...@lunora/advisor@1.0.0-alpha.297) (2026-11-24)

- fix(advisor): keep table accepts exact and skip CAPTCHA on admin actions (#1690)

## @lunora/advisor [1.0.0-alpha.296](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.295...@lunora/advisor@1.0.0-alpha.296) (2026-11-24)

- fix(advisor): let reviewed WARN and INFO findings be accepted (#1685)

## @lunora/advisor [1.0.0-alpha.295](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.294...@lunora/advisor@1.0.0-alpha.295) (2026-11-14)

- fix(codegen): scope kv, storage and container keys by identity only (#1588)

## @lunora/advisor [1.0.0-alpha.294](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.293...@lunora/advisor@1.0.0-alpha.294) (2026-11-14)

- feat(advisor): suppress one finding at one site with an inline directive (#1587)

## @lunora/advisor [1.0.0-alpha.293](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.292...@lunora/advisor@1.0.0-alpha.293) (2026-11-14)

- feat(advisor): report source locations on schema and config findings (#1586)

## @lunora/advisor [1.0.0-alpha.292](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.291...@lunora/advisor@1.0.0-alpha.292) (2026-11-14)

- feat(advisor): report declaration file and line on declaration findings (#1584)

## @lunora/advisor [1.0.0-alpha.291](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.290...@lunora/advisor@1.0.0-alpha.291) (2026-11-14)

- fix(codegen): follow sql text through consts and casts for sql_injection_risk (#1565)
- fix: land five small audit fixes (#1538)
- fix(codegen): see ctx.db facade writes in the identity and insert feeders (#1566)
- fix(advisor): isolate a throwing lint in runAdvisor (#1564)
- fix(studio): stop reporting unstampable indexes as dead (#1576)
- fix(codegen): fold numeric duration arithmetic for expiry and tolerance lints (#1577)

## @lunora/advisor [1.0.0-alpha.290](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.289...@lunora/advisor@1.0.0-alpha.290) (2026-11-07)

- feat(notify): forward FCM platform fields, add topic sends (#1505)

## @lunora/advisor [1.0.0-alpha.289](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.288...@lunora/advisor@1.0.0-alpha.289) (2026-11-04)

- fix(notify): mint FCM access tokens from a service-account key (#1471)

## @lunora/advisor [1.0.0-alpha.288](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.287...@lunora/advisor@1.0.0-alpha.288) (2026-11-04)

- Serve the advisor procedure list from a generated sidecar and an opt-in companion Worker instead of the generated worker (#1465, #1473). Breaking on alpha: `__lunora_admin__:getAdvisorProcedures`, `ShardDO.advisorProcedures()` and the `LUNORA_ADVISOR_PROCEDURES` literal are removed; re-run `lunora codegen` after upgrading, or `tsc` fails with TS4113 on the old `_generated/shard.ts`.

## @lunora/advisor [1.0.0-alpha.287](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.286...@lunora/advisor@1.0.0-alpha.287) (2026-11-04)

- Release 1.0.0-alpha.287. Commit a2f1851 set this version and it was never published, so it is released from HEAD.

## @lunora/advisor [1.0.0-alpha.286](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.285...@lunora/advisor@1.0.0-alpha.286) (2026-11-03)

### Build System

* **typecheck:** check lint:types with tsrs instead of tsc ([#1450](https://github.com/anolilab/lunora/issues/1450)) ([34dab36](https://github.com/anolilab/lunora/commit/34dab36db2d19fdfa95dcedf470994fa660002b4))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.267

## @lunora/advisor [1.0.0-alpha.285](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.284...@lunora/advisor@1.0.0-alpha.285) (2026-11-03)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.266

## @lunora/advisor [1.0.0-alpha.284](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.283...@lunora/advisor@1.0.0-alpha.284) (2026-11-02)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.85
* **@lunora/server:** upgraded to 1.0.0-alpha.265
* **@lunora/values:** upgraded to 1.0.0-alpha.94

## @lunora/advisor [1.0.0-alpha.283](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.282...@lunora/advisor@1.0.0-alpha.283) (2026-11-02)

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

## @lunora/advisor [1.0.0-alpha.282](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.281...@lunora/advisor@1.0.0-alpha.282) (2026-11-02)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.83
* **@lunora/server:** upgraded to 1.0.0-alpha.263
* **@lunora/values:** upgraded to 1.0.0-alpha.92

## @lunora/advisor [1.0.0-alpha.281](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.280...@lunora/advisor@1.0.0-alpha.281) (2026-11-02)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.82
* **@lunora/server:** upgraded to 1.0.0-alpha.262
* **@lunora/values:** upgraded to 1.0.0-alpha.91

## @lunora/advisor [1.0.0-alpha.280](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.279...@lunora/advisor@1.0.0-alpha.280) (2026-10-31)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.81
* **@lunora/server:** upgraded to 1.0.0-alpha.261
* **@lunora/values:** upgraded to 1.0.0-alpha.90

## @lunora/advisor [1.0.0-alpha.279](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.278...@lunora/advisor@1.0.0-alpha.279) (2026-10-31)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.260

## @lunora/advisor [1.0.0-alpha.278](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.277...@lunora/advisor@1.0.0-alpha.278) (2026-10-31)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.80
* **@lunora/server:** upgraded to 1.0.0-alpha.259
* **@lunora/values:** upgraded to 1.0.0-alpha.89

## @lunora/advisor [1.0.0-alpha.277](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.276...@lunora/advisor@1.0.0-alpha.277) (2026-10-30)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.79
* **@lunora/server:** upgraded to 1.0.0-alpha.258
* **@lunora/values:** upgraded to 1.0.0-alpha.88

## @lunora/advisor [1.0.0-alpha.276](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.275...@lunora/advisor@1.0.0-alpha.276) (2026-10-30)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.78
* **@lunora/server:** upgraded to 1.0.0-alpha.257
* **@lunora/values:** upgraded to 1.0.0-alpha.87

## @lunora/advisor [1.0.0-alpha.275](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.274...@lunora/advisor@1.0.0-alpha.275) (2026-10-30)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.256

## @lunora/advisor [1.0.0-alpha.274](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.273...@lunora/advisor@1.0.0-alpha.274) (2026-10-30)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.255

## @lunora/advisor [1.0.0-alpha.272](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.271...@lunora/advisor@1.0.0-alpha.272) (2026-10-30)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.253

## @lunora/advisor [1.0.0-alpha.271](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.270...@lunora/advisor@1.0.0-alpha.271) (2026-10-29)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.252

## @lunora/advisor [1.0.0-alpha.270](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.269...@lunora/advisor@1.0.0-alpha.270) (2026-10-29)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.251

## @lunora/advisor [1.0.0-alpha.269](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.268...@lunora/advisor@1.0.0-alpha.269) (2026-10-29)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.250

## @lunora/advisor [1.0.0-alpha.268](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.267...@lunora/advisor@1.0.0-alpha.268) (2026-10-29)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.249

## @lunora/advisor [1.0.0-alpha.267](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.266...@lunora/advisor@1.0.0-alpha.267) (2026-10-28)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.248

## @lunora/advisor [1.0.0-alpha.266](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.265...@lunora/advisor@1.0.0-alpha.266) (2026-10-28)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.247
* **@lunora/values:** upgraded to 1.0.0-alpha.85

## @lunora/advisor [1.0.0-alpha.265](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.264...@lunora/advisor@1.0.0-alpha.265) (2026-10-28)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.246

## @lunora/advisor [1.0.0-alpha.264](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.263...@lunora/advisor@1.0.0-alpha.264) (2026-10-28)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.74
* **@lunora/server:** upgraded to 1.0.0-alpha.245
* **@lunora/values:** upgraded to 1.0.0-alpha.84

## @lunora/advisor [1.0.0-alpha.263](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.262...@lunora/advisor@1.0.0-alpha.263) (2026-10-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.244

## @lunora/advisor [1.0.0-alpha.262](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.261...@lunora/advisor@1.0.0-alpha.262) (2026-10-27)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.73
* **@lunora/server:** upgraded to 1.0.0-alpha.243
* **@lunora/values:** upgraded to 1.0.0-alpha.83

## @lunora/advisor [1.0.0-alpha.261](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.260...@lunora/advisor@1.0.0-alpha.261) (2026-10-26)

### Features

* **server:** require the table for ctx.db by-id reads and writes ([#1344](https://github.com/anolilab/lunora/issues/1344)) ([97244c5](https://github.com/anolilab/lunora/commit/97244c5eae27fb0c9ab19a71e7e0b50b02b13782))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.242

## @lunora/advisor [1.0.0-alpha.260](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.259...@lunora/advisor@1.0.0-alpha.260) (2026-10-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.72
* **@lunora/server:** upgraded to 1.0.0-alpha.241
* **@lunora/values:** upgraded to 1.0.0-alpha.82

## @lunora/advisor [1.0.0-alpha.259](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.258...@lunora/advisor@1.0.0-alpha.259) (2026-10-26)

### Features

* **server:** require the table in ctx.db.get(table, id) ([#1342](https://github.com/anolilab/lunora/issues/1342)) ([92cca06](https://github.com/anolilab/lunora/commit/92cca0604d33fc93db2ad49530572e8b99508f3b))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.240

## @lunora/advisor [1.0.0-alpha.258](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.257...@lunora/advisor@1.0.0-alpha.258) (2026-10-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.239

## @lunora/advisor [1.0.0-alpha.257](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.256...@lunora/advisor@1.0.0-alpha.257) (2026-10-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.71
* **@lunora/server:** upgraded to 1.0.0-alpha.238
* **@lunora/values:** upgraded to 1.0.0-alpha.81

## @lunora/advisor [1.0.0-alpha.256](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.255...@lunora/advisor@1.0.0-alpha.256) (2026-10-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.237

## @lunora/advisor [1.0.0-alpha.255](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.254...@lunora/advisor@1.0.0-alpha.255) (2026-10-25)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.70
* **@lunora/server:** upgraded to 1.0.0-alpha.236
* **@lunora/values:** upgraded to 1.0.0-alpha.80

## @lunora/advisor [1.0.0-alpha.254](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.253...@lunora/advisor@1.0.0-alpha.254) (2026-10-24)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.69
* **@lunora/server:** upgraded to 1.0.0-alpha.235
* **@lunora/values:** upgraded to 1.0.0-alpha.79

## @lunora/advisor [1.0.0-alpha.253](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.252...@lunora/advisor@1.0.0-alpha.253) (2026-10-23)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.234

## @lunora/advisor [1.0.0-alpha.252](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.251...@lunora/advisor@1.0.0-alpha.252) (2026-10-23)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.233

## @lunora/advisor [1.0.0-alpha.251](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.250...@lunora/advisor@1.0.0-alpha.251) (2026-10-22)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.232

## @lunora/advisor [1.0.0-alpha.250](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.249...@lunora/advisor@1.0.0-alpha.250) (2026-10-22)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.231

## @lunora/advisor [1.0.0-alpha.249](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.248...@lunora/advisor@1.0.0-alpha.249) (2026-10-22)

### Features

* **do:** add ctx.random, seeded by the replay key ([#1288](https://github.com/anolilab/lunora/issues/1288)) ([7130f4e](https://github.com/anolilab/lunora/commit/7130f4e136732fe39198ad989f4e6a1f3460fe94))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.230

## @lunora/advisor [1.0.0-alpha.248](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.247...@lunora/advisor@1.0.0-alpha.248) (2026-10-22)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.229

## @lunora/advisor [1.0.0-alpha.247](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.246...@lunora/advisor@1.0.0-alpha.247) (2026-10-20)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.68
* **@lunora/server:** upgraded to 1.0.0-alpha.228
* **@lunora/values:** upgraded to 1.0.0-alpha.78

## @lunora/advisor [1.0.0-alpha.246](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.245...@lunora/advisor@1.0.0-alpha.246) (2026-10-20)

### Bug Fixes

* **auth-ui,templates,cli:** captcha reset, resend cooldown, single app definition, open-shard deploy gate ([#1278](https://github.com/anolilab/lunora/issues/1278)) ([8718fe1](https://github.com/anolilab/lunora/commit/8718fe12223aa635a7d332210e8fb344014b19f9))

## @lunora/advisor [1.0.0-alpha.245](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.244...@lunora/advisor@1.0.0-alpha.245) (2026-10-20)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.227

## @lunora/advisor [1.0.0-alpha.244](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.243...@lunora/advisor@1.0.0-alpha.244) (2026-10-20)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.226

## @lunora/advisor [1.0.0-alpha.243](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.242...@lunora/advisor@1.0.0-alpha.243) (2026-10-20)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.67
* **@lunora/server:** upgraded to 1.0.0-alpha.225
* **@lunora/values:** upgraded to 1.0.0-alpha.77

## @lunora/advisor [1.0.0-alpha.242](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.241...@lunora/advisor@1.0.0-alpha.242) (2026-10-20)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.66
* **@lunora/server:** upgraded to 1.0.0-alpha.224
* **@lunora/values:** upgraded to 1.0.0-alpha.76

## @lunora/advisor [1.0.0-alpha.241](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.240...@lunora/advisor@1.0.0-alpha.241) (2026-10-19)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.65
* **@lunora/server:** upgraded to 1.0.0-alpha.223
* **@lunora/values:** upgraded to 1.0.0-alpha.75

## @lunora/advisor [1.0.0-alpha.240](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.239...@lunora/advisor@1.0.0-alpha.240) (2026-10-19)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.64
* **@lunora/server:** upgraded to 1.0.0-alpha.222
* **@lunora/values:** upgraded to 1.0.0-alpha.74

## @lunora/advisor [1.0.0-alpha.239](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.238...@lunora/advisor@1.0.0-alpha.239) (2026-10-19)

### Bug Fixes

* **advisor:** point lint remediations at the real span and trace APIs ([#1262](https://github.com/anolilab/lunora/issues/1262)) ([2376f87](https://github.com/anolilab/lunora/commit/2376f87994b05f1fc7196eb9b533a8a66a202963))

## @lunora/advisor [1.0.0-alpha.238](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.237...@lunora/advisor@1.0.0-alpha.238) (2026-10-19)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.63
* **@lunora/server:** upgraded to 1.0.0-alpha.221
* **@lunora/values:** upgraded to 1.0.0-alpha.73

## @lunora/advisor [1.0.0-alpha.237](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.236...@lunora/advisor@1.0.0-alpha.237) (2026-10-19)

### Features

* **cli:** add a cloudflare cost audit skill and a cron cadence lint ([#1269](https://github.com/anolilab/lunora/issues/1269)) ([365571a](https://github.com/anolilab/lunora/commit/365571a2c39e366e3ba9826ce5656ff1526d8015))

## @lunora/advisor [1.0.0-alpha.236](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.235...@lunora/advisor@1.0.0-alpha.236) (2026-10-18)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.220

## @lunora/advisor [1.0.0-alpha.235](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.234...@lunora/advisor@1.0.0-alpha.235) (2026-10-18)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.219

## @lunora/advisor [1.0.0-alpha.234](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.233...@lunora/advisor@1.0.0-alpha.234) (2026-10-18)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.218

## @lunora/advisor [1.0.0-alpha.233](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.232...@lunora/advisor@1.0.0-alpha.233) (2026-10-18)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.62
* **@lunora/server:** upgraded to 1.0.0-alpha.217
* **@lunora/values:** upgraded to 1.0.0-alpha.72

## @lunora/advisor [1.0.0-alpha.232](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.231...@lunora/advisor@1.0.0-alpha.232) (2026-10-18)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.61
* **@lunora/server:** upgraded to 1.0.0-alpha.216
* **@lunora/values:** upgraded to 1.0.0-alpha.71

## @lunora/advisor [1.0.0-alpha.231](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.230...@lunora/advisor@1.0.0-alpha.231) (2026-10-18)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.60
* **@lunora/server:** upgraded to 1.0.0-alpha.215
* **@lunora/values:** upgraded to 1.0.0-alpha.70

## @lunora/advisor [1.0.0-alpha.230](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.229...@lunora/advisor@1.0.0-alpha.230) (2026-10-18)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.214

## @lunora/advisor [1.0.0-alpha.229](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.228...@lunora/advisor@1.0.0-alpha.229) (2026-10-18)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.213

## @lunora/advisor [1.0.0-alpha.228](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.227...@lunora/advisor@1.0.0-alpha.228) (2026-10-18)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.59
* **@lunora/server:** upgraded to 1.0.0-alpha.212
* **@lunora/values:** upgraded to 1.0.0-alpha.69

## @lunora/advisor [1.0.0-alpha.227](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.226...@lunora/advisor@1.0.0-alpha.227) (2026-10-17)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.58
* **@lunora/server:** upgraded to 1.0.0-alpha.211
* **@lunora/values:** upgraded to 1.0.0-alpha.68

## @lunora/advisor [1.0.0-alpha.226](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.225...@lunora/advisor@1.0.0-alpha.226) (2026-10-17)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.210

## @lunora/advisor [1.0.0-alpha.225](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.224...@lunora/advisor@1.0.0-alpha.225) (2026-10-16)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.209

## @lunora/advisor [1.0.0-alpha.224](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.223...@lunora/advisor@1.0.0-alpha.224) (2026-10-16)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.57
* **@lunora/server:** upgraded to 1.0.0-alpha.208
* **@lunora/values:** upgraded to 1.0.0-alpha.67

## @lunora/advisor [1.0.0-alpha.223](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.222...@lunora/advisor@1.0.0-alpha.223) (2026-10-16)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.207

## @lunora/advisor [1.0.0-alpha.222](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.221...@lunora/advisor@1.0.0-alpha.222) (2026-10-15)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.206

## @lunora/advisor [1.0.0-alpha.221](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.220...@lunora/advisor@1.0.0-alpha.221) (2026-10-15)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.205

## @lunora/advisor [1.0.0-alpha.220](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.219...@lunora/advisor@1.0.0-alpha.220) (2026-10-15)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.204

## @lunora/advisor [1.0.0-alpha.219](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.218...@lunora/advisor@1.0.0-alpha.219) (2026-10-15)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.56
* **@lunora/server:** upgraded to 1.0.0-alpha.203
* **@lunora/values:** upgraded to 1.0.0-alpha.66

## @lunora/advisor [1.0.0-alpha.218](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.217...@lunora/advisor@1.0.0-alpha.218) (2026-10-15)

### Performance Improvements

* **ai:** write rag chunks in upsertMany batches ([#1179](https://github.com/anolilab/lunora/issues/1179)) ([4f34594](https://github.com/anolilab/lunora/commit/4f34594f8fa3d4b1c1f397ba01a331dcf000969e)), closes [#0](https://github.com/anolilab/lunora/issues/0) [#0](https://github.com/anolilab/lunora/issues/0) [#0](https://github.com/anolilab/lunora/issues/0) [#0](https://github.com/anolilab/lunora/issues/0)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.202

## @lunora/advisor [1.0.0-alpha.217](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.216...@lunora/advisor@1.0.0-alpha.217) (2026-10-15)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.201

## @lunora/advisor [1.0.0-alpha.216](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.215...@lunora/advisor@1.0.0-alpha.216) (2026-10-15)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.55
* **@lunora/server:** upgraded to 1.0.0-alpha.200
* **@lunora/values:** upgraded to 1.0.0-alpha.65

## @lunora/advisor [1.0.0-alpha.215](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.214...@lunora/advisor@1.0.0-alpha.215) (2026-10-14)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.199

## @lunora/advisor [1.0.0-alpha.214](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.213...@lunora/advisor@1.0.0-alpha.214) (2026-10-14)

### Bug Fixes

* **advisor:** clear count_without_index for index-backed counts and cover queue_dispatch_cycle end to end ([#1164](https://github.com/anolilab/lunora/issues/1164)) ([d53ae71](https://github.com/anolilab/lunora/commit/d53ae711ee9eedd9d93585a27dfadc5b470bc51e))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.198

## @lunora/advisor [1.0.0-alpha.213](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.212...@lunora/advisor@1.0.0-alpha.213) (2026-10-14)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.197

## @lunora/advisor [1.0.0-alpha.212](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.211...@lunora/advisor@1.0.0-alpha.212) (2026-10-14)

### Features

* **advisor:** lint queue cycles, unindexed count, short polls, idle containers ([#1150](https://github.com/anolilab/lunora/issues/1150)) ([062c895](https://github.com/anolilab/lunora/commit/062c89562bd6de4825e744f9d01f88b49fa711f0))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.196

## @lunora/advisor [1.0.0-alpha.211](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.210...@lunora/advisor@1.0.0-alpha.211) (2026-10-14)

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


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.54
* **@lunora/server:** upgraded to 1.0.0-alpha.195
* **@lunora/values:** upgraded to 1.0.0-alpha.64

## @lunora/advisor [1.0.0-alpha.210](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.209...@lunora/advisor@1.0.0-alpha.210) (2026-10-13)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.194

## @lunora/advisor [1.0.0-alpha.209](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.208...@lunora/advisor@1.0.0-alpha.209) (2026-10-12)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.53
* **@lunora/server:** upgraded to 1.0.0-alpha.193
* **@lunora/values:** upgraded to 1.0.0-alpha.63

## @lunora/advisor [1.0.0-alpha.208](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.207...@lunora/advisor@1.0.0-alpha.208) (2026-10-12)

### Bug Fixes

* **ratelimit:** make the D1-backed consume atomic with ctx.db.patchIf ([#1133](https://github.com/anolilab/lunora/issues/1133)) ([e137141](https://github.com/anolilab/lunora/commit/e137141443492eca6a7485341f4e6f8486864089))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.192

## @lunora/advisor [1.0.0-alpha.207](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.206...@lunora/advisor@1.0.0-alpha.207) (2026-10-12)

### Features

* **advisor:** flag sweeps that re-read the same rows ([#1128](https://github.com/anolilab/lunora/issues/1128)) ([74d1afe](https://github.com/anolilab/lunora/commit/74d1afe69890497132a889d0a28f0d805c067d59))

### Bug Fixes

* close audit findings from the 2026-10-10 review ([#1129](https://github.com/anolilab/lunora/issues/1129)) ([9acca87](https://github.com/anolilab/lunora/commit/9acca8722e592f61060f872e1906af1e5f44fb62))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.191

## @lunora/advisor [1.0.0-alpha.206](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.205...@lunora/advisor@1.0.0-alpha.206) (2026-10-10)

### Features

* ctx.newId, a replay-stable id for mutations; one cyrb53 hash ([#1090](https://github.com/anolilab/lunora/issues/1090)) ([b59709a](https://github.com/anolilab/lunora/commit/b59709abba15f380fb2f8954b2f647d875d1fcfb))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.190
* **@lunora/values:** upgraded to 1.0.0-alpha.62

## @lunora/advisor [1.0.0-alpha.205](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.204...@lunora/advisor@1.0.0-alpha.205) (2026-10-09)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.189

## @lunora/advisor [1.0.0-alpha.204](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.203...@lunora/advisor@1.0.0-alpha.204) (2026-10-09)

### Features

* **server,codegen:** platformAdmin admin marker and defineIdentityGuard declared guards ([#1085](https://github.com/anolilab/lunora/issues/1085)) ([b37d345](https://github.com/anolilab/lunora/commit/b37d3454e504d707e503c23b5f2af22ee5e3315c))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.188

## @lunora/advisor [1.0.0-alpha.203](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.202...@lunora/advisor@1.0.0-alpha.203) (2026-10-09)

### Bug Fixes

* **advisor:** owner_field_from_args_not_auth recognizes guards and admin builders ([#1076](https://github.com/anolilab/lunora/issues/1076)) ([9371f94](https://github.com/anolilab/lunora/commit/9371f9473e4b8705b4409831bfe0271504fc00b9))

## @lunora/advisor [1.0.0-alpha.202](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.201...@lunora/advisor@1.0.0-alpha.202) (2026-10-09)

### Features

* **advisor:** flag exitless loops and unguarded dispatch cycles ([#1047](https://github.com/anolilab/lunora/issues/1047)) ([9558953](https://github.com/anolilab/lunora/commit/95589536a1e474c65ccda45e4260ed3436de2362))

## @lunora/advisor [1.0.0-alpha.201](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.200...@lunora/advisor@1.0.0-alpha.201) (2026-10-08)

### Bug Fixes

* **queue:** route renamed queues, add maxConcurrency, type ctx.queues ([#1041](https://github.com/anolilab/lunora/issues/1041)) ([57c6a86](https://github.com/anolilab/lunora/commit/57c6a867ca68630d8662fe78196c4afa6cf35517))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.187

## @lunora/advisor [1.0.0-alpha.200](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.199...@lunora/advisor@1.0.0-alpha.200) (2026-10-08)

### Bug Fixes

* **notify:** errors range, per-message urgency, channel secrets, SW hang ([#1043](https://github.com/anolilab/lunora/issues/1043)) ([f0e6b1c](https://github.com/anolilab/lunora/commit/f0e6b1cea73d9f5f05b793a1ebf79306e159c148))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.52
* **@lunora/server:** upgraded to 1.0.0-alpha.186
* **@lunora/values:** upgraded to 1.0.0-alpha.61

## @lunora/advisor [1.0.0-alpha.199](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.198...@lunora/advisor@1.0.0-alpha.199) (2026-10-07)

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

## @lunora/advisor [1.0.0-alpha.198](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.197...@lunora/advisor@1.0.0-alpha.198) (2026-10-07)

### ⚠ BREAKING CHANGES

* **codegen,cli:** references to a function in a folder use the nested path
(`api.<folder>.<file>.<fn>`). An export named like a file in the same-named folder
(`billing.ts` exporting `invoices` beside `billing/invoices.ts`) is now a codegen error.
* **codegen,cli:** import `internal` from `./_generated/internal` instead of
`./_generated/api`. `anyApi` and `AnyApi` are removed from `@lunora/server` and
`@lunora/client`; build a reference by hand as `{ __lunoraRef: "<namespace>:<fn>" }`.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

* fix(advisor): match privileged dispatches by dispatch namespace

`privileged_dispatch_unvalidated_payload` compared the target file read off an `api.*` path with
the procedure's real file path, so a target in `lunora/<dir>/index.ts` or a hyphenated folder
never matched and an RLS bypass through it went unflagged. Both sides now compare as dispatch
namespaces.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

* docs(roadmap): list nested api and the deploy architecture diff

Also sorts namespace members inside the codegen tree, so every emitter gets the same
alphabetical order without pre-sorting (no generated output changes).

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

* fix(playground): sort split imports and read internal from internal.ts

The codemod that moved `internal` to `_generated/internal` left two import blocks unsorted, and
the playground smoke test still looked for `InternalApiTypes` inside `api.ts`.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

* fix(cli): keep a skipped codegen run from clearing the architecture baseline

With `--skip-codegen` there is no manifest, which the last-module handling read as "every
module removed" and recorded an empty baseline. The diff now runs only when codegen did. Also
update the scheduler skill's `fnRef` rule for nested paths and correct an advisor comment.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

### Features

* **codegen,cli:** nested plain-object api, separate internal.ts, deploy architecture diff ([#1030](https://github.com/anolilab/lunora/issues/1030)) ([9c5cefd](https://github.com/anolilab/lunora/commit/9c5cefdf9d71370f55404d22700c6d445132092e)), closes [#1029](https://github.com/anolilab/lunora/issues/1029) [#1029](https://github.com/anolilab/lunora/issues/1029)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.185

## @lunora/advisor [1.0.0-alpha.197](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.196...@lunora/advisor@1.0.0-alpha.197) (2026-10-07)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.184

## @lunora/advisor [1.0.0-alpha.196](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.195...@lunora/advisor@1.0.0-alpha.196) (2026-10-07)

### Features

* **advisor:** flag topics with more than 10 subscriptions ([#1016](https://github.com/anolilab/lunora/issues/1016)) ([472b256](https://github.com/anolilab/lunora/commit/472b256f7f37bebbd8aee1ec32a02acef8cad8a4))

## @lunora/advisor [1.0.0-alpha.195](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.194...@lunora/advisor@1.0.0-alpha.195) (2026-10-06)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.183

## @lunora/advisor [1.0.0-alpha.194](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.193...@lunora/advisor@1.0.0-alpha.194) (2026-10-06)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.182

## @lunora/advisor [1.0.0-alpha.193](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.192...@lunora/advisor@1.0.0-alpha.193) (2026-10-06)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.181

## @lunora/advisor [1.0.0-alpha.192](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.191...@lunora/advisor@1.0.0-alpha.192) (2026-10-06)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.180

## @lunora/advisor [1.0.0-alpha.191](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.190...@lunora/advisor@1.0.0-alpha.191) (2026-10-06)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.179

## @lunora/advisor [1.0.0-alpha.190](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.189...@lunora/advisor@1.0.0-alpha.190) (2026-10-05)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.178

## @lunora/advisor [1.0.0-alpha.189](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.188...@lunora/advisor@1.0.0-alpha.189) (2026-10-03)

### Bug Fixes

* **codegen:** owner-taint, ctx resolution and export-registration follow-ups ([#961](https://github.com/anolilab/lunora/issues/961)) ([ae5bed3](https://github.com/anolilab/lunora/commit/ae5bed3be46885cbc48eda675aa4a8da8bd7199a)), closes [#960](https://github.com/anolilab/lunora/issues/960) [#960](https://github.com/anolilab/lunora/issues/960) [#957](https://github.com/anolilab/lunora/issues/957)

## @lunora/advisor [1.0.0-alpha.188](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.187...@lunora/advisor@1.0.0-alpha.188) (2026-10-03)

### Bug Fixes

* **codegen:** owner-scope only the mutator's own args parameter ([#958](https://github.com/anolilab/lunora/issues/958)) ([cf4003a](https://github.com/anolilab/lunora/commit/cf4003a8df06ba4556e8f26688823f97dae3611f)), closes [#957](https://github.com/anolilab/lunora/issues/957)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.177

## @lunora/advisor [1.0.0-alpha.187](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.186...@lunora/advisor@1.0.0-alpha.187) (2026-10-03)

### Bug Fixes

* **codegen:** attribute helper writes to their exported callers ([#954](https://github.com/anolilab/lunora/issues/954)) ([91467c4](https://github.com/anolilab/lunora/commit/91467c45d17123552f41e2c6caf8011ce74d911d))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.176

## @lunora/advisor [1.0.0-alpha.186](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.185...@lunora/advisor@1.0.0-alpha.186) (2026-10-03)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.175

## @lunora/advisor [1.0.0-alpha.185](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.184...@lunora/advisor@1.0.0-alpha.185) (2026-10-03)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.174

## @lunora/advisor [1.0.0-alpha.184](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.183...@lunora/advisor@1.0.0-alpha.184) (2026-10-03)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.173

## @lunora/advisor [1.0.0-alpha.183](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.182...@lunora/advisor@1.0.0-alpha.183) (2026-10-03)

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


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.50
* **@lunora/server:** upgraded to 1.0.0-alpha.172
* **@lunora/values:** upgraded to 1.0.0-alpha.60

## @lunora/advisor [1.0.0-alpha.182](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.181...@lunora/advisor@1.0.0-alpha.182) (2026-10-03)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.171

## @lunora/advisor [1.0.0-alpha.181](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.180...@lunora/advisor@1.0.0-alpha.181) (2026-10-02)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.49
* **@lunora/server:** upgraded to 1.0.0-alpha.170
* **@lunora/values:** upgraded to 1.0.0-alpha.59

## @lunora/advisor [1.0.0-alpha.180](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.179...@lunora/advisor@1.0.0-alpha.180) (2026-10-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.169

## @lunora/advisor [1.0.0-alpha.179](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.178...@lunora/advisor@1.0.0-alpha.179) (2026-10-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.168

## @lunora/advisor [1.0.0-alpha.178](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.177...@lunora/advisor@1.0.0-alpha.178) (2026-10-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.167

## @lunora/advisor [1.0.0-alpha.177](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.176...@lunora/advisor@1.0.0-alpha.177) (2026-10-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.166

## @lunora/advisor [1.0.0-alpha.176](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.175...@lunora/advisor@1.0.0-alpha.176) (2026-10-01)

### Features

* **codegen:** modules, a call-graph manifest and an architecture view ([#917](https://github.com/anolilab/lunora/issues/917)) ([522a779](https://github.com/anolilab/lunora/commit/522a7799d183c20d1edeb8cbd8b72939eb847fb2))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.165

## @lunora/advisor [1.0.0-alpha.175](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.174...@lunora/advisor@1.0.0-alpha.175) (2026-10-01)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.164

## @lunora/advisor [1.0.0-alpha.174](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.173...@lunora/advisor@1.0.0-alpha.174) (2026-09-30)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.48
* **@lunora/server:** upgraded to 1.0.0-alpha.163
* **@lunora/values:** upgraded to 1.0.0-alpha.58

## @lunora/advisor [1.0.0-alpha.173](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.172...@lunora/advisor@1.0.0-alpha.173) (2026-09-30)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.162

## @lunora/advisor [1.0.0-alpha.172](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.171...@lunora/advisor@1.0.0-alpha.172) (2026-09-30)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.161

## @lunora/advisor [1.0.0-alpha.171](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.170...@lunora/advisor@1.0.0-alpha.171) (2026-09-29)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.160

## @lunora/advisor [1.0.0-alpha.170](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.169...@lunora/advisor@1.0.0-alpha.170) (2026-09-29)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.159

## @lunora/advisor [1.0.0-alpha.169](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.168...@lunora/advisor@1.0.0-alpha.169) (2026-09-28)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.158

## @lunora/advisor [1.0.0-alpha.168](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.167...@lunora/advisor@1.0.0-alpha.168) (2026-09-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.157

## @lunora/advisor [1.0.0-alpha.167](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.166...@lunora/advisor@1.0.0-alpha.167) (2026-09-27)

### Code Refactoring

* **advisor:** remove dead code and unused auth-ui deps ([#881](https://github.com/anolilab/lunora/issues/881)) ([4d9c843](https://github.com/anolilab/lunora/commit/4d9c843452707a92e74df092285f0bc7330352d6))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.46
* **@lunora/server:** upgraded to 1.0.0-alpha.156
* **@lunora/values:** upgraded to 1.0.0-alpha.57

## @lunora/advisor [1.0.0-alpha.166](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.165...@lunora/advisor@1.0.0-alpha.166) (2026-09-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.155

## @lunora/advisor [1.0.0-alpha.165](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.164...@lunora/advisor@1.0.0-alpha.165) (2026-09-27)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.45
* **@lunora/server:** upgraded to 1.0.0-alpha.154
* **@lunora/values:** upgraded to 1.0.0-alpha.56

## @lunora/advisor [1.0.0-alpha.164](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.163...@lunora/advisor@1.0.0-alpha.164) (2026-09-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.153

## @lunora/advisor [1.0.0-alpha.163](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.162...@lunora/advisor@1.0.0-alpha.163) (2026-09-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.44
* **@lunora/server:** upgraded to 1.0.0-alpha.152
* **@lunora/values:** upgraded to 1.0.0-alpha.55

## @lunora/advisor [1.0.0-alpha.162](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.161...@lunora/advisor@1.0.0-alpha.162) (2026-09-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.151

## @lunora/advisor [1.0.0-alpha.161](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.160...@lunora/advisor@1.0.0-alpha.161) (2026-09-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.43
* **@lunora/server:** upgraded to 1.0.0-alpha.150
* **@lunora/values:** upgraded to 1.0.0-alpha.54

## @lunora/advisor [1.0.0-alpha.160](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.159...@lunora/advisor@1.0.0-alpha.160) (2026-09-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.42
* **@lunora/server:** upgraded to 1.0.0-alpha.149
* **@lunora/values:** upgraded to 1.0.0-alpha.53

## @lunora/advisor [1.0.0-alpha.159](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.158...@lunora/advisor@1.0.0-alpha.159) (2026-09-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.148
* **@lunora/values:** upgraded to 1.0.0-alpha.52

## @lunora/advisor [1.0.0-alpha.158](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.157...@lunora/advisor@1.0.0-alpha.158) (2026-09-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.147

## @lunora/advisor [1.0.0-alpha.157](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.156...@lunora/advisor@1.0.0-alpha.157) (2026-09-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.146

## @lunora/advisor [1.0.0-alpha.156](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.155...@lunora/advisor@1.0.0-alpha.156) (2026-09-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.145

## @lunora/advisor [1.0.0-alpha.155](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.154...@lunora/advisor@1.0.0-alpha.155) (2026-09-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.144

## @lunora/advisor [1.0.0-alpha.154](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.153...@lunora/advisor@1.0.0-alpha.154) (2026-09-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.143

## @lunora/advisor [1.0.0-alpha.153](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.152...@lunora/advisor@1.0.0-alpha.153) (2026-09-25)

### ⚠ BREAKING CHANGES

* **vectors:** a schema declaring a vector index on a `.global()` table no
longer loads. It never synced; drop `.global()` or maintain the index with
`ctx.vectors.upsert`/`deleteByIds`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* feat(do): backfill pre-existing rows into vector indexes

Vector sync only ever saw writes made after an index existed. Rows already in
a table when `.vectorize()` was added were never indexed, and changing an
index's field or dimensions never re-embedded anything. There was no path to
fix either: nothing called `upsertMany` and no admin op existed.

`__lunora_admin__:backfillVectors` walks each vectorized table through the
same sync hook `ctx.db` uses, so soft-deleted rows are purged, not indexed.

- Paged and resumable: 100 rows a page, one page per call unless `maxPages`
  says otherwise, since every row is a remote embed plus an upsert. Progress
  lives in `__lunora_vector_backfill`; the cursor only advances after a page's
  hooks all succeeded, so a failed page is retried, not skipped.
- Config changes: each table records a profile of its indexes (names, field,
  dimensions, metric, metadata). A different profile re-walks the table,
  overwriting vectors in place. An embedder change the profile cannot see
  takes `restart: true`, which resets every table up front so a later call
  without the flag still finishes the walk.
- No lost updates: a page is read inside the single-writer gate and synced as
  a link on the after-commit chain (`ShardDO.runOrderedAfterWrites`). A write
  committed while a page embeds has its hook run after the page, so the
  index ends on the newer vector, or none for a delete.

Codegen emits the `runShardVectorBackfill` override only where it emits
`ctx.vectors`. Node rates `vectorStore` unsupported, so it gets no override and
the op answers NOT_IMPLEMENTED; the capability notes say so.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* docs(bindings): match the vector docs to ctx.vectors

The package docs promised three things the typed ctx does not have:

- `upsertMany` on `ctx.vectors` (TS2339 against a real app)
- a third `namespace` argument on `getByIds`/`deleteByIds` (TS2554); that
  argument exists on the adapter `@lunora/ai/rag` uses, not on `ctx.vectors`
- `query` falling back to the index's embedder; it throws without `embed`,
  and both examples omitted it

The docs now describe the API as it is. Each corrected call was type-checked
against the blog example. The vector search concept page covers the three
behaviours this branch changes: soft-deleted rows have no vector, `.global()`
tables are rejected, and `backfillVectors` indexes pre-existing rows.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* refactor(search-core): share backfill pass planning and paging

The vector backfill needs the same three pieces the search backfill already
has, so they move to neutral names instead of being copied:

- `planSearchBackfillPass` / `SearchBackfillState` / `SearchBackfillPass`
  become `planBackfillPass` / `BackfillState` / `BackfillPass`; sql-store and
  shard-engine call the renamed ones.
- shard-engine's progress reader takes the state table as a parameter
  (`readBackfillState`); `readSearchBackfillState` is a thin wrapper.
- the keyset page read (`readKeysetPage`) is lifted out of the search page.
* **vectors:** `@lunora/search-core` renames `planSearchBackfillPass`,
`SearchBackfillState` and `SearchBackfillPass` to `planBackfillPass`,
`BackfillState` and `BackfillPass`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* refactor(server): share the global vector index rejection message

`defineSchema` and codegen's schema discovery each spelled out the same
refusal for a vector index on a `.global()` table. They share no runtime edge,
so the wording moves to `shared/global-vector-index.ts` and both import it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(codegen): check ctx.vectors.upsertNow for user-supplied namespaces

The namespace-from-user-input lint watched `query`, `upsert` and `upsertMany`.
`upsertMany` is not a `ctx.vectors` method: the facade `createContextVectors`
builds has no such member, so it was never reachable and matched nothing.
`upsertNow` is a method and takes the same `{ namespace }` input, but it wasn't
checked. Swap it in, and correct the lint text that listed `upsertMany`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(do): harden the vector backfill against actions, bad rows and slow pages

Action writes could be overwritten by a page. `deferAfterCommit` joined the
after-commit chain only when a transaction was open and otherwise ran the
hook inline. An action's patch or delete therefore landed before a page the
chain was still holding, and the page's stale snapshot then overwrote it: a
hard-deleted row got its vector back. With no transaction open, the work is
now its own link on the chain, and the call waits for it (bounded by
`AFTER_COMMIT_WAIT_MS`, like a mutation), so the action still sees its hook's
result and error. The cost: an action now also waits for work committed before
it. Nothing on the chain writes through a hook-carrying `ctx.db` outside a
transaction; if something did, the bounded wait would turn that into a stall,
not a deadlock.

One bad row wedged the backfill for good. A non-string source, text the
model refuses or metadata Vectorize rejects failed the page on every retry,
and so blocked every later table. These failures are now kept separate:
- Row failures are counted, the first 20 ids are reported, and the row is
  skipped.
- A page that fails as a whole keeps its cursor. That is two or more attempts
  all failing, or a failed delete. The call returns the progress made so far
  with `error` set; the admin op answers 503 with that body and records it in
  the audit log.

A page held the write-hook chain for a remote call per row. Pages now hold 50
rows. They are embedded 8 at a time and written with one `upsertMany` and one
`deleteByIds` per index. A refused batch is retried one row at a time to find
the bad row. At ~300 ms per embed, a page takes about 2 s, well under the 15 s
stall bound. `maxPages` is capped at 20.

Also:
- a table ending on a page boundary no longer spends a call on an empty
  page: the page read peeks one row past the page.
- the generated override builds its adapters through one `vectorSync(env)`
  method shared with `buildCtx`, and throws `LunoraError("NOT_IMPLEMENTED")`.
- `runOrderedAfterWrites` returns the work's result.
- the search and vector admin ops share `maxPages` parsing. Search still
  defaults to running to completion; vectors default to one page.
- `VECTOR_BACKFILL_PAGE_ROWS` and `OrderedAfterWrites` are no longer exported.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* docs(platform-node): sync the vectorStore note with NODE_CAPABILITIES

The capabilities matrix gained a note about the backfillVectors admin op answering
NOT_IMPLEMENTED on Node; the docs table must restate it verbatim. Also formats a
soft-delete companion test with Prettier.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

### Bug Fixes

* **vectors:** sync gaps — global tables, pre-existing rows, soft deletes ([#818](https://github.com/anolilab/lunora/issues/818)) ([89d2c3f](https://github.com/anolilab/lunora/commit/89d2c3feace888c2bf5238687cd077d6f5cfa395))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.142

## @lunora/advisor [1.0.0-alpha.152](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.151...@lunora/advisor@1.0.0-alpha.152) (2026-09-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.141

## @lunora/advisor [1.0.0-alpha.151](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.150...@lunora/advisor@1.0.0-alpha.151) (2026-09-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.140

## @lunora/advisor [1.0.0-alpha.150](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.149...@lunora/advisor@1.0.0-alpha.150) (2026-09-24)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.41
* **@lunora/server:** upgraded to 1.0.0-alpha.139
* **@lunora/values:** upgraded to 1.0.0-alpha.51

## @lunora/advisor [1.0.0-alpha.149](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.148...@lunora/advisor@1.0.0-alpha.149) (2026-09-24)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.138

## @lunora/advisor [1.0.0-alpha.148](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.147...@lunora/advisor@1.0.0-alpha.148) (2026-09-24)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.40
* **@lunora/server:** upgraded to 1.0.0-alpha.137
* **@lunora/values:** upgraded to 1.0.0-alpha.50

## @lunora/advisor [1.0.0-alpha.147](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.146...@lunora/advisor@1.0.0-alpha.147) (2026-09-23)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.136

## @lunora/advisor [1.0.0-alpha.146](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.145...@lunora/advisor@1.0.0-alpha.146) (2026-09-23)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.135

## @lunora/advisor [1.0.0-alpha.145](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.144...@lunora/advisor@1.0.0-alpha.145) (2026-09-23)

### Bug Fixes

* **runtime:** restore the documented admin exemption on the WS upgrade, and 404 an unknown storage bucket ([#779](https://github.com/anolilab/lunora/issues/779)) ([b354595](https://github.com/anolilab/lunora/commit/b35459560b5606db18571fc9e9c822cbbdfe1eb8))

## @lunora/advisor [1.0.0-alpha.144](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.143...@lunora/advisor@1.0.0-alpha.144) (2026-09-22)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.134

## @lunora/advisor [1.0.0-alpha.143](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.142...@lunora/advisor@1.0.0-alpha.143) (2026-09-22)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.133

## @lunora/advisor [1.0.0-alpha.142](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.141...@lunora/advisor@1.0.0-alpha.142) (2026-09-21)

### Bug Fixes

* **react-native:** omit the ambient cookie, and four local-first tier fixes ([#765](https://github.com/anolilab/lunora/issues/765)) ([dbf584c](https://github.com/anolilab/lunora/commit/dbf584cac3692d8649b5bda3689f46b0f0c36cf5))

## @lunora/advisor [1.0.0-alpha.141](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.140...@lunora/advisor@1.0.0-alpha.141) (2026-09-21)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.132

## @lunora/advisor [1.0.0-alpha.140](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.139...@lunora/advisor@1.0.0-alpha.140) (2026-09-19)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.131

## @lunora/advisor [1.0.0-alpha.139](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.138...@lunora/advisor@1.0.0-alpha.139) (2026-09-19)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.130

## @lunora/advisor [1.0.0-alpha.138](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.137...@lunora/advisor@1.0.0-alpha.138) (2026-09-13)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.39
* **@lunora/server:** upgraded to 1.0.0-alpha.129
* **@lunora/values:** upgraded to 1.0.0-alpha.49

## @lunora/advisor [1.0.0-alpha.137](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.136...@lunora/advisor@1.0.0-alpha.137) (2026-09-13)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.38
* **@lunora/server:** upgraded to 1.0.0-alpha.128
* **@lunora/values:** upgraded to 1.0.0-alpha.48

## @lunora/advisor [1.0.0-alpha.136](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.135...@lunora/advisor@1.0.0-alpha.136) (2026-09-12)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.37
* **@lunora/server:** upgraded to 1.0.0-alpha.127
* **@lunora/values:** upgraded to 1.0.0-alpha.47

## @lunora/advisor [1.0.0-alpha.135](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.134...@lunora/advisor@1.0.0-alpha.135) (2026-09-12)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.126

## @lunora/advisor [1.0.0-alpha.134](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.133...@lunora/advisor@1.0.0-alpha.134) (2026-09-12)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.125

## @lunora/advisor [1.0.0-alpha.133](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.132...@lunora/advisor@1.0.0-alpha.133) (2026-09-12)

### Bug Fixes

* **codegen,advisor:** drop the OCC-retry claim from advisories ([#710](https://github.com/anolilab/lunora/issues/710)) ([e5b7734](https://github.com/anolilab/lunora/commit/e5b77343804dc5e0683233bb9547ad5ba4ed3624))

## @lunora/advisor [1.0.0-alpha.132](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.131...@lunora/advisor@1.0.0-alpha.132) (2026-09-12)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.124

## @lunora/advisor [1.0.0-alpha.131](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.130...@lunora/advisor@1.0.0-alpha.131) (2026-09-12)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.123

## @lunora/advisor [1.0.0-alpha.130](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.129...@lunora/advisor@1.0.0-alpha.130) (2026-09-12)

### Bug Fixes

* **codegen:** clear auth advisory on signed webhooks ([#697](https://github.com/anolilab/lunora/issues/697)) ([ab14072](https://github.com/anolilab/lunora/commit/ab140721c483a0560f53de7d7d98eebaeb447f84))

## @lunora/advisor [1.0.0-alpha.129](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.128...@lunora/advisor@1.0.0-alpha.129) (2026-09-12)

### Documentation

* align package docs with the shipped api ([#706](https://github.com/anolilab/lunora/issues/706)) ([40c24b7](https://github.com/anolilab/lunora/commit/40c24b7218d1326ced4d73c8961c6e339d89f562))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.122
* **@lunora/values:** upgraded to 1.0.0-alpha.46

## @lunora/advisor [1.0.0-alpha.128](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.127...@lunora/advisor@1.0.0-alpha.128) (2026-09-12)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.36
* **@lunora/server:** upgraded to 1.0.0-alpha.121
* **@lunora/values:** upgraded to 1.0.0-alpha.45

## @lunora/advisor [1.0.0-alpha.127](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.126...@lunora/advisor@1.0.0-alpha.127) (2026-09-12)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.120

## @lunora/advisor [1.0.0-alpha.126](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.125...@lunora/advisor@1.0.0-alpha.126) (2026-09-11)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.119

## @lunora/advisor [1.0.0-alpha.125](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.124...@lunora/advisor@1.0.0-alpha.125) (2026-09-11)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.118
* **@lunora/values:** upgraded to 1.0.0-alpha.44

## @lunora/advisor [1.0.0-alpha.124](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.123...@lunora/advisor@1.0.0-alpha.124) (2026-09-10)

### Features

* **advisor:** flag a signup mutation with no disposable-email gate ([#685](https://github.com/anolilab/lunora/issues/685)) ([acbff85](https://github.com/anolilab/lunora/commit/acbff85138d3fde8bc22c9bce9ff052ab7017896))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.117

## @lunora/advisor [1.0.0-alpha.123](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.122...@lunora/advisor@1.0.0-alpha.123) (2026-09-10)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.116

## @lunora/advisor [1.0.0-alpha.122](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.121...@lunora/advisor@1.0.0-alpha.122) (2026-09-08)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.115

## @lunora/advisor [1.0.0-alpha.121](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.120...@lunora/advisor@1.0.0-alpha.121) (2026-09-08)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.114

## @lunora/advisor [1.0.0-alpha.120](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.119...@lunora/advisor@1.0.0-alpha.120) (2026-09-08)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.113

## @lunora/advisor [1.0.0-alpha.119](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.118...@lunora/advisor@1.0.0-alpha.119) (2026-09-08)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.112

## @lunora/advisor [1.0.0-alpha.118](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.117...@lunora/advisor@1.0.0-alpha.118) (2026-09-08)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.111

## @lunora/advisor [1.0.0-alpha.117](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.116...@lunora/advisor@1.0.0-alpha.117) (2026-09-08)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.110

## @lunora/advisor [1.0.0-alpha.116](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.115...@lunora/advisor@1.0.0-alpha.116) (2026-09-07)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.109

## @lunora/advisor [1.0.0-alpha.115](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.114...@lunora/advisor@1.0.0-alpha.115) (2026-09-07)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.35
* **@lunora/server:** upgraded to 1.0.0-alpha.108
* **@lunora/values:** upgraded to 1.0.0-alpha.43

## @lunora/advisor [1.0.0-alpha.114](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.113...@lunora/advisor@1.0.0-alpha.114) (2026-09-06)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.107

## @lunora/advisor [1.0.0-alpha.113](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.112...@lunora/advisor@1.0.0-alpha.113) (2026-09-06)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.106

## @lunora/advisor [1.0.0-alpha.112](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.111...@lunora/advisor@1.0.0-alpha.112) (2026-09-06)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.33
* **@lunora/server:** upgraded to 1.0.0-alpha.105
* **@lunora/values:** upgraded to 1.0.0-alpha.41

## @lunora/advisor [1.0.0-alpha.111](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.110...@lunora/advisor@1.0.0-alpha.111) (2026-09-05)

### ⚠ BREAKING CHANGES

* **storage,server,cli:** an oversized streamed body now rejects the `upload()` call with
`PAYLOAD_TOO_LARGE` rather than resolving and erroring later when the bucket drains the stream.

`list()` never sent `include`, and under `r2_list_honor_include` (every compat date since
2022-08-04) R2 omits `httpMetadata`/`customMetadata` from list entries unless asked. The projection
copied both as if present, so a real bucket returned empty bags for every entry while `head()` on
the same key returned them in full. `R2BucketLike.list` had no `include` either, so nothing COULD
ask.

The JS `WhereInput` evaluator behind `rls()` diverged from the SQL compiler it mirrors, twice, both
fail-open on the write path. A non-array `notIn` passed every row where the compiler throws
`BAD_REQUEST` — a policy written to keep `admin` rows out admitted one on write. And a NULL cell
passed `ne`/`notIn`, where SQL's three-valued logic excludes it. Both are fixed at the shared
operator evaluator, so the read filter, the write USING/WITH-CHECK gates and the `expectPolicy`
harness all move together; `in` gets the same refusal, and `eq`/`ne` against a `null` operand keep
folding to `IS NULL`/`IS NOT NULL`. The SQL side is unchanged.

`migrate generate` emitted `NOT NULL` for a `.nullable()` column: the CLI derived nullability from
`v.optional` alone, though the runtime rule is `notNull` AND not optional, and `.nullable()` is what
clears `notNull`. A table created from the migration file rejected the null the column exists to
accept while the auto-provisioned one took it. It now reads `nullable` off the `FieldSnapshot` the
snapshot already carries.

The gate was the real defect for the first two: the unit suite's fake bucket accepts any stream and
returns whatever it stored, so only the workerd suite can see either. It now uploads a stream and
asserts list metadata.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(storage): bound the buffered upload path and validate the cap that bounds it

Capping a streamed upload buffers it, so `maxSize` is now the per-request memory
ceiling — and nothing checked that it was a usable number. `typeof NaN === "number"`
let a NaN cap into the branch, where `seen > NaN` is never true: the cap silently
off while the whole body was still collected into the isolate, an unbounded buffer
from something as ordinary as an unset byte-limit variable coerced with `Number(...)`.
A negative cap is the mirror image — `seen > -1` is true on the first chunk, so every
upload was refused. Both now fail up front as VALIDATION_ERROR.

The ceiling is shared, not per request: N in-flight uploads hold up to N x maxSize
against one ~128 MB isolate, so a 50 MB cap OOMs three uploads deep with every one
inside its documented limit. A streamed `maxSize` above 16 MiB is therefore refused
with a pointer to `createMultipartUpload`/`createUploadHandler`, which never hold the
whole object. "Omit maxSize" is dropped as the escape hatch for large objects — the
advisor lint fires on exactly that, so the two guidances contradicted each other; the
lint's remediation now names the multipart path instead, which it does not flag.

The counter accepts every BufferSource shape but re-enqueued the original chunk, and
undici's `Response` body takes only Uint8Array, so an ArrayBuffer/DataView/Float32Array
chunk failed with a bare `TypeError: Received non-Uint8Array chunk` — no code, nothing
naming storage. Chunks are normalised to a Uint8Array view (no copy). workerd accepts
the raw shapes, so this only ever broke under Node; the workerd suite now carries the
case either way.

Also documents that a `list()` page may hold fewer objects than `limit`, since R2
shrinks a page to fit the metadata `include` asks for — paginate on truncated/cursor.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(server): evaluate rls predicates under sql's three-valued logic

The JS `WhereInput` evaluator folded SQL's UNKNOWN into `false` at each operator. That is the
right answer at the top of a `WHERE` and the wrong one under a `NOT`: `NOT UNKNOWN` is UNKNOWN and
still excludes the row, while `!false` is `true` and admits it. `{ NOT: { role: { ne: "admin" } } }`
against a NULL cell therefore admitted a row SQL excludes — fail-open on the write gate.

The evaluator now carries the three values (FALSE < UNKNOWN < TRUE, so AND is the minimum, OR the
maximum, NOT the reflection) and collapses them exactly once, in `matchesWhere`, where only TRUE
keeps the row. No operator has to reason about whether UNKNOWN happens to be safe at its position.

Closed by the same change:

- `in` kept the mirror of the `notIn` bug. `[null, "admin"].includes(null)` is true in JS, so a
  NULL cell passed a membership check SQL excludes unconditionally. A write policy
  `{ tenantId: { in: allowedTenants } }` whose list carried a null admitted a `tenantId: null` row
  that every read of the same policy then hid.
- `contains` and the ordered comparators admitted a NULL cell under a `NOT`, for the reason `ne`
  did. A NULL *operand* on an ordered comparator stays FALSE, which is what the compiler emits.
- an `undefined` operand — `{ ownerId: undefined }`, `{ ownerId: { eq: undefined } }`, or an
  undefined member of an `in` list — now raises BAD_REQUEST. It is a dropped variable: the SQL
  compiler binds the placeholder so the driver rejects the statement, while this evaluator
  compared with `!==` and quietly matched every row that lacked the column.
- the equality shorthand reads an absent column as SQL NULL, so `{ role: null }` means
  `role IS NULL` the way it does in SQL.

The `matchesOperators` docblock claimed full NULL parity. It now names the three divergences that
remain — case-sensitive `contains`, and two degenerate shapes that stay deliberately fail-closed.

BREAKING: the evaluator also backs the legacy `query()` row filter and `expectPolicy`, so reads
converge on the same answers. A NULL cell that a `ne`/`in`/`notIn`/`contains` read policy used to
return from `query()` is now filtered out, matching what the SQL readers always did. A malformed
operand that used to be ignored there now throws BAD_REQUEST from inside the filter, so an app
with a scalar `notIn` or a dropped variable in a read policy goes from a silent wrong answer to a
visible 400 on every legacy `query()`.

Every row of the truth table pinned in `rls-null-semantics.test.ts` was produced by compiling the
predicate with `compileWhereSql`, rendering it and running it on `node:sqlite` — none of it from
memory. Eight of the sixteen cases fail against the pre-change evaluator, all in the fail-open
direction.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* refactor(server): move the rls where evaluator into its own module

`rls/middleware.ts` was 2,035 lines and 400 of them were a self-contained pure evaluator that has
to be read against `@lunora/shard-engine`'s `where-sql.ts` to be reviewed at all — the two are
parallel implementations of one predicate language, and their agreement is a security property, not
a nicety.

Moved verbatim to `rls/where-match.ts`, which states that contract in its header: what the twin is
for, why it exists twice, and where the pinned truth table lives. `containsRelationPredicate` and
`matchesWhere` are the only two names the middleware used; `matchesWhere` stays re-exported from
`./middleware` so the in-process harness and the sibling middlewares keep one import site.

No behaviour change — the only edit to a moved line is a JSDoc `{@link}` that no longer resolves
across the file boundary.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* test(server): pin that a malformed NOT operand cannot admit a write

Review raised `{ NOT: "a" }` as a fail-open: the operand is cast to a
`WhereInput` and recursed, and `Object.keys("a")` is ["0"], so it tests a column
no document has.

It was fail-open under the boolean evaluator — an absent column read FALSE and
`NOT` flipped it to a write-admitting TRUE. The three-valued rewrite closed it:
an absent column is UNKNOWN, `kleeneNot(UNKNOWN)` is UNKNOWN, and only TRUE
admits. Verified by probe across string, array and number operands.

No behaviour change — these are guard rails, and the comment says so rather than
implying they repair something.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* test(server): type the malformed-NOT operands the evaluator is asked to refuse

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

### Bug Fixes

* **storage,server,cli:** make streaming uploads work, and stop RLS writes failing open ([#616](https://github.com/anolilab/lunora/issues/616)) ([c76d854](https://github.com/anolilab/lunora/commit/c76d854db12705c12b4d4c11b2e8f805287cdb16))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.104

## @lunora/advisor [1.0.0-alpha.110](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.109...@lunora/advisor@1.0.0-alpha.110) (2026-09-05)

### Bug Fixes

* **scheduler,workflow:** give a scheduled workflow an idempotency key ([#605](https://github.com/anolilab/lunora/issues/605)) ([0f3afb4](https://github.com/anolilab/lunora/commit/0f3afb44a005861c5b06b4be0cca4576ec0ce7e8))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.32
* **@lunora/server:** upgraded to 1.0.0-alpha.103
* **@lunora/values:** upgraded to 1.0.0-alpha.40

## @lunora/advisor [1.0.0-alpha.109](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.108...@lunora/advisor@1.0.0-alpha.109) (2026-09-04)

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

## @lunora/advisor [1.0.0-alpha.108](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.107...@lunora/advisor@1.0.0-alpha.108) (2026-09-03)

### ⚠ BREAKING CHANGES

* `SubscriptionStore` requires `deleteOwned(id, userId)`. Both
shipped stores implement it; an external store must make the predicate and the
removal atomic rather than reintroduce the read-then-write race. Seeding a
`.unique()` self-referencing column into a non-empty table is now refused.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

### Bug Fixes

* close twelve review findings, three fail-open ([#587](https://github.com/anolilab/lunora/issues/587)) ([74c2ac0](https://github.com/anolilab/lunora/commit/74c2ac0028a77c357870ca120e0b76d65627581e))

## @lunora/advisor [1.0.0-alpha.107](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.106...@lunora/advisor@1.0.0-alpha.107) (2026-09-03)

### Bug Fixes

* audit rounds 14-16 ([#586](https://github.com/anolilab/lunora/issues/586)) ([6a09b74](https://github.com/anolilab/lunora/commit/6a09b746cfc9fb36f451c208b7a1c3eac16e56f4))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.101

## @lunora/advisor [1.0.0-alpha.106](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.105...@lunora/advisor@1.0.0-alpha.106) (2026-09-03)

### ⚠ BREAKING CHANGES

* 34 public API changes across mail, storage, payment, replica,
studio, workflow, agent, codegen, cli and the shard runtime. The full list is in

### Bug Fixes

* audit rounds 7-11 ([#579](https://github.com/anolilab/lunora/issues/579)) ([224a42a](https://github.com/anolilab/lunora/commit/224a42a741f524e0110da55917c79fd08c90a885))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.30
* **@lunora/server:** upgraded to 1.0.0-alpha.100
* **@lunora/values:** upgraded to 1.0.0-alpha.38

## @lunora/advisor [1.0.0-alpha.105](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.104...@lunora/advisor@1.0.0-alpha.105) (2026-09-02)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.29
* **@lunora/server:** upgraded to 1.0.0-alpha.99
* **@lunora/values:** upgraded to 1.0.0-alpha.37

## @lunora/advisor [1.0.0-alpha.104](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.103...@lunora/advisor@1.0.0-alpha.104) (2026-09-01)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.28
* **@lunora/server:** upgraded to 1.0.0-alpha.98
* **@lunora/values:** upgraded to 1.0.0-alpha.36

## @lunora/advisor [1.0.0-alpha.103](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.102...@lunora/advisor@1.0.0-alpha.103) (2026-09-01)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.97

## @lunora/advisor [1.0.0-alpha.102](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.101...@lunora/advisor@1.0.0-alpha.102) (2026-09-01)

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

## @lunora/advisor [1.0.0-alpha.101](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.100...@lunora/advisor@1.0.0-alpha.101) (2026-08-31)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.95

## @lunora/advisor [1.0.0-alpha.100](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.99...@lunora/advisor@1.0.0-alpha.100) (2026-08-30)

### ⚠ BREAKING CHANGES

* **values,server:** `.output()` rejects keys the validator does not declare — add
them, or call `.strip()` to keep dropping them. `.output()` followed by
`.stream()` no longer type-checks.


Claude-Session: https://claude.ai/code/session_019dhrsvdiJJuDAMjmiKVrae

Co-authored-by: Claude Opus 5 <noreply@anthropic.com>

### Bug Fixes

* **values,server:** reject undeclared keys on the way out, and refuse output on a stream ([#531](https://github.com/anolilab/lunora/issues/531)) ([6532aab](https://github.com/anolilab/lunora/commit/6532aab31e678ab4117c676bc546a8edcd6813d0))

### Documentation

* **sharding:** .global() adoption path; drop a runtime lint that never fired ([#528](https://github.com/anolilab/lunora/issues/528)) ([e390e3f](https://github.com/anolilab/lunora/commit/e390e3f94a7aa7efc031e95411ade96a059a4528))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.94
* **@lunora/values:** upgraded to 1.0.0-alpha.34

## @lunora/advisor [1.0.0-alpha.99](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.98...@lunora/advisor@1.0.0-alpha.99) (2026-08-29)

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

## @lunora/advisor [1.0.0-alpha.98](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.97...@lunora/advisor@1.0.0-alpha.98) (2026-08-28)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.25
* **@lunora/server:** upgraded to 1.0.0-alpha.92
* **@lunora/values:** upgraded to 1.0.0-alpha.32

## @lunora/advisor [1.0.0-alpha.97](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.96...@lunora/advisor@1.0.0-alpha.97) (2026-08-28)

### Bug Fixes

* **codegen:** close eight silent-drop gaps in procedure discovery ([#513](https://github.com/anolilab/lunora/issues/513)) ([e393e49](https://github.com/anolilab/lunora/commit/e393e494c0145ad78e0f2b1e27798ed96e7039a3))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.91

## @lunora/advisor [1.0.0-alpha.96](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.95...@lunora/advisor@1.0.0-alpha.96) (2026-08-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.90

## @lunora/advisor [1.0.0-alpha.95](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.94...@lunora/advisor@1.0.0-alpha.95) (2026-08-27)

### Documentation

* repair 404 package links, and document .source() in the hyperdrive readme ([#501](https://github.com/anolilab/lunora/issues/501)) ([d519ac2](https://github.com/anolilab/lunora/commit/d519ac23f2bd8ddf5a10af5db11f141e8728babf))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.89

## @lunora/advisor [1.0.0-alpha.94](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.93...@lunora/advisor@1.0.0-alpha.94) (2026-08-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.88

## @lunora/advisor [1.0.0-alpha.93](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.92...@lunora/advisor@1.0.0-alpha.93) (2026-08-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.87
* **@lunora/values:** upgraded to 1.0.0-alpha.31

## @lunora/advisor [1.0.0-alpha.92](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.91...@lunora/advisor@1.0.0-alpha.92) (2026-08-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.86
* **@lunora/values:** upgraded to 1.0.0-alpha.30

## @lunora/advisor [1.0.0-alpha.91](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.90...@lunora/advisor@1.0.0-alpha.91) (2026-08-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.85

## @lunora/advisor [1.0.0-alpha.90](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.89...@lunora/advisor@1.0.0-alpha.90) (2026-08-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.24
* **@lunora/server:** upgraded to 1.0.0-alpha.84
* **@lunora/values:** upgraded to 1.0.0-alpha.29

## @lunora/advisor [1.0.0-alpha.89](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.88...@lunora/advisor@1.0.0-alpha.89) (2026-08-26)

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


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.23
* **@lunora/server:** upgraded to 1.0.0-alpha.83
* **@lunora/values:** upgraded to 1.0.0-alpha.28

## @lunora/advisor [1.0.0-alpha.88](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.87...@lunora/advisor@1.0.0-alpha.88) (2026-08-25)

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

## @lunora/advisor [1.0.0-alpha.87](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.86...@lunora/advisor@1.0.0-alpha.87) (2026-08-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.81

## @lunora/advisor [1.0.0-alpha.86](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.85...@lunora/advisor@1.0.0-alpha.86) (2026-08-24)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.80

## @lunora/advisor [1.0.0-alpha.85](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.84...@lunora/advisor@1.0.0-alpha.85) (2026-08-23)

### Features

* **server:** close all four Convex primitive gaps — _commitSeq, untracked runQuery, .memory() + onShardInit, onQueryChange reactors ([#469](https://github.com/anolilab/lunora/issues/469)) ([75b0187](https://github.com/anolilab/lunora/commit/75b01872c06ae32f0174d2cc8385e78e373d9693))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.79

## @lunora/advisor [1.0.0-alpha.84](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.83...%40lunora%2Fadvisor%401.0.0-alpha.84) (2026-08-18)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.78

## @lunora/advisor [1.0.0-alpha.83](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.82...%40lunora%2Fadvisor%401.0.0-alpha.83) (2026-08-18)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.77

## @lunora/advisor [1.0.0-alpha.82](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.81...%40lunora%2Fadvisor%401.0.0-alpha.82) (2026-08-18)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.76

## @lunora/advisor [1.0.0-alpha.81](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.80...%40lunora%2Fadvisor%401.0.0-alpha.81) (2026-08-15)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.75

## @lunora/advisor [1.0.0-alpha.80](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.79...%40lunora%2Fadvisor%401.0.0-alpha.80) (2026-08-14)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.22
* **@lunora/server:** upgraded to 1.0.0-alpha.74
* **@lunora/values:** upgraded to 1.0.0-alpha.27

## @lunora/advisor [1.0.0-alpha.79](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.78...%40lunora%2Fadvisor%401.0.0-alpha.79) (2026-08-12)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.73

## @lunora/advisor [1.0.0-alpha.78](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.77...%40lunora%2Fadvisor%401.0.0-alpha.78) (2026-08-11)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.72

## @lunora/advisor [1.0.0-alpha.77](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.76...%40lunora%2Fadvisor%401.0.0-alpha.77) (2026-08-11)

## @lunora/advisor [1.0.0-alpha.76](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.75...%40lunora%2Fadvisor%401.0.0-alpha.76) (2026-08-11)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.21
* **@lunora/server:** upgraded to 1.0.0-alpha.71
* **@lunora/values:** upgraded to 1.0.0-alpha.26

## @lunora/advisor [1.0.0-alpha.75](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.74...%40lunora%2Fadvisor%401.0.0-alpha.75) (2026-08-10)

## @lunora/advisor [1.0.0-alpha.74](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.73...%40lunora%2Fadvisor%401.0.0-alpha.74) (2026-08-10)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.70

## @lunora/advisor [1.0.0-alpha.73](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.72...%40lunora%2Fadvisor%401.0.0-alpha.73) (2026-08-09)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.18
* **@lunora/server:** upgraded to 1.0.0-alpha.68
* **@lunora/values:** upgraded to 1.0.0-alpha.23

## @lunora/advisor [1.0.0-alpha.72](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.71...%40lunora%2Fadvisor%401.0.0-alpha.72) (2026-08-09)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.17
* **@lunora/server:** upgraded to 1.0.0-alpha.67
* **@lunora/values:** upgraded to 1.0.0-alpha.22

## @lunora/advisor [1.0.0-alpha.71](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.70...%40lunora%2Fadvisor%401.0.0-alpha.71) (2026-08-07)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.66

## @lunora/advisor [1.0.0-alpha.70](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.69...%40lunora%2Fadvisor%401.0.0-alpha.70) (2026-08-07)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.65

## @lunora/advisor [1.0.0-alpha.69](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.68...%40lunora%2Fadvisor%401.0.0-alpha.69) (2026-08-07)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.16
* **@lunora/server:** upgraded to 1.0.0-alpha.64
* **@lunora/values:** upgraded to 1.0.0-alpha.21

## @lunora/advisor [1.0.0-alpha.68](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.67...%40lunora%2Fadvisor%401.0.0-alpha.68) (2026-08-07)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.15
* **@lunora/server:** upgraded to 1.0.0-alpha.63
* **@lunora/values:** upgraded to 1.0.0-alpha.20

## @lunora/advisor [1.0.0-alpha.67](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.66...%40lunora%2Fadvisor%401.0.0-alpha.67) (2026-08-04)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.14
* **@lunora/server:** upgraded to 1.0.0-alpha.62
* **@lunora/values:** upgraded to 1.0.0-alpha.19

## @lunora/advisor [1.0.0-alpha.66](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.65...%40lunora%2Fadvisor%401.0.0-alpha.66) (2026-08-04)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.61
* **@lunora/values:** upgraded to 1.0.0-alpha.18

## @lunora/advisor [1.0.0-alpha.65](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.64...%40lunora%2Fadvisor%401.0.0-alpha.65) (2026-08-04)

## @lunora/advisor [1.0.0-alpha.64](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.63...%40lunora%2Fadvisor%401.0.0-alpha.64) (2026-08-04)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.13
* **@lunora/server:** upgraded to 1.0.0-alpha.60
* **@lunora/values:** upgraded to 1.0.0-alpha.17

## @lunora/advisor [1.0.0-alpha.63](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.62...%40lunora%2Fadvisor%401.0.0-alpha.63) (2026-08-03)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.59
* **@lunora/values:** upgraded to 1.0.0-alpha.16

## @lunora/advisor [1.0.0-alpha.62](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.61...%40lunora%2Fadvisor%401.0.0-alpha.62) (2026-08-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.58

## @lunora/advisor [1.0.0-alpha.61](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.60...%40lunora%2Fadvisor%401.0.0-alpha.61) (2026-08-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.57

## @lunora/advisor [1.0.0-alpha.60](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.59...%40lunora%2Fadvisor%401.0.0-alpha.60) (2026-07-31)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.56

## @lunora/advisor [1.0.0-alpha.59](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.58...%40lunora%2Fadvisor%401.0.0-alpha.59) (2026-07-31)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.10
* **@lunora/server:** upgraded to 1.0.0-alpha.55
* **@lunora/values:** upgraded to 1.0.0-alpha.13

## @lunora/advisor [1.0.0-alpha.58](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.57...%40lunora%2Fadvisor%401.0.0-alpha.58) (2026-07-31)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.54

## @lunora/advisor [1.0.0-alpha.57](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.56...%40lunora%2Fadvisor%401.0.0-alpha.57) (2026-07-30)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.53

## @lunora/advisor [1.0.0-alpha.56](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.55...%40lunora%2Fadvisor%401.0.0-alpha.56) (2026-07-30)

## @lunora/advisor [1.0.0-alpha.55](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.54...%40lunora%2Fadvisor%401.0.0-alpha.55) (2026-07-30)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.52

## @lunora/advisor [1.0.0-alpha.54](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.53...%40lunora%2Fadvisor%401.0.0-alpha.54) (2026-07-28)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.9
* **@lunora/server:** upgraded to 1.0.0-alpha.51
* **@lunora/values:** upgraded to 1.0.0-alpha.12

## @lunora/advisor [1.0.0-alpha.53](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.52...%40lunora%2Fadvisor%401.0.0-alpha.53) (2026-07-28)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.50

## @lunora/advisor [1.0.0-alpha.52](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.51...%40lunora%2Fadvisor%401.0.0-alpha.52) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.49

## @lunora/advisor [1.0.0-alpha.51](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.50...%40lunora%2Fadvisor%401.0.0-alpha.51) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.48

## @lunora/advisor [1.0.0-alpha.50](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.49...%40lunora%2Fadvisor%401.0.0-alpha.50) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.47

## @lunora/advisor [1.0.0-alpha.49](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.48...%40lunora%2Fadvisor%401.0.0-alpha.49) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.46

## @lunora/advisor [1.0.0-alpha.48](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.47...%40lunora%2Fadvisor%401.0.0-alpha.48) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.45

## @lunora/advisor [1.0.0-alpha.47](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.46...%40lunora%2Fadvisor%401.0.0-alpha.47) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.44

## @lunora/advisor [1.0.0-alpha.46](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.45...%40lunora%2Fadvisor%401.0.0-alpha.46) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.43

## @lunora/advisor [1.0.0-alpha.45](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.44...%40lunora%2Fadvisor%401.0.0-alpha.45) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.42

## @lunora/advisor [1.0.0-alpha.44](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.43...%40lunora%2Fadvisor%401.0.0-alpha.44) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.41

## @lunora/advisor [1.0.0-alpha.43](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.42...%40lunora%2Fadvisor%401.0.0-alpha.43) (2026-07-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.40

## @lunora/advisor [1.0.0-alpha.42](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.41...%40lunora%2Fadvisor%401.0.0-alpha.42) (2026-07-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.39

## @lunora/advisor [1.0.0-alpha.41](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.40...%40lunora%2Fadvisor%401.0.0-alpha.41) (2026-07-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.38

## @lunora/advisor [1.0.0-alpha.40](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.39...%40lunora%2Fadvisor%401.0.0-alpha.40) (2026-07-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.37

## @lunora/advisor [1.0.0-alpha.39](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.38...%40lunora%2Fadvisor%401.0.0-alpha.39) (2026-07-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.36

## @lunora/advisor [1.0.0-alpha.38](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.37...%40lunora%2Fadvisor%401.0.0-alpha.38) (2026-07-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.35

## @lunora/advisor [1.0.0-alpha.37](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.36...%40lunora%2Fadvisor%401.0.0-alpha.37) (2026-07-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.34

## @lunora/advisor [1.0.0-alpha.36](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.35...%40lunora%2Fadvisor%401.0.0-alpha.36) (2026-07-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.33

## @lunora/advisor [1.0.0-alpha.35](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.34...%40lunora%2Fadvisor%401.0.0-alpha.35) (2026-07-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.32

## @lunora/advisor [1.0.0-alpha.34](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.33...%40lunora%2Fadvisor%401.0.0-alpha.34) (2026-07-25)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.8
* **@lunora/server:** upgraded to 1.0.0-alpha.31
* **@lunora/values:** upgraded to 1.0.0-alpha.11

## @lunora/advisor [1.0.0-alpha.33](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.32...%40lunora%2Fadvisor%401.0.0-alpha.33) (2026-07-23)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.30
* **@lunora/values:** upgraded to 1.0.0-alpha.10

## @lunora/advisor [1.0.0-alpha.32](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.31...%40lunora%2Fadvisor%401.0.0-alpha.32) (2026-07-21)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.29

## @lunora/advisor [1.0.0-alpha.31](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.30...%40lunora%2Fadvisor%401.0.0-alpha.31) (2026-07-20)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.6
* **@lunora/server:** upgraded to 1.0.0-alpha.28
* **@lunora/values:** upgraded to 1.0.0-alpha.9

## @lunora/advisor [1.0.0-alpha.30](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.29...%40lunora%2Fadvisor%401.0.0-alpha.30) (2026-07-19)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.27

## @lunora/advisor [1.0.0-alpha.29](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.28...%40lunora%2Fadvisor%401.0.0-alpha.29) (2026-07-18)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.26

## @lunora/advisor [1.0.0-alpha.28](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.27...%40lunora%2Fadvisor%401.0.0-alpha.28) (2026-07-17)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.5
* **@lunora/server:** upgraded to 1.0.0-alpha.25
* **@lunora/values:** upgraded to 1.0.0-alpha.8

## @lunora/advisor [1.0.0-alpha.27](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.26...%40lunora%2Fadvisor%401.0.0-alpha.27) (2026-07-13)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.24

## @lunora/advisor [1.0.0-alpha.26](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.25...%40lunora%2Fadvisor%401.0.0-alpha.26) (2026-07-11)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.4
* **@lunora/server:** upgraded to 1.0.0-alpha.23
* **@lunora/values:** upgraded to 1.0.0-alpha.7

## @lunora/advisor [1.0.0-alpha.25](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.24...%40lunora%2Fadvisor%401.0.0-alpha.25) (2026-07-10)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.22

## @lunora/advisor [1.0.0-alpha.24](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.23...%40lunora%2Fadvisor%401.0.0-alpha.24) (2026-07-08)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.3
* **@lunora/server:** upgraded to 1.0.0-alpha.21
* **@lunora/values:** upgraded to 1.0.0-alpha.6

## @lunora/advisor [1.0.0-alpha.23](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.22...%40lunora%2Fadvisor%401.0.0-alpha.23) (2026-07-08)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.20

## @lunora/advisor [1.0.0-alpha.22](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.21...%40lunora%2Fadvisor%401.0.0-alpha.22) (2026-07-07)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.18

## @lunora/advisor [1.0.0-alpha.21](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.20...%40lunora%2Fadvisor%401.0.0-alpha.21) (2026-07-06)

## @lunora/advisor [1.0.0-alpha.20](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.19...%40lunora%2Fadvisor%401.0.0-alpha.20) (2026-07-04)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.2
* **@lunora/server:** upgraded to 1.0.0-alpha.17
* **@lunora/values:** upgraded to 1.0.0-alpha.5

## @lunora/advisor [1.0.0-alpha.19](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.18...%40lunora%2Fadvisor%401.0.0-alpha.19) (2026-07-04)

## @lunora/advisor [1.0.0-alpha.18](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.17...%40lunora%2Fadvisor%401.0.0-alpha.18) (2026-07-04)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.16

## @lunora/advisor [1.0.0-alpha.17](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.16...%40lunora%2Fadvisor%401.0.0-alpha.17) (2026-07-03)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.15

## @lunora/advisor [1.0.0-alpha.16](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.15...%40lunora%2Fadvisor%401.0.0-alpha.16) (2026-07-03)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.1
* **@lunora/server:** upgraded to 1.0.0-alpha.14
* **@lunora/values:** upgraded to 1.0.0-alpha.4

## @lunora/advisor [1.0.0-alpha.15](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.14...%40lunora%2Fadvisor%401.0.0-alpha.15) (2026-07-03)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.13

## @lunora/advisor [1.0.0-alpha.14](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.13...%40lunora%2Fadvisor%401.0.0-alpha.14) (2026-07-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.12

## @lunora/advisor [1.0.0-alpha.13](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.12...%40lunora%2Fadvisor%401.0.0-alpha.13) (2026-07-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.11

## @lunora/advisor [1.0.0-alpha.12](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.11...%40lunora%2Fadvisor%401.0.0-alpha.12) (2026-07-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.10

## @lunora/advisor [1.0.0-alpha.11](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.10...%40lunora%2Fadvisor%401.0.0-alpha.11) (2026-07-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.9

## @lunora/advisor [1.0.0-alpha.10](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.9...%40lunora%2Fadvisor%401.0.0-alpha.10) (2026-07-01)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.8

## @lunora/advisor [1.0.0-alpha.9](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.8...%40lunora%2Fadvisor%401.0.0-alpha.9) (2026-06-30)

## @lunora/advisor [1.0.0-alpha.8](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.7...%40lunora%2Fadvisor%401.0.0-alpha.8) (2026-06-30)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.7

## @lunora/advisor [1.0.0-alpha.7](https://github.com/anolilab/lunora/compare/%40lunora%2Fadvisor%401.0.0-alpha.6...%40lunora%2Fadvisor%401.0.0-alpha.7) (2026-06-29)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.6

## @lunora/advisor [1.0.0-alpha.6](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.5...@lunora/advisor@1.0.0-alpha.6) (2026-06-27)

### Features

* **queue:** add queues, pipelines, secrets bindings + studio queues page ([#30](https://github.com/anolilab/lunora/issues/30)) ([131460c](https://github.com/anolilab/lunora/commit/131460c5826f2ef600fa0ef81248ede91835dd0c)), closes [#29](https://github.com/anolilab/lunora/issues/29) [#31](https://github.com/anolilab/lunora/issues/31) [visulima#714](https://github.com/visulima/visulima/issues/714)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.5
* **@lunora/values:** upgraded to 1.0.0-alpha.3

## @lunora/advisor [1.0.0-alpha.5](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.4...@lunora/advisor@1.0.0-alpha.5) (2026-06-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.4

## @lunora/advisor [1.0.0-alpha.4](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.3...@lunora/advisor@1.0.0-alpha.4) (2026-06-27)

### Miscellaneous Chores

* update our og pacakge image ([63e6811](https://github.com/anolilab/lunora/commit/63e6811e2dfb94bc2cc38c05292b527e884660b5))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.3
* **@lunora/values:** upgraded to 1.0.0-alpha.2

## @lunora/advisor [1.0.0-alpha.3](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.2...@lunora/advisor@1.0.0-alpha.3) (2026-06-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.2

## @lunora/advisor [1.0.0-alpha.2](https://github.com/anolilab/lunora/compare/@lunora/advisor@1.0.0-alpha.1...@lunora/advisor@1.0.0-alpha.2) (2026-06-24)

### Features

* **r2sql:** typed R2 SQL client with window functions, DISTINCT and set ops ([#26](https://github.com/anolilab/lunora/issues/26)) ([fe9546b](https://github.com/anolilab/lunora/commit/fe9546bb3473875d47939bf93e6fbb81084a07aa))

### Miscellaneous Chores

* **deps:** wire fallow into every package ([896a81d](https://github.com/anolilab/lunora/commit/896a81d39a064293234bba3b734cde1036e81a67))

### Code Refactoring

* remove dead code flagged by fallow ([be57eca](https://github.com/anolilab/lunora/commit/be57ecaf4d6f3bc95d7b1a5876305dfb2af80e45))

## @lunora/advisor 1.0.0-alpha.1 (2026-06-21)

### Features

* publish all packages publicly for the initial alpha release ([91781b4](https://github.com/anolilab/lunora/commit/91781b485bf7a9891805c6851fe393de5f87ef40))

### Miscellaneous Chores

* lunora start ([786b573](https://github.com/anolilab/lunora/commit/786b5735d986bca4df64ccf642273a085bf7d574))
* normalize package.json key order ([d7a25f0](https://github.com/anolilab/lunora/commit/d7a25f00e0f665dd113ad17e98081b9bd69a1989))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.1
* **@lunora/values:** upgraded to 1.0.0-alpha.1
