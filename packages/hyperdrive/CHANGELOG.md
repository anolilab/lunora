## @lunora/hyperdrive [1.0.0-alpha.241](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.240...@lunora/hyperdrive@1.0.0-alpha.241) (2026-12-22)

- fix(sql-store): let isolates that start together on postgres all come up (#2105)
- fix(sql-store)!: make tables with a min or max index writable on postgres and mysql (#2102)

## @lunora/hyperdrive [1.0.0-alpha.240](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.239...@lunora/hyperdrive@1.0.0-alpha.240) (2026-12-22)

- fix(hyperdrive): return every requested match from pgvector above topK 40 (#2090)

## @lunora/hyperdrive [1.0.0-alpha.239](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.238...@lunora/hyperdrive@1.0.0-alpha.239) (2026-12-22)

- release every package
- fix(sql-store): keep unique constraints and concurrent starts intact on a rename (#2076)

## @lunora/hyperdrive [1.0.0-alpha.238](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.237...@lunora/hyperdrive@1.0.0-alpha.238) (2026-12-21)

- fix(sql-store): decide MySQL case-only renames by the engine and re-check emptiness at drop (#2049)

## @lunora/hyperdrive [1.0.0-alpha.237](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.236...@lunora/hyperdrive@1.0.0-alpha.237) (2026-12-21)

- fix(shard-engine): stop declared renames splitting data, hiding rolled-back rows, or breaking replay (#2010)

## @lunora/hyperdrive [1.0.0-alpha.236](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.235...@lunora/hyperdrive@1.0.0-alpha.236) (2026-12-16)

- feat(server): add forbid() policies and nudge towards rls("required") (#1901)
- fix(vite): prepare .dev.vars beside the worker's wrangler config (#1902)

## @lunora/hyperdrive [1.0.0-alpha.235](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.234...@lunora/hyperdrive@1.0.0-alpha.235) (2026-12-04)

- fix(hyperdrive): read pglite timestamps as UTC in the test harness (#1836)

## @lunora/hyperdrive [1.0.0-alpha.234](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.233...@lunora/hyperdrive@1.0.0-alpha.234) (2026-12-01)

- deps!: update pglite, es-module-lexer, creem and @c15t/react to their latest majors (#1794)
- perf(codegen)!: keep drizzle typings out of apps with global tables (#1787)

## @lunora/hyperdrive [1.0.0-alpha.233](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.232...@lunora/hyperdrive@1.0.0-alpha.233) (2026-11-26)

- fix: accept null in where on optional columns; fix the nightly suite (#1711)

## @lunora/hyperdrive [1.0.0-alpha.232](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.231...@lunora/hyperdrive@1.0.0-alpha.232) (2026-11-22)

- Republish with the internal dependency ranges the release commit declares. These tarballs were packed from the manifest read before the version step, so they shipped older floors (an existing lockfile could keep a sibling that lacks what the code imports) and some exact pins such as `@lunora/platform@1.0.0-alpha.80` (installs hold a second copy). The release tool now publishes the versioned manifest (#1666).

## @lunora/hyperdrive [1.0.0-alpha.231](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.230...@lunora/hyperdrive@1.0.0-alpha.231) (2026-11-18)

- feat(platform-node): run crons, secrets and Hyperdrive on the Node target (#1551) (#1618)

## @lunora/hyperdrive [1.0.0-alpha.230](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.229...@lunora/hyperdrive@1.0.0-alpha.230) (2026-11-12)

- fix(hyperdrive): run test files one at a time (#1594)

## @lunora/hyperdrive [1.0.0-alpha.229](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.228...@lunora/hyperdrive@1.0.0-alpha.229) (2026-11-04)

- Release 1.0.0-alpha.229. Commit a2f1851 set this version and it was never published, so it is released from HEAD.

## @lunora/hyperdrive [1.0.0-alpha.228](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.227...@lunora/hyperdrive@1.0.0-alpha.228) (2026-11-03)

### Build System

* **typecheck:** check lint:types with tsrs instead of tsc ([#1450](https://github.com/anolilab/lunora/issues/1450)) ([34dab36](https://github.com/anolilab/lunora/commit/34dab36db2d19fdfa95dcedf470994fa660002b4))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.186
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.233

## @lunora/hyperdrive [1.0.0-alpha.227](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.226...@lunora/hyperdrive@1.0.0-alpha.227) (2026-11-03)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.80
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.185
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.232

## @lunora/hyperdrive [1.0.0-alpha.226](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.225...@lunora/hyperdrive@1.0.0-alpha.226) (2026-11-02)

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
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.183
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.231

## @lunora/hyperdrive [1.0.0-alpha.225](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.224...@lunora/hyperdrive@1.0.0-alpha.225) (2026-11-02)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.83
* **@lunora/platform:** upgraded to 1.0.0-alpha.78
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.182
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.230

## @lunora/hyperdrive [1.0.0-alpha.224](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.223...@lunora/hyperdrive@1.0.0-alpha.224) (2026-11-02)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.82
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.181
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.229

## @lunora/hyperdrive [1.0.0-alpha.223](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.222...@lunora/hyperdrive@1.0.0-alpha.223) (2026-10-31)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.81
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.180
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.228

## @lunora/hyperdrive [1.0.0-alpha.222](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.221...@lunora/hyperdrive@1.0.0-alpha.222) (2026-10-31)

### ⚠ BREAKING CHANGES

* **cli:** `lunora deploy --preview` is refused on every target.
`DeployRequest.preview` (@lunora/config) and `DeployedIdentity.preview` (the
`--format json` deployment block) are removed, and the scaffolded CI job is
renamed from `preview` to `check`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* feat(cli): add import/restore modes with a plan and safe replace

`lunora import` and `backup restore` could only append (or, with `--replace`,
overwrite matching `_id`s), so restoring into a populated deployment silently
mixed old and new rows. `--mode` now chooses:

- append: insert, an existing `_id` is a conflict (import default)
- upsert: overwrite an existing `_id` (the old `--replace`)
- replace: upsert, then delete the stored rows of the file's tables the
  file lacks; tables the file does not name are never touched
- require-empty: refuse unless those tables are empty (restore default)

Every mode but append first reads the target's rows for the file's tables
through the admin export route and prints a per-table plan (add / overwrite /
delete). `--dry-run` stops there. Overwriting or deleting asks on a TTY and
needs `--yes` otherwise.

replace never clears first: it writes every file row, and deletes only after
that write came back clean, via new `op: "delete"` import rows that route to
the shard their doc names. A failed run leaves old rows plus what was
written, never fewer, and re-running converges. Deletes are hard and an
already-gone `_id` is a no-op. The shard plane (@lunora/shard-engine) and the
global plane (@lunora/sql-store, so D1 and Hyperdrive) both apply delete rows;
the runtime refuses global deletes unless `importGlobalsSupportsDelete` is
set, which the emitted worker options now do. The import route is
host-neutral, so Cloudflare, Node and celld behave the same.
* **cli:** `lunora import --replace` and `lunora backup restore
--replace` are removed; use `--mode upsert`. `backup restore` now defaults to
`--mode require-empty`. `ImportShardResult`, the sql-store `ImportResult`
and the admin import response gain a `deleted` count.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* feat(cli): let the drift gate check stored rows before blocking

The deploy gate judged schema files only: it blocked a tightening the data
already satisfied, `--update-schema-baseline` accepted one the data broke, and
the identity `up` that `lunora migrate create` scaffolds cleared the gate the
moment it existed.

`lunora deploy` now reads the stored rows of each table a blocking change
touches, through the runtime's admin export (every shard and the global
plane; the same route on Cloudflare and celld), and runs the new validators
from the codegen IR on the changed fields. Every row fits: the change passes
and the baseline advances on success. A row does not fit: the gate stays
blocked and names up to ten rows by table, _id, field and reason, never a
stored value, shard key or record key. The target is the env-guarded `--migrate-url` or the
project link plus LUNORA_ADMIN_TOKEN; without one the block stands.

A check that cannot be completed never passes: unique columns and indexes,
TTLs, field constraints, refinements other than a literal `.max(n)`,
unresolved validators, a repointed `v.id()`/`v.storage()`, and a missing
target or failed read all keep the gate's answer.
`--update-schema-baseline` now runs the same check for every
change rows can settle and refuses otherwise; changes rows cannot settle (an
index, a call site) it still accepts. With `--allow-schema-drift` as well,
the run ships but the baseline advances only if the rows confirm it.
Codegen marks a migration whose `up`
returns its document unchanged as `identity`, and such a migration covers
nothing. `DriftChange` gains the `field` it concerns, `SchemaDriftDecision`
the `uncovered` changes, and `CodegenResult` the parsed `schemaTables`.
* **cli:** `lunora prepare --update-schema-baseline` refuses a change only
stored rows can confirm (it reads no deployment) and points at `lunora deploy`.
`lunora deploy --update-schema-baseline` refuses while a stored row does not
fit or the rows cannot be read. An identity `defineMigration` no longer covers
a breaking change. `runSchemaDriftGate` is async. `@lunora/wire` moves to the
CLI's runtime dependencies.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* chore(api): record import modes and the row-checked drift gate

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): take drift-gate row evidence only from the deploy target

The stored-row check read whatever `--migrate-url` or the link named, so a
local dev worker, or another environment's worker whose rows happened to
fit, could clear a tightening that then shipped to a production whose rows
do not. The URL now has to be the deployment this run ships to: a local or
private address is refused, a URL other than the one linked for this `--env`
is refused, and a `*.workers.dev` URL must carry the Worker name Wrangler
deploys for the `--env`. A refused URL keeps the gate blocked and the
message names it and why.

The scaffolded production CI job now runs `lunora deploy --migrate-url` with
LUNORA_DEPLOY_URL and LUNORA_ADMIN_TOKEN from the provider's secrets, so the
row check can run there, and drops the preceding `lunora prepare`, which
blocked before the deploy could check (deploy runs the same gates).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* refactor(cli): share the overwrite predicate and drop row-check casts

Move `overwrites` into import-plan so reportPlan and planDestroysRows use it
instead of spelling the same mode check twice more. isRowCheckable is now a
type guard, so planCheck no longer casts table/field, and the unused
StoredRowFailure type export is gone.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* docs(cli): drop --preview from the deploy synopsis and skill

The deploy synopsis and the deploy skill still listed `--preview`, which the CLI now refuses, and
the environments page promised per-pull-request isolation the scaffolded pipeline does not do.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): tie the row-check target to its path, env and routes

The drift gate's row source was compared with the link by origin only, ignored a link recorded for
another env, and took any custom domain on trust. Two paths on one host can be two Workers, so the
path now counts; a URL linked to another env is refused; and a custom domain must match a
`route`/`routes` pattern the deploying env declares in the Wrangler config, and is refused when it
matches another env's route. A project with no routes at all still has nothing to compare with.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): check record keys in the stored-row check

The row check validated a changed `v.record()` field's values but never its keys, so tightening the
key validator passed rows whose keys the new schema rejects. Keys are now checked against `keyType`
and reported as `[*]`, never by name.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): keep stored text out of export read errors

The export reader's errors quoted the HTTP error body, a slice of a non-row line and, through
`JSON.parse`, a fragment of a malformed line. The drift gate prints those messages, so stored values
could reach CI logs. They now name only the status, line number and line length.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(runtime): honour delete import rows only under ?deletes=true

The admin import endpoint treated any line carrying `op: "delete"` as a hard delete, and the CLI
forwards file lines unchanged, so a change-feed dump imported under the default append mode could
remove stored rows with no plan and no prompt. A delete row now counts only on a request that sets
`?deletes=true`, which only the `--mode replace` prune sends; anywhere else it is a BAD_ROW.
* **cli:** an admin import that sends `op: "delete"` rows must add `?deletes=true`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(shard-engine): prune import deletes without onDelete actions

An import's delete row went through the full ORM delete, so `--mode replace` with a partial file
cascaded or nulled holder rows in tables the file never names, and a global row with shardBy holders
failed outright. The writer's delete takes `skipOnDelete`, which both import planes now pass: the
row goes, triggers still fire, and no other row changes. The docs say a holder outside the file
keeps its reference.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* chore(api): record the import delete option

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): hold the replace prune behind --verify and fresh file rows

The prune ran before `--verify`'s parity and storage checks, so a run those checks fail could still
delete the planned rows. They now run first and block the prune. The write pass also indexes the
rows it sends, and the prune skips any planned deletion the file now carries, so a file that changed
between the passes never loses its newer row.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(shard-engine): refuse unknown import ops and failed delete probes

The direct shard import RPC dropped an `op` other than "delete", so a misspelt delete was inserted
as a document; it is now kept and refused as a BAD_ROW. A delete row whose ownership probe threw
counted as already absent, so a replace prune could report a clean run over a row it never removed;
the probe failure is now the row's error.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): check geoPoint ranges and refuse unknown kinds in the row check

A stored geoPoint passed with any finite lat and lng, though `v.geoPoint()` limits them to ±90 and
±180. A validator kind the checker has no rule for now makes the check inconclusive at planning,
instead of failing every row it reads.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): resolve the row-check URL like the deploy and refuse mapped IPv6

The row check read `--migrate-url` raw, so an empty value was refused as a URL and the link for the
`--env` never stood in for a missing one. It now resolves the URL the way the deploy's migrate step
does. An IPv4-mapped IPv6 host (`[::ffff:127.0.0.1]`) is checked as the IPv4 address it carries, so
a loopback or private address in that form is refused.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(codegen): see an identity migration through wrapping parentheses

`up: ((doc) => doc)` was not recognised as an identity, so the scaffold-style empty migration could
still cover its table in the drift gate. The initializer is unwrapped before the check.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* docs(cli): say a replace prune still fires delete triggers

The prune skips `onDelete` actions, not triggers, and import inserts fire theirs too. The docs and
the writer option's comment claimed no other row could change; they now say a trigger still runs.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* docs(cli): tell restores to stop writes to the target

`require-empty` and `replace` act on a read of the target taken before the write, so a row
written in between can slip past either. The docs now say to stop writes while a restore runs.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* perf(cli): skip the upsert plan read under --yes

An upsert read every stored row of the file's tables only to count `_id` matches for its prompt, so
`--mode upsert --yes` (and `migrate … --replace`) paid a full export, which can exceed the export
route's per-shard memory on a large table. With `--yes` and no `--dry-run` it now plans nothing.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): pass --format to the import a backup restore runs

`backup restore` called the import without its output format, so the import's json guard never
fired: a `--format json` restore on a TTY that needed confirmation drew the prompt on the stdout the
json summary owns. It now refuses there and asks for `--yes`, like `lunora import`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): accept an unlisted custom domain only when no env has routes

An env without routes of its own accepted any custom domain as the row-check target even when other
envs declared routes. Only a project that declares no routes anywhere now takes a custom domain
as given, as the docs say.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): dry-run a replace's deletes before writing anything

The worker probe only checked that deletes are reported, not that every planned delete is taken. A
worker whose `.global()` importer cannot delete passed it, the shard deletes landed and the prune
stopped at the first global batch on every re-run. The planned deletes now go through a dry run
first, and a refusal stops the import before any row is written.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(codegen): mark a v.object whose shape could not be read

An unresolved v.object(expr) (built at runtime, a cyclic or unreadable
spread, or no argument) parsed to an empty shape, which the stored-row
check treated as a real empty object. An old `{}` value then passed the
drift gate although the runtime shape requires properties.

Add `unresolvedShape` to the validator IR and make the row check report
such a field as inconclusive instead of validating it.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): reject an export that ends inside a row

The export reader delivered whatever text remained at end of stream as a
final row. The runtime newline-terminates every row, so a parseable
remainder is a response cut off mid-row, yet the row check or import
plan treated the export as complete. Throw instead.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(shard-engine): require the deletes opt-in on the shard import RPC

The `?deletes=true` opt-in was enforced only by the runtime NDJSON
parser. A direct `__lunora_admin__:importShard` call (the batch path
Studio uses) hard-deleted any row tagged `op: "delete"` without it.

Carry a `deletes` flag from the import request through the fan-out to
the shard, and refuse delete rows as BAD_ROW, checked or not, unless it
is set.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* docs(cli): stop saying deploy --preview runs the drift gate

The deploy skill still described `lunora deploy --preview` as running
the schema-drift gate, but the flag is refused. A non-live version can
only come from `wrangler versions upload`, which skips the gate.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* chore(api): record the string-typed import row op

ImportRow.op widened to string so a misspelt op is refused rather than
read as an insert; the snapshot still pinned the literal "delete".

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): never trust a workers.dev row-check target on its name

A *.workers.dev host passed the row-check target test when its first label
matched the Worker name, but the account subdomain after it cannot be read
from the config, so a same-named Worker in another account passed and was
sent the admin bearer. Such a target is now accepted only when the project
link for the deploy's env names it; otherwise the check is inconclusive
and the message says how to link or confirm the drift.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(cli)!: end every export with a row-count marker

A response or file cut on a row boundary is still valid NDJSON that reads
as a smaller export, so a short export passed as complete to the drift
gate, the import plan and a restore.

Every export now ends with `{"end":true,"rows":N}`. The runtime export and
the scheduled backup write it; `lunora export`, the row reads, `lunora
import` of an NDJSON file and Studio's shard import refuse a stream with no
marker, a count that differs from the rows read, or anything after it,
before any row is written. The runtime import endpoint applies the same
check when a body carries a marker. `lunora seed` and Studio's export write
it too.
* **cli:** NDJSON files without the end marker (older exports and
backups, hand-written files) no longer import until a marker line is added.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* docs(cli): say a replace import needs writes stopped, and why

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(sql-store): prune global rows on a replace import

prepareRow called deleteOneRow with a writer, dialect and args it does not
have, and returned its promise as a prepared row. Every delete row for a
.global() table on D1 or Hyperdrive threw a ReferenceError, so a replace
restore could not prune them.

Prepare a delete as its own entry and apply it in the import loop, where
the writer is in scope, so it is counted as deleted and a dry run writes
nothing.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): count a repeated _id in the import plan as an overwrite

The plan counted every source row but deduplicated source ids, so each
repeat of an _id raised the add count and lowered the overwrite count,
although the importer inserts the first copy and overwrites it with the
next. Track repeats per table and count them as overwrites.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): let rows confirm a bigint literal field

A v.literal(1n) source text stayed the string "1n", which never equals a
stored bigint, so every row of a changed bigint literal field was listed
as a failure and the gate stayed blocked. Read it as a bigint.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* docs(cli): say what the scaffolded CI gate can and cannot read

.lunora/ is not committed, so CI has no project link and a *.workers.dev
target is not read there. Say so in the scaffolded pipelines and the
docs, add the end-marker rewrite step to the migration skill, and cover
that a compatible change passes a dry-run with no URL or token.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* test(runtime): expect the export end marker in the workerd backup test

The scheduled backup now ends its NDJSON with the end marker readers use to tell a complete export
from a truncated one, so the R2 object holds the two rows and then {"end":true,"rows":2}. Assert
the marker instead of a two-line file.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(cli): keep GitLab production secrets out of merge-request pipelines

The scaffold asked for masked variables only, so a merge-request pipeline,
which runs the project's own code, could read the admin token. Ask for
Masked and Protected variables scoped to the production environment, have
the deploy job declare environment: production, and pin that the check job
references none of them.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* docs(cli): say how to make a pre-marker export importable

A file without an end marker is refused with a message saying it predates
the marker (or was cut short) and how to append one after checking it is
complete; the backups page and the alpha migration guide say the same.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(studio): offer the import modes, plan and prune in the import panel

Studio only sent onConflict, so replace and require-empty and the prune of
rows the file lacks were CLI-only. Add the same four modes for the shard,
a plan that writes nothing, and the replace prune through the shard RPC:
the deletes are checked first, sent with deletes: true, and run only after
every file row is written.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* chore(studio): record the import modes in the api snapshot

The import result gains an optional `deleted` count and the import panel its mode, plan and
delete messages.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(cli): make replace refuse what it cannot do safely

The delete check ignored shards it could not reach, so a replace wrote the file
and pruned only the reachable shards. Rows with no _id were written under new
ids on every run while the prune deleted the previous run's copies, so replace
now refuses them. The overwrite confirmation counted a file repeating its own
_id as an overwrite of stored rows, a dry run kept every planned delete in
memory, and the plan took a bare JSON.parse of its own line.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): carry the restore plan in backup restore's json result

backup restore --dry-run --format json computed the per-table plan in the import
leg and then dropped it. Put it in the result document.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): read NULL in a removed global column as unset

A .global() column that was never set is stored and exported as SQL NULL, so
dropping it listed every row as still holding it and kept the deploy blocked.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): tie the row-check target to its route path and the current config

Routes on one host that differ only by path (example.com/prod/* and
example.com/staging/*) were one route, so another env's URL passed. A project
link also vouched for its URL without being held against the Worker name and
routes Wrangler deploys now. Compare the path, and check a linked URL against
the current config.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(runtime): count the end marker against the scheduled backup cap

A snapshot whose rows ended within a marker's length of the cap was stored over
it. Check the size again after the marker, before anything is written.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(studio): report a failed prune as one, and keep the plan and labels honest

A delete failing after every file row was sent showed the file-row resume text,
which points at a line already sent. Say the file is written and the prune
failed. Drop a shown plan when the file, shard or mode changes, word the upsert
option for what it does, and stop the upsert confirmation mentioning deletes.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* docs(cli): say a worker must be redeployed before the CLI that needs its marker

A worker from before the end marker does not write it, so the new CLI refuses its
export until it is redeployed; the deploy skill also overstated that every
non-live version skipped the drift gate.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(studio): assert the upsert option exists, format the import, refresh ai knowledge

The upsert wording test compared an element to `true`, so it could never pass; it now checks the
element it found. `admin-export-import.ts` gets its Prettier formatting, and the generated
`shared/ai-knowledge-data.ts` is rebuilt from the current docs.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(cli): compare hosts in one spelling and hold a linked domain to its routes

A hostname with a trailing dot (app.acme.workers.dev., localhost.) is the same host
in DNS but missed every suffix and equality test, so an unlinked workers.dev
target or a local address passed as a custom domain. Canonicalise the host once
before any comparison. A linked custom domain is now also checked against the
routes the current env deploys, so a link kept after a route moved cannot vouch
for the old URL.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): treat a v.literal it cannot evaluate as uncheckable

A literal whose source is a constant, an expression, a template with a
substitution or a numeric form like 1_000 was compared as raw text, failing
every row or passing a row that spelt the source. Resolve plain literals and
report the rest as inconclusive.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): validate the plan's parsed line without casts, pin the mixed-decision block

Read the wire row through a plain-object guard instead of a cast, and pin that
conforming rows never clear a decision that also holds a change rows cannot
decide unless --update-schema-baseline is passed.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* test(d1): assert the delete test removes the row, add workerd coverage for replace pruning

The dry-run delete test now checks the real run removes the row. A workerd test
drives a replace restore on real D1: overwrite, then a checked, counted and
repeatable prune.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(cli)!: remove --update-schema-baseline, settle its two cases in the gate

The flag accepted a new baseline on the operator's word, including changes no
stored row could confirm. The two cases it existed for are now handled by the
gate itself:

- A dropped index (unique or not), or an index reshaped without becoming
  unique, is safe: it cannot invalidate a stored row. The baseline advances
  with the deploy.
- A new unique index, an index that becomes unique, or a field that becomes
  unique is verified against the table's stored rows. The deploy is refused,
  naming the repeating rows by _id and never printing a value, while any
  value repeats or the rows cannot be read. NULLs never repeat and a
  .shardBy() table is compared per shard.

--allow-schema-drift remains the one-run override: it checks nothing and
leaves the baseline unchanged. `lunora prepare` reads no deployment, so for
a change only stored rows can confirm it refuses and points at `lunora
deploy`. An unreadable baseline now says to fix or delete it. The codegen
`updateSchemaBaseline` option and the dead gate paths are gone.
* **cli:** `lunora deploy` and `lunora prepare` no longer accept
--update-schema-baseline (it is an unknown-option error), and
CodegenOptions.updateSchemaBaseline is removed. DriftChange gains an
optional `uniqueOn`; a removed index is now a safe change.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(cli)!: classify schema drift by what it can do to stored data

Nothing the gate cannot verify is left needing a baseline reset. Changes that
cannot make a stored row invalid no longer block, and warn instead:

- a dropped table (its rows are left in place), a dropped relation, a TTL
  added, moved or shortened (with the count of rows the next sweep deletes
  when the deployed worker can be read) and .commitOrdered() turned off;
- a dropped index, which is refused only while a function still names it
  through withIndex (codegen now returns every withIndex read), with the
  function named.

A shard-mode flip, a table turned .memory() and a jurisdiction change still
block, because they move or empty data, and now clear once a new migration
accompanies them; the message shows an export/import example. A migration
whose up is a named identity function is treated as the no-op it is, and one
that cannot be resolved as a real transform.
* **cli:** DriftChange gains warning, expiry and index; CodegenResult
gains indexReferences; the removed table, relation, TTL and commit-ordering
changes are safe instead of breaking.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): key unique constraints as SQLite does, and accept an absent v.any()

A unique key now treats true and 1 as one value, as SQLite's index does, and is
a JSON typed tuple so no value can imitate a separator. A required v.any()
field no longer fails every row that lacks it, as the runtime accepts it.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): pick the most specific route when tying a target to its env

Cover all of fe80::/10, not inherit the top level's routes into an env that
declares an empty list, tell the top level from env.production, choose the
most specific route a URL matches instead of any other env's, and compare
paths before another env's link refuses a URL.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): confirm an overwrite only when a stored row is matched

Count the stored rows an _id of the file matches separately from repeats within
the file, and ask for confirmation on that count.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(sql-store): report a delete whose companion write failed as landed

A hard delete removes the row before its companion and after-delete trigger
writes run. A failure there is now marked post-commit, so the import says the
row was deleted instead of reporting a plain failure.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(studio): reject keyless rows in replace, drop stale plans, split the card

Replace refuses rows with no _id, a plan that settles after the mode, shard,
file or CSV table changed is not shown, and the import half of the panel is its
own component with the failure reporting in a helper.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(server)!: clear data-moving drift only for a migration that names it

A shard-mode flip, a table turned .memory() and a jurisdiction change moved
or emptied data, and any new migration on the table (or, for a jurisdiction
change, any migration at all) cleared them. An unrelated migration no longer
does.

defineMigration takes a typed `covers` declaration, read statically by
codegen: `{ table, shardMode }`, `{ table, memory: true }` or
`{ jurisdiction }`. The gate clears such a change only when some new
migration's `covers` matches it exactly (the mode a table moves to, or the
jurisdiction the schema moves to, `none` when removed). Where a table is
involved the migration must also iterate it with an `up` that rewrites rows;
a jurisdiction change has no table, so `covers` alone is the acknowledgement.
A missing, different or unreadable `covers` keeps the block, and the message
names what to declare, with an example.
* **cli:** a shard-mode flip, .memory() and a jurisdiction change are no
longer cleared by a migration that does not declare `covers`. DriftChange
gains `coverage`; MigrationIR gains `covers`; MigrationDefinition gains
`covers`.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): refuse 0/8, 100.64/10 and 198.18/15, and keep a wildcard route off its apex

A mapped 0.0.0.0, a carrier-grade NAT address or the benchmarking range passed the
target check and so received the admin bearer. They are private now. A route for
*.x.com matched x.com itself, but Cloudflare matches subdomains only, so the apex
could be classed as this env's route.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(server)!: block a new or shorter TTL until a migration declares it

A new, moved or shorter TTL deletes the rows already past the cutoff on the next
sweep, which a warning let through. It now blocks like a shard-mode flip: a new
migration clears it by declaring covers: { table, ttl: { field, after } } and
rewriting rows on that table. The blocked message counts the stored rows the sweep
would delete when lunora deploy can read the worker, and says so when it cannot.
A longer or removed TTL keeps every row and only warns.

Turning .commitOrdered() on is backfilled by a migration that returns each row
unchanged, because rewriting stamps the sequence, so the identity placeholder is no
longer called a no-op for it.
* **cli:** a TTL added, moved or shortened blocks until a migration declares
it in covers. MigrationCovers gains ttl; DriftCoverage gains ttl; DriftChange gains
identityRewrites.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* chore(lunora): update the api snapshot for MigrationCovers

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

### Features

* **cli:** row-checked drift gate, import modes, refuse shared-state previews ([#1399](https://github.com/anolilab/lunora/issues/1399)) ([958c9c7](https://github.com/anolilab/lunora/commit/958c9c7735d1cb79e42c78ca4c21a40cfface288))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.179
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.227

## @lunora/hyperdrive [1.0.0-alpha.221](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.220...@lunora/hyperdrive@1.0.0-alpha.221) (2026-10-31)

### Features

* **sql-store:** atomic .global() writes, statement deadlines, fewer round trips ([#1395](https://github.com/anolilab/lunora/issues/1395)) ([1d7524c](https://github.com/anolilab/lunora/commit/1d7524c8bc1a2b3b5bec345cfab861c4bd310f68))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.80
* **@lunora/platform:** upgraded to 1.0.0-alpha.77
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.178
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.226

## @lunora/hyperdrive [1.0.0-alpha.220](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.219...@lunora/hyperdrive@1.0.0-alpha.220) (2026-10-30)

### Bug Fixes

* **sql-store:** require the table for global by-id calls ([#1428](https://github.com/anolilab/lunora/issues/1428)) ([5680500](https://github.com/anolilab/lunora/commit/56805003af8612bd8f437cefb9a5cce882e4e008))

## @lunora/hyperdrive [1.0.0-alpha.219](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.218...@lunora/hyperdrive@1.0.0-alpha.219) (2026-10-30)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.175
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.224

## @lunora/hyperdrive [1.0.0-alpha.218](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.217...@lunora/hyperdrive@1.0.0-alpha.218) (2026-10-30)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.172
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.221

## @lunora/hyperdrive [1.0.0-alpha.217](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.216...@lunora/hyperdrive@1.0.0-alpha.217) (2026-10-29)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.171
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.220

## @lunora/hyperdrive [1.0.0-alpha.216](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.215...@lunora/hyperdrive@1.0.0-alpha.216) (2026-10-29)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.76
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.170
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.219

## @lunora/hyperdrive [1.0.0-alpha.215](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.214...@lunora/hyperdrive@1.0.0-alpha.215) (2026-10-29)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.169
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.218

## @lunora/hyperdrive [1.0.0-alpha.214](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.213...@lunora/hyperdrive@1.0.0-alpha.214) (2026-10-29)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.168
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.217

## @lunora/hyperdrive [1.0.0-alpha.213](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.212...@lunora/hyperdrive@1.0.0-alpha.213) (2026-10-29)

### ⚠ BREAKING CHANGES

* **hyperdrive:** Mysql2Like now requires query(text, params) instead of
execute(text, params). A real mysql2/promise connection or pool has both,
so only hand-written doubles need renaming.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(hyperdrive): bind pgvector id lists and metadata as json text

createPgVectorIndex broke on postgres.js, the driver its docs show. With
fetch_types: false (Hyperdrive's recommended setting) postgres.js knows no
array types, so the id array bound to ANY($1::text[]) went over as the
malformed literal "a,b,c" and getByIds/deleteByIds threw. And because
postgres.js types each parameter from the server's Describe, a bare
$n::jsonb parameter had the already-serialised metadata JSON-encoded a
second time: metadata was stored as a string and filters never matched.

Id lists now bind as one JSON text parameter expanded with
jsonb_array_elements_text, and every JSON parameter is cast ::text::jsonb.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(hyperdrive): bind mysql2 array and object params as one value

mysql2's query() interpolates values client-side and expands an array
into a comma list and a plain object into `key = value` pairs, so since
the switch from execute() such a param changed the statement's shape
instead of binding one value. execute()'s binary protocol sent them as
JSON text. fromMysql2 and buildMysqlExec now normalise every param: an
array or object becomes its JSON text, an ArrayBuffer becomes bytes,
scalars, dates and byte views pass through, and undefined throws, as it
did under execute(), instead of silently binding NULL.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* perf(hyperdrive): run postgres.js statements as prepared statements

fromPostgresJs called client.unsafe(text, params), and unsafe defaults to
prepare: false. Cloudflare warns against that under Hyperdrive: its
transaction pooling does not reliably support unnamed statements (queries
can hang or fail), and each one pays a Parse/Describe round trip before
Bind/Execute. The adapter now passes { prepare: true }; a client built
with prepare: false still wins.

Prepared reads are cacheable by Hyperdrive, which is safe for .global()
only because its config now has caching disabled (the deploy and docs
change that requires it). The docs, skills, registry item and the config
remediation build postgres.js with Cloudflare's recommended
{ fetch_types: false, max: 5 }, with the caveat that array params then
need binding as JSON text, and the .global() snippets go through
fromPostgresJs instead of calling sql.unsafe directly.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* docs(hyperdrive): state that mysql needs backslash escapes enabled

Since MySQL statements go over as text, mysql2 escapes string values
client-side and writes a quote as \'. On a server whose sql_mode includes
NO_BACKSLASH_ESCAPES that sequence ends the literal, so a stored string
could break out of it. The mode is off in MySQL's default sql_mode; the
docs, the global setup skill and the adapter JSDoc now mark it
unsupported.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* refactor(hyperdrive): rename Mysql2Execute to Mysql2Client

The mysql2 adapters call query() now, so the execute-based name no longer
describes the type. The snapshot also picks up the multi-line formatting of
PostgresJsLike.unsafe's options.
* **hyperdrive:** the exported `Mysql2Execute` type from `@lunora/hyperdrive/global`
is now `Mysql2Client`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* docs(codegen): pass postgres.js options in hyperdrive examples

The generated hyperdriveGlobal JSDoc and the ctx.sql missing-binding diagnostic
now show postgres(cs, { fetch_types: false, max: 5 }), matching the docs.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(hyperdrive): quote mysql strings so no sql_mode can end the literal

mysql2's query() escapes a quote as \', which closes the literal when the server's
sql_mode has NO_BACKSLASH_ESCAPES and lets a bound string inject SQL. Strings (and
the JSON text of arrays and objects) are now rendered by toMysqlParams with ''
for a quote and \\ for a backslash, which keeps every value inside its literal
under any mode. A hex _utf8mb4 literal was rejected: it takes the charset's
default collation and comparing it with a plain literal fails.

That mode stays unsupported because backslashes come back doubled under it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* feat(cli): warn when a bound hyperdrive config still caches queries

An app with .global({ backend: "hyperdrive" }) tables needs query caching off, but
deploy only turned it off on configs it created or reused by name. A binding whose
id was set by hand or by an earlier deploy kept caching on silently. With API
credentials present, deploy now reads each such config and warns with the
`wrangler hyperdrive update <id> --caching-disabled` command. It never changes a
config the user picked.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): keep the hyperdrive caching check from blocking a deploy

The cache-status GET for an already-bound config is advisory, but a network
failure or timeout rejected out of provisionHyperdrive and aborted the deploy.
It now logs the same "could not check" warning and carries on.

A schema that exists but can't be read used to leave caching on. Since it may
declare .global({ backend: "hyperdrive" }) tables, configs are now set up with
caching off and the parse error is logged.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* docs(hyperdrive): note how mysql2 reads ? and ?? in query text

mysql2's client-side formatter skips a ? inside a quoted string or comment, but
reads ?? as an identifier placeholder. A real-MySQL test pins the literal case.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(hyperdrive): bind a mysql string to ?? as its identifier again

mysql2's ?? escaper reads String(value) and never toSqlString, so the quoted-
literal wrapper toMysqlParams returns for strings came out as `[object Object]`.
The wrapper now also has toString returning the raw text.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* test(hyperdrive): pin multi-command postgres.js statements without params

postgres.js sends a statement with no params over the simple protocol even with
prepare: true, so semicolon-separated commands keep working.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(sql-store): cast search token rows ::text::json on postgres

postgres.js types a bare $n::json parameter from the server and JSON-encodes the
already-serialised token rows again, so json_to_recordset got a scalar and every
search-indexed .global() write through fromPostgresJs failed. A postgres.js wire
test inserts and searches such a table.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(cli): skip the hyperdrive caching check on a dry run

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

### Bug Fixes

* **hyperdrive:** safe caching, mysql text protocol, prepared postgres.js ([#1394](https://github.com/anolilab/lunora/issues/1394)) ([ad59bcf](https://github.com/anolilab/lunora/commit/ad59bcf85763e3ee9853c101fa377d00b9d0c63f))


### Dependencies

* **@lunora/sql-store:** upgraded to 1.0.0-alpha.216

## @lunora/hyperdrive [1.0.0-alpha.212](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.211...@lunora/hyperdrive@1.0.0-alpha.212) (2026-10-28)

### ⚠ BREAKING CHANGES

* **hyperdrive:** `runMigrateToHyperdriveCommand` is now `runMigrateBackendCommand`
and requires a `direction`.
* **hyperdrive:** ImportShardResult and the global ImportResult gain a required
`replaced` count; `streamingImport` takes an `onConflict` argument.

### Features

* **hyperdrive:** wire the admin global plane, add replace imports and migrate hyperdrive-to-d1 ([#1360](https://github.com/anolilab/lunora/issues/1360)) ([f25b400](https://github.com/anolilab/lunora/commit/f25b400a13fbf76d19e5e587f4d20f00242a7ece)), closes [#1274](https://github.com/anolilab/lunora/issues/1274)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.167
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.215

## @lunora/hyperdrive [1.0.0-alpha.211](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.210...@lunora/hyperdrive@1.0.0-alpha.211) (2026-10-27)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.165
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.214

## @lunora/hyperdrive [1.0.0-alpha.210](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.209...@lunora/hyperdrive@1.0.0-alpha.210) (2026-10-27)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.73
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.164
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.213

## @lunora/hyperdrive [1.0.0-alpha.209](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.208...@lunora/hyperdrive@1.0.0-alpha.209) (2026-10-26)

### Features

* **server:** require the table for ctx.db by-id reads and writes ([#1344](https://github.com/anolilab/lunora/issues/1344)) ([97244c5](https://github.com/anolilab/lunora/commit/97244c5eae27fb0c9ab19a71e7e0b50b02b13782))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.163
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.212

## @lunora/hyperdrive [1.0.0-alpha.208](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.207...@lunora/hyperdrive@1.0.0-alpha.208) (2026-10-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.72
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.162
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.211

## @lunora/hyperdrive [1.0.0-alpha.207](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.206...@lunora/hyperdrive@1.0.0-alpha.207) (2026-10-26)

### Features

* **server:** require the table in ctx.db.get(table, id) ([#1342](https://github.com/anolilab/lunora/issues/1342)) ([92cca06](https://github.com/anolilab/lunora/commit/92cca0604d33fc93db2ad49530572e8b99508f3b))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.161
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.210

## @lunora/hyperdrive [1.0.0-alpha.206](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.205...@lunora/hyperdrive@1.0.0-alpha.206) (2026-10-26)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.160
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.209

## @lunora/hyperdrive [1.0.0-alpha.205](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.204...@lunora/hyperdrive@1.0.0-alpha.205) (2026-10-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.71
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.159
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.208

## @lunora/hyperdrive [1.0.0-alpha.204](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.203...@lunora/hyperdrive@1.0.0-alpha.204) (2026-10-25)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.75
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.158
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.207

## @lunora/hyperdrive [1.0.0-alpha.203](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.202...@lunora/hyperdrive@1.0.0-alpha.203) (2026-10-25)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.70
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.157
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.206

## @lunora/hyperdrive [1.0.0-alpha.202](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.201...@lunora/hyperdrive@1.0.0-alpha.202) (2026-10-24)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.69
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.156
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.205

## @lunora/hyperdrive [1.0.0-alpha.201](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.200...@lunora/hyperdrive@1.0.0-alpha.201) (2026-10-23)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.155
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.204

## @lunora/hyperdrive [1.0.0-alpha.200](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.199...@lunora/hyperdrive@1.0.0-alpha.200) (2026-10-22)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.154
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.203

## @lunora/hyperdrive [1.0.0-alpha.199](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.198...@lunora/hyperdrive@1.0.0-alpha.199) (2026-10-22)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.153
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.202

## @lunora/hyperdrive [1.0.0-alpha.198](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.197...@lunora/hyperdrive@1.0.0-alpha.198) (2026-10-22)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.74
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.152
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.201

## @lunora/hyperdrive [1.0.0-alpha.197](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.196...@lunora/hyperdrive@1.0.0-alpha.197) (2026-10-22)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.151
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.200
* **drizzle-orm:** ^0.45.3 → 1.0.0-rc.5

## @lunora/hyperdrive [1.0.0-alpha.196](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.195...@lunora/hyperdrive@1.0.0-alpha.196) (2026-10-20)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.68
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.150
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.199

## @lunora/hyperdrive [1.0.0-alpha.195](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.194...@lunora/hyperdrive@1.0.0-alpha.195) (2026-10-20)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.73
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.149
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.198

## @lunora/hyperdrive [1.0.0-alpha.194](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.193...@lunora/hyperdrive@1.0.0-alpha.194) (2026-10-20)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.148
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.197

## @lunora/hyperdrive [1.0.0-alpha.193](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.192...@lunora/hyperdrive@1.0.0-alpha.193) (2026-10-20)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.67
* **@lunora/platform:** upgraded to 1.0.0-alpha.72
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.147
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.196

## @lunora/hyperdrive [1.0.0-alpha.192](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.191...@lunora/hyperdrive@1.0.0-alpha.192) (2026-10-20)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.66
* **@lunora/platform:** upgraded to 1.0.0-alpha.71
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.146
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.195

## @lunora/hyperdrive [1.0.0-alpha.191](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.190...@lunora/hyperdrive@1.0.0-alpha.191) (2026-10-19)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.65
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.145
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.194

## @lunora/hyperdrive [1.0.0-alpha.190](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.189...@lunora/hyperdrive@1.0.0-alpha.190) (2026-10-19)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.64
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.144
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.193

## @lunora/hyperdrive [1.0.0-alpha.189](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.188...@lunora/hyperdrive@1.0.0-alpha.189) (2026-10-19)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.63
* **@lunora/platform:** upgraded to 1.0.0-alpha.70
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.143
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.192

## @lunora/hyperdrive [1.0.0-alpha.188](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.187...@lunora/hyperdrive@1.0.0-alpha.188) (2026-10-18)

### Features

* **cli:** provision KV and Hyperdrive bindings, and serve Hyperdrive from PGlite in dev ([#1242](https://github.com/anolilab/lunora/issues/1242)) ([1b38891](https://github.com/anolilab/lunora/commit/1b388917c15564a88693f41d204d458bfaf0d1b0))

## @lunora/hyperdrive [1.0.0-alpha.187](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.186...@lunora/hyperdrive@1.0.0-alpha.187) (2026-10-18)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.141
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.191

## @lunora/hyperdrive [1.0.0-alpha.186](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.185...@lunora/hyperdrive@1.0.0-alpha.186) (2026-10-18)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.62
* **@lunora/platform:** upgraded to 1.0.0-alpha.69
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.140
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.190

## @lunora/hyperdrive [1.0.0-alpha.185](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.184...@lunora/hyperdrive@1.0.0-alpha.185) (2026-10-18)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.61
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.139
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.189

## @lunora/hyperdrive [1.0.0-alpha.184](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.183...@lunora/hyperdrive@1.0.0-alpha.184) (2026-10-18)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.60
* **@lunora/platform:** upgraded to 1.0.0-alpha.68
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.138
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.188

## @lunora/hyperdrive [1.0.0-alpha.183](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.182...@lunora/hyperdrive@1.0.0-alpha.183) (2026-10-18)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.67
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.137
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.187

## @lunora/hyperdrive [1.0.0-alpha.182](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.181...@lunora/hyperdrive@1.0.0-alpha.182) (2026-10-18)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.59
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.135
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.186

## @lunora/hyperdrive [1.0.0-alpha.181](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.180...@lunora/hyperdrive@1.0.0-alpha.181) (2026-10-17)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.58
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.134
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.185

## @lunora/hyperdrive [1.0.0-alpha.180](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.179...@lunora/hyperdrive@1.0.0-alpha.180) (2026-10-17)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.66
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.133
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.184

## @lunora/hyperdrive [1.0.0-alpha.179](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.178...@lunora/hyperdrive@1.0.0-alpha.179) (2026-10-15)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.131
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.183

## @lunora/hyperdrive [1.0.0-alpha.178](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.177...@lunora/hyperdrive@1.0.0-alpha.178) (2026-10-15)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.56
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.130
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.182

## @lunora/hyperdrive [1.0.0-alpha.177](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.176...@lunora/hyperdrive@1.0.0-alpha.177) (2026-10-15)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.129
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.181

## @lunora/hyperdrive [1.0.0-alpha.176](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.175...@lunora/hyperdrive@1.0.0-alpha.176) (2026-10-15)

### ⚠ BREAKING CHANGES

* **sql-store:** SqlDialect requires a `render(query)` member; custom dialects must supply it.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* ci(codspeed): give the benchmark job a 60-minute budget

The full bench suite under CodSpeed instrumentation took 25-29 minutes on alpha before any
new bench landed, and a PR touching a low-level package runs the full suite through
`vis affected`. Runs were being cancelled at the 30-minute job timeout on PRs that added
nothing slow.

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>

### Performance Improvements

* **sql-store:** render through the dialect object so a shard bundles only sqlite-core ([#1176](https://github.com/anolilab/lunora/issues/1176)) ([8942c32](https://github.com/anolilab/lunora/commit/8942c32559f2b69fbd016281b310c9d6bbc66f20))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.55
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.128
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.180

## @lunora/hyperdrive [1.0.0-alpha.175](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.174...@lunora/hyperdrive@1.0.0-alpha.175) (2026-10-14)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.64
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.127
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.179

## @lunora/hyperdrive [1.0.0-alpha.174](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.173...@lunora/hyperdrive@1.0.0-alpha.174) (2026-10-14)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.63
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.126
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.178

## @lunora/hyperdrive [1.0.0-alpha.173](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.172...@lunora/hyperdrive@1.0.0-alpha.173) (2026-10-14)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.62
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.125
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.177

## @lunora/hyperdrive [1.0.0-alpha.172](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.171...@lunora/hyperdrive@1.0.0-alpha.172) (2026-10-14)


### Dependencies

* **@lunora/sql-store:** upgraded to 1.0.0-alpha.176

## @lunora/hyperdrive [1.0.0-alpha.171](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.170...@lunora/hyperdrive@1.0.0-alpha.171) (2026-10-14)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.54
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.124
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.175

## @lunora/hyperdrive [1.0.0-alpha.170](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.169...@lunora/hyperdrive@1.0.0-alpha.170) (2026-10-13)

### ⚠ BREAKING CHANGES

* **server:** a field name containing a dot now descends into an object column instead of
addressing a literal key with that name.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(server): add table .timestamps() for last-change tracking

Adds `defineTable(...).timestamps({ field? })`, which injects an epoch-millisecond column
(default `updatedAt`) that is stamped on insert and restamped on every update (any patch or
replace, including soft delete and restore) unless the write sets it. It is shorthand for
`v.timestamp().defaultNow().$onUpdateFn(() => Date.now())`. Codegen injects the same column, and
a test pins that the result is identical to declaring it by hand (IR, data model, drizzle schema
and shard output).

A column the author already declares is kept only if it restamps on update; a plain column of
that name, a second `.timestamps()` call, the soft-delete field, and a `field` that is not a
string literal are refused, at runtime and in codegen alike, rather than silently doing nothing
or letting the generated types name a column the runtime never creates.

The return type adds the column to the builder's `Shape`, so a later `.index()` or `.ttl()` can
name it; call `.timestamps()` before them.

Soft delete built its merged row directly and skipped the `$onUpdateFn` recompute, so any
`$onUpdateFn` column went stale on delete. Both the shard and the SQL (D1) engines now run it
there as well.

The generated migration for a `.global()` table now adds a new column as nullable. SQLite
rejects `ADD COLUMN ... NOT NULL` on a table that already has rows and D1 is SQLite, so adding a
required column failed exactly when it mattered; the runtime auto-provisioner already made this
choice. Rows written before the column existed read back without it until their next write.

Not host-backed: this only changes row contents on the existing ctx.db write path, so no
PlatformCapabilities entry is needed.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(server): add explain to describe how a read would run

`ctx.db.<table>.explain(args)` takes the arguments of `findMany` and returns the SQL it compiles
to, the bound parameters, and the database's own plan, one line per step, without running the
read. It answers "does an index serve this filter?" (`SEARCH … USING INDEX by_room` versus
`SCAN`) from the same statement the read would execute, rather than from a lookalike.

Both stores compile the statement through one shared step that `findMany` now also uses, so a plan
cannot describe a different query than the read runs. `explain` subscribes to nothing: a live query
that explains must not become reactive to the table it describes. Relation filters in `where` are
resolved first, which reads the related table. The RLS gate merges the read policy exactly as it
does for `findMany`, and the secure-by-default guard gates it as a table-named read.

Plans come from SQLite's `EXPLAIN QUERY PLAN` on shard tables and D1, and plain `EXPLAIN` on a
Postgres or MySQL `.global()` backend. SQLite, workerd's Durable Object SQLite and a real D1
binding are exercised against the real engine; the Postgres and MySQL path is covered with canned
plan rows only, not a live server.

`explain` becomes a reserved table name, since per-table accessors share a namespace with the
writer's methods. A schema with a table named `explain` must rename it.

The mask gate refuses an `explain` whose filter reaches a masked column, relation predicates
included: resolving one reads the child table and inlines the matching ids into `params`, which
would be the value oracle `findMany` already refuses. `params` also carries RLS-injected values,
so the docs say to keep the output server-side.

Platform mapping: advisory `queryExplain` in PlatformCapabilities, rated native on Cloudflare,
Node and celld. It is carried by no host contract, since it prefixes a statement the engines
already build. Only Cloudflare is verified against its real engines; the Node and celld notes say
what was and was not run.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(server): let orderBy place NULLs first or last

An `orderBy` entry can now be `{ field: { sort: "asc" | "desc", nulls: "first" | "last" } }`
besides the plain direction. Without it, NULLs still sort first ascending and last descending,
and an un-annotated read compiles byte-for-byte as before.

The keyset seek now separates two questions it used to answer with one: which way the value
comparison runs (from the direction) and where the NULL group sorts (from the placement). That
keeps paging correct when a page boundary falls inside the NULL run, for all four direction and
placement combinations. A placement is recorded only on a nullable column and only when it differs
from the default, so a column that never holds NULL never picks up a clause that could cost its
index, and existing cursors keep their meaning.

Each store states the placement its own way: SQLite and D1 add `NULLS FIRST/LAST` when asked,
Postgres always spells it out for nullable keys, and MySQL, which has no such syntax, gets a
leading `(col IS NULL)` sort key.

The object form is validated at runtime, since `orderBy` can arrive as an RPC argument and the
placement ends up in SQL text; it is mapped to fixed literals and anything else is rejected as
VALIDATION_ERROR.

Verified by paging in pages of 2 and 3 over rows with a NULL run and a tie, comparing both the
unpaged and the concatenated paged order with an independently computed reference, on node:sqlite,
workerd's Durable Object SQLite and a real D1 binding. SQLite walks the index for a requested
placement; Postgres and MySQL are covered by the emitted ORDER BY text only, not a live server.

Not host-backed: it only changes the ORDER BY the engines already build, with the same result on
every target, so no PlatformCapabilities entry is needed.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(server): write through a relation with connect, disconnect and set

`insert`, `patch` and `upsert` accept a nested write under a relation's name. For a to-one, `{
author: { connect: userId } }` sets the foreign key from the target and `{ author: { disconnect:
true } }` clears it. For a to-many, `{ posts: { connect: [...], disconnect: [...] } }` points
rows at the parent or releases them, and `{ posts: { set: [...] } }` makes the list complete.

It is composed in the table facade, the way `upsert` is: each target is read with the bound
writer's `get` and each child is written with its `patch`. When the facade is re-bound over the
RLS-wrapped writer, every child write is gated by its own policy, and triggers, validators and
live queries see it as the write it is. Nothing reaches into a store. The engines only publish a
small per-relation descriptor (`relationWrites`, next to `relationEdges`): the key column, the
column it references, whether the key can hold null, and whether both tables share a backend and
shard.

The whole write is one mutation, so a failure partway through rolls back the children already
written. A relation that crosses to a `.global()` table or another shard is refused with
UNPROCESSABLE before anything is written, since a D1 write does not roll back with the Durable
Object and a row on another shard cannot be addressed from this one. `disconnect` and `set` need
a key that can hold null; `v.optional(...)` alone means absent, not null, so they are refused
there rather than writing a null the schema does not describe. A write is capped at 500 rows,
setting a key and its relation together is refused, and `insertMany`, `patchMany` and `replace`
reject a relation write instead of storing it as a column value.

Codegen now emits the foreign-key column into the generated `OneRelation<Target, Field>` type,
so the insert type makes that key optional when the relation supplies it. The type cannot forbid
the key and its relation together or require the key when neither is given; the runtime refuses
the first and the store's own validation catches the second. `relationWrites` becomes a reserved
table name, like the other writer members.

Many-to-many through a join table is not a relation kind yet; plan 489 sets out the design.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* docs(plans): add plan 489 for many-to-many relations through a join table

Nested relation writes stop at one hop because a relation is a single foreign key. This records
the design for a through relation, the open decision between a new relation kind and a write
helper, and the gates for each phase, without implementing it.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(server): validate relation writes first and tighten null placement and explain

Relation writes are now parsed in full before the first row is written, so a malformed or
unsupported request leaves the parent unwritten instead of relying on the mutation's
transaction. An object under a relation name must use connect, disconnect or set; an unknown
operator is a VALIDATION_ERROR rather than a stored column. A relation between `.global()`
tables, or into one, is refused because each write there is its own commit. Children are not
pointed at a parent that has no value for the referenced column, and an upsert whose target
key is supplied by a relation write says so. The to-one and to-many write types are now unions
that reject connect+disconnect and set+connect at compile time, `OneRelation` no longer
defaults its field to `string`, and codegen quotes the foreign-key name. The engine descriptor
field `writable` is renamed `colocated`.

orderBy null placement now treats `v.union(x, v.null())`, `v.any()` and `v.null()` as nullable,
so a requested placement is no longer ignored on them and a `desc` seek no longer drops their
NULL rows. A plain-string direction other than asc/desc is rejected instead of sorting
ascending, and an entry whose value is undefined now throws instead of sorting ascending.

explain: the documentation no longer claims it subscribes to nothing (a relation filter's id
lookup is an ordinary read), the Cloudflare capability note names the Hyperdrive path that is
only checked against canned rows, and a vacuous test is removed.

Plan 489 is brought in line with the plan template.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(server): refuse relation writes through masked keys and test the gaps reviewers named

A relation write copies a value between rows, and the mask middleware reads that value through the
mask. A to-one connect on a masked referenced column, or a masked foreign key, would have stored
the masked form (a null or a hash token) and a disconnect on a masked key would never match. The
mask middleware now marks such a relation refused, and the facade reports it as UNPROCESSABLE.

The server mirror types of explain now return QueryPlan, and static discovery counts a
ctx.db.explain("table") call as a read of that table for the RLS and mask advisors.

New tests: a nested relation write is gated by the child's own update policy; a masked relation is
refused; null placement pages correctly on a real Postgres and a real MySQL (the MySQL half skips
where mysqld cannot be provisioned, as the collation parity suite does).

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* refactor(shard-engine): compose the read predicate in one place

Both compileFindMany functions repeated the same read composition: order
keys, keyset seek, baseWhere AND where, soft-delete scope, relation
predicate resolution, then the seek ANDed in and the limit clamped with
its +1 over-fetch. explain promises the plan it describes is the one
findMany runs, so that order is a contract and needs a single source.

composeReadPredicate in relation-predicates.ts now owns it and is
exported from @lunora/shard-engine. Each dialect keeps only its emit
step (text fragments in shard-engine, drizzle SQL in sql-store). No
behaviour change: the composition order, the cursor decode before the
relation await, and the resolver options are unchanged.

The new export changes the shard-engine public API snapshot.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* refactor(server): require explain on the writer interfaces

explain was optional on DatabaseWriterLike and on the facade, mask and rls writer
interfaces, and each consumer threw an 'unsupported' error when it was missing.
Every real writer implements it (the shard engine, sql-store which backs D1,
node and Hyperdrive, and the generated global stub), so the optionality only
let test fakes skip it.

Make it required, delete the four fallback branches, drop the optional calls
in the tests, give the fake writers an explain, remove the test that asserted
the refusal, and drop the platform doc sentence that described it.
* **server:** a custom writer passed where DatabaseWriterLike or FacadeWriterLike
is expected must now provide explain. The built-in writers already do.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* refactor(sql-store): one ORDER BY term builder for NULL placement

orderTermsFor replaces nullsPlacement and mysqlNullsKey. One switch over
the dialect name builds each key's terms, and the rank-page ORDER BY goes
through it too. The NULLS FIRST/LAST suffix is now exported from
shard-engine as nullsOrderSuffix, so the keyset reader and the store share
one spelling. Generated SQL text is unchanged.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* test(shard-engine): run null placement paging in the conformance suite

The paging case (four placements, pages of three across a NULL run, checked
against an independent reference sort) moves into the engine conformance
suite. That suite runs on the node host and on the Durable Object host under
workerd, so one case now covers both, and the two copies it replaces are
removed.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* test(sql-store): share the NULL placement fixture and the D1 helpers

The NULL placement rows, expected order and paging loop were copied into the
node and D1 suites. They now live in one runtime-neutral helper that both
import. The placement cases move out of the 3k-line ctx-db test into their own
file, and the hostile-placement case goes: normalizeOrderKeys validates
placements and is covered in shard-engine.

The D1 dialect, exec and column helpers copied across five workerd suites move
to workerd/_helpers/d1.ts. The two FTS suites take d1FtsDialect. The node
SQLite harness moves to _helpers/sqlite.ts so the placement file can use it.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* chore(server): regenerate api snapshots for required explain and the shared read composer
* **server:** `explain` is required on the writer interfaces (`DatabaseWriterLike`,
`FacadeWriterLike` and the RLS and mask writer mirrors); a custom writer must implement it.
`@lunora/shard-engine` also exports `composeReadPredicate` and `nullsOrderSuffix`.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(server): hold a declared timestamps column to the contract and run the new MySQL suite in CI

`.timestamps()` kept any declared column that had an `$onUpdateFn`. It now also requires a
`v.timestamp()` with an insert default, so a column that is not epoch milliseconds, or that
nothing stamps on insert, is refused by the runtime builder and by codegen alike. Codegen also
refuses `.timestamps(options)` and `.softDelete(options)` when the options are not an object
literal, instead of silently using the default field name.

The MySQL integration job asserts that its run step names every suite using the MySQL harness;
the null placement paging suite is added to that list and to the run step.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(server): gate relation-only patches by the parent's update policy

A patch that only changed relations wrote no parent row, so the parent's
update policy was never consulted. A caller who could read a parent but
not update it could still attach or release its children, with each child
gated only by its own policy.

The parent is now checked before any child is written, through a new
optional writer method, assertPatchAllowed. The RLS wrapper implements it
by running the update gate with an empty patch, so no row, timestamp,
version, trigger or CDC entry changes. The parent is still read first, so
a missing or unreadable parent is still NOT_FOUND.

Callers see two new outcomes on relation-only patches. A parent the caller
cannot update is refused with FORBIDDEN where it used to succeed. A parent
whose update policy uses a relation predicate is refused with
RELATION_PREDICATE_UNSUPPORTED, as a direct patch of that row already is.

assertPatchAllowed is also a reserved table name, like every
DatabaseWriterLike member, so a table of that name is rejected at codegen.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(sql-store): read and search dotted JSON paths on postgres and mysql

A dotted field path into an object column (where, orderBy, index where, contains) was refused
with NOT_IMPLEMENTED on every .global() backend except SQLite. Postgres now reads it with ->
steps over jsonb and MySQL with JSON_EXTRACT, both guarded so text that is not JSON reads as
NULL, as it does on SQLite. A JSON null leaf reads as NULL. A path value is bound as JSON, so 30
never equals "30" and true never equals 1. A list of path values is sent as one JSON array
parameter, since a literal list past the wire protocol's parameter count matched nothing. The
MySQL NULL-placement term resolves its field the same way as the sort term.

contains runs over the leaf's own text: #>> '{}' on Postgres and JSON_UNQUOTE on MySQL, with
the term taken the same way, as a substring search (strpos, LOCATE) rather than LIKE, so % and _
match themselves. Case follows each engine's column rule: both are case-sensitive, unlike
SQLite's ASCII-insensitive instr. A number leaf is searched by its digits; a boolean leaf is 1
or 0 on SQLite and true or false on Postgres and MySQL; an object or array leaf by its JSON
text, which SQLite and Postgres space differently.

A range over a path whose values mix types returns different rows on SQLite, Postgres and
MySQL, since each engine orders mixed types its own way. That is documented rather than
papered over.

Postgres 16 or later is required, for pg_input_is_valid.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* chore(server): regenerate api snapshots for the writer's assertPatchAllowed
* **server:** a relation-only patch now fails with FORBIDDEN when the caller may not update the
parent row, and `assertPatchAllowed` is a reserved table name.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* feat(sql-store): backfill a required field added to a populated global table

A field added to a `.global()` table is created nullable, because SQLite, D1, Postgres and MySQL
reject `ADD COLUMN ... NOT NULL` on a populated table. The validator still treats the field as
required, so the rows that predate it read NULL and a later patch of one of them failed
validation on a column nobody touched.

When the runtime adds a required column that declares a default (`.default(v)`,
`.defaultNow()`, `.$defaultFn(fn)`), it now writes that default, evaluated once, into every row
that has no value. That includes the `updatedAt` column `.timestamps()` adds. A column that may
hold null needs nothing. A required column with no default has no value to invent: its rows keep
reading NULL and one warning per isolate names the column.

`migrate generate` marks an added required column the same way: the ALTER is followed by a
comment saying rows read NULL and giving the UPDATE to run. The snapshot records no default
value, so that value is left to the author.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(sql-store): keep the required-field backfill from sharing or losing values

A per-row `$defaultFn` on a unique column is no longer written as one value into
every existing row; it is reported like a column with no default. A backfill
that fails after its ALTER now drops the column again, so the next provisioning
pass retries the add instead of seeing the column as done and leaving rows NULL.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(shard-engine): bracket a range over a JSON path to the operand's type

A range (`gt`/`gte`/`lt`/`lte`) over a dotted path whose leaves mix JSON types returned
different rows per engine: SQLite put every text above every number, Postgres and MySQL
the other way round, and Postgres matched booleans and arrays too. The range is now ANDed
with a type test on the leaf, so `gt: 5` matches number leaves above 5 and nothing else on
the Durable Object store, SQLite/D1, Postgres and MySQL, and in the in-memory rls
evaluator. An operand that is none of number, string or boolean matches nothing.

The keyset seek opts out through `FieldOperators.crossType`: it continues an ORDER BY that
sorts every type together, so bracketing it would make the rows of other types unreachable
on page two.
* **server:** a range over a path no longer matches leaves of a different JSON type than
its operand (on SQLite, `gt: 5` used to match every text leaf).

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(shard-engine): address review of the path range bracket and the backfill

Range bracketing:
- the rls evaluator now follows the same rule as the SQL stores for booleans and bigints; the
  rule (`rangeOperandType`) and the SQLite type names live once in shared/json-field-path
- the keyset seek opts out through an internal symbol (`SEEK_RANGE`) instead of a public
  `crossType` operator key, which turned `{ crossType: true }` into a silent match-all
- `rangeTypeGuard` is required, and the DO strategies extend one `doWhereSqlStrategy` root
- the DO guard reads the path literal directly instead of rewriting `json_extract(` by regex
- a path comparison now counts the extra bound path parameters toward the D1 placeholder budget
- one mixed-type dataset is shared by the shard-engine, sql-store, hyperdrive and server tests

Required-column backfill:
- a column under any unique constraint (`.unique()` or any unique index, composite too) is no
  longer backfilled, whatever its default, as one value in every row failed the index build on
  every provisioning pass
- a failing backfill statement is reported with the UPDATE to run instead of dropping the
  column, which looped a persistent failure and could discard a concurrent request's writes

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* test(server): give the rls strategy literal a range type guard

WhereSqlStrategy.rangeTypeGuard is required now; the empty-shapes test built a strategy without it,
which only the CI type check caught because the local tsc ran against a stale shard-engine dist.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

### Features

* **server:** timestamps, atomic operators, JSON paths, explain, null placement and relation writes ([#1144](https://github.com/anolilab/lunora/issues/1144)) ([6122a22](https://github.com/anolilab/lunora/commit/6122a22bdf64905f1a3c005c8b24c005838412d5))


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.61
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.123
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.174

## @lunora/hyperdrive [1.0.0-alpha.169](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.168...@lunora/hyperdrive@1.0.0-alpha.169) (2026-10-12)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.53
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.122
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.173

## @lunora/hyperdrive [1.0.0-alpha.168](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.167...@lunora/hyperdrive@1.0.0-alpha.168) (2026-10-12)

### Bug Fixes

* **ratelimit:** make the D1-backed consume atomic with ctx.db.patchIf ([#1133](https://github.com/anolilab/lunora/issues/1133)) ([e137141](https://github.com/anolilab/lunora/commit/e137141443492eca6a7485341f4e6f8486864089))


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.60
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.121
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.172

## @lunora/hyperdrive [1.0.0-alpha.167](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.166...@lunora/hyperdrive@1.0.0-alpha.167) (2026-10-12)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.59
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.120
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.171

## @lunora/hyperdrive [1.0.0-alpha.166](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.165...@lunora/hyperdrive@1.0.0-alpha.166) (2026-10-08)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.58
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.119
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.170

## @lunora/hyperdrive [1.0.0-alpha.165](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.164...@lunora/hyperdrive@1.0.0-alpha.165) (2026-10-08)

### Bug Fixes

* **notify:** errors range, per-message urgency, channel secrets, SW hang ([#1043](https://github.com/anolilab/lunora/issues/1043)) ([f0e6b1c](https://github.com/anolilab/lunora/commit/f0e6b1cea73d9f5f05b793a1ebf79306e159c148))

### Documentation

* **cli:** refresh agent skills and compile-check their examples ([#1035](https://github.com/anolilab/lunora/issues/1035)) ([ad2d4c8](https://github.com/anolilab/lunora/commit/ad2d4c8052509ef45f3cdb78eddf40523333e5c7))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.52
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.118
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.169

## @lunora/hyperdrive [1.0.0-alpha.164](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.163...@lunora/hyperdrive@1.0.0-alpha.164) (2026-10-06)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.57
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.116
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.168

## @lunora/hyperdrive [1.0.0-alpha.163](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.162...@lunora/hyperdrive@1.0.0-alpha.163) (2026-10-06)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.115
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.167

## @lunora/hyperdrive [1.0.0-alpha.162](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.161...@lunora/hyperdrive@1.0.0-alpha.162) (2026-10-06)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.114
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.166

## @lunora/hyperdrive [1.0.0-alpha.161](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.160...@lunora/hyperdrive@1.0.0-alpha.161) (2026-10-05)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.112
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.164
* **drizzle-orm:** ^0.45.2 → ^0.45.3

## @lunora/hyperdrive [1.0.0-alpha.160](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.159...@lunora/hyperdrive@1.0.0-alpha.160) (2026-10-03)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.55
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.111
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.163

## @lunora/hyperdrive [1.0.0-alpha.159](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.158...@lunora/hyperdrive@1.0.0-alpha.159) (2026-10-03)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.54
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.110
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.162

## @lunora/hyperdrive [1.0.0-alpha.158](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.157...@lunora/hyperdrive@1.0.0-alpha.158) (2026-10-03)

### Features

* **observability:** instrument ctx.sql with database telemetry ([#944](https://github.com/anolilab/lunora/issues/944)) ([2fd04d0](https://github.com/anolilab/lunora/commit/2fd04d07bbbb458d64e501f02cd353f79888aa3a)), closes [#private](https://github.com/anolilab/lunora/issues/private) [#private](https://github.com/anolilab/lunora/issues/private)

## @lunora/hyperdrive [1.0.0-alpha.157](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.156...@lunora/hyperdrive@1.0.0-alpha.157) (2026-10-03)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.50
* **@lunora/platform:** upgraded to 1.0.0-alpha.52
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.108
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.161

## @lunora/hyperdrive [1.0.0-alpha.156](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.155...@lunora/hyperdrive@1.0.0-alpha.156) (2026-10-03)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.51
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.107
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.160

## @lunora/hyperdrive [1.0.0-alpha.155](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.154...@lunora/hyperdrive@1.0.0-alpha.155) (2026-10-02)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.49
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.105
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.158

## @lunora/hyperdrive [1.0.0-alpha.154](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.153...@lunora/hyperdrive@1.0.0-alpha.154) (2026-10-02)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.48
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.104
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.157

## @lunora/hyperdrive [1.0.0-alpha.153](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.152...@lunora/hyperdrive@1.0.0-alpha.153) (2026-10-01)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.47
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.103
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.156

## @lunora/hyperdrive [1.0.0-alpha.152](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.151...@lunora/hyperdrive@1.0.0-alpha.152) (2026-09-30)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.48
* **@lunora/platform:** upgraded to 1.0.0-alpha.46
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.102
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.155

## @lunora/hyperdrive [1.0.0-alpha.151](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.150...@lunora/hyperdrive@1.0.0-alpha.151) (2026-09-30)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.45
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.101
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.154

## @lunora/hyperdrive [1.0.0-alpha.150](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.149...@lunora/hyperdrive@1.0.0-alpha.150) (2026-09-30)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.44
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.100
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.153

## @lunora/hyperdrive [1.0.0-alpha.149](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.148...@lunora/hyperdrive@1.0.0-alpha.149) (2026-09-29)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.43
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.99
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.152

## @lunora/hyperdrive [1.0.0-alpha.148](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.147...@lunora/hyperdrive@1.0.0-alpha.148) (2026-09-29)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.98
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.151

## @lunora/hyperdrive [1.0.0-alpha.147](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.146...@lunora/hyperdrive@1.0.0-alpha.147) (2026-09-28)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.42
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.97
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.150

## @lunora/hyperdrive [1.0.0-alpha.146](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.145...@lunora/hyperdrive@1.0.0-alpha.146) (2026-09-28)

### Bug Fixes

* **sql-store:** hold the global cdc poll cursor below late commits ([#903](https://github.com/anolilab/lunora/issues/903)) ([d118920](https://github.com/anolilab/lunora/commit/d118920b33d5ddb9a760b9eda2a46d2880a8f40e))


### Dependencies

* **@lunora/sql-store:** upgraded to 1.0.0-alpha.149

## @lunora/hyperdrive [1.0.0-alpha.145](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.144...@lunora/hyperdrive@1.0.0-alpha.145) (2026-09-27)

### Tests

* **hyperdrive:** drop unused exports from the test helpers ([#886](https://github.com/anolilab/lunora/issues/886)) ([cbf3857](https://github.com/anolilab/lunora/commit/cbf3857c98fc9325727a458946c9cf649545bfd2))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.96
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.148

## @lunora/hyperdrive [1.0.0-alpha.144](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.143...@lunora/hyperdrive@1.0.0-alpha.144) (2026-09-27)

### Bug Fixes

* **sql-store:** make .global() values and D1 migrations behave alike on every engine ([#879](https://github.com/anolilab/lunora/issues/879)) ([119c979](https://github.com/anolilab/lunora/commit/119c9792baec2b2772d971d219d65c7e699d04b9))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.46
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.95
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.147

## @lunora/hyperdrive [1.0.0-alpha.143](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.142...@lunora/hyperdrive@1.0.0-alpha.143) (2026-09-27)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.45
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.94
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.146

## @lunora/hyperdrive [1.0.0-alpha.142](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.141...@lunora/hyperdrive@1.0.0-alpha.142) (2026-09-26)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.41
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.92
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.145

## @lunora/hyperdrive [1.0.0-alpha.141](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.140...@lunora/hyperdrive@1.0.0-alpha.141) (2026-09-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.44
* **@lunora/platform:** upgraded to 1.0.0-alpha.40
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.91
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.144

## @lunora/hyperdrive [1.0.0-alpha.140](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.139...@lunora/hyperdrive@1.0.0-alpha.140) (2026-09-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.43
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.89
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.143

## @lunora/hyperdrive [1.0.0-alpha.139](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.138...@lunora/hyperdrive@1.0.0-alpha.139) (2026-09-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.42
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.88
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.142

## @lunora/hyperdrive [1.0.0-alpha.138](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.137...@lunora/hyperdrive@1.0.0-alpha.138) (2026-09-25)

### Bug Fixes

* **sql-store:** push rls policies into global search SQL; fix mid-iteration reorder ([#828](https://github.com/anolilab/lunora/issues/828)) ([3256c91](https://github.com/anolilab/lunora/commit/3256c911d6efbd1937935afafb4ca770be12b830))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.86
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.140

## @lunora/hyperdrive [1.0.0-alpha.137](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.136...@lunora/hyperdrive@1.0.0-alpha.137) (2026-09-25)

### Bug Fixes

* **sql-store:** guard native search writes and purges ([#827](https://github.com/anolilab/lunora/issues/827)) ([c1f4a2d](https://github.com/anolilab/lunora/commit/c1f4a2df34052eec74ce20eb381df3a957e66cfb))


### Dependencies

* **@lunora/sql-store:** upgraded to 1.0.0-alpha.139

## @lunora/hyperdrive [1.0.0-alpha.136](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.135...@lunora/hyperdrive@1.0.0-alpha.136) (2026-09-25)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.38
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.85
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.138

## @lunora/hyperdrive [1.0.0-alpha.135](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.134...@lunora/hyperdrive@1.0.0-alpha.135) (2026-09-25)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.84
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.137

## @lunora/hyperdrive [1.0.0-alpha.134](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.133...@lunora/hyperdrive@1.0.0-alpha.134) (2026-09-25)

### Bug Fixes

* **sql-store:** key inverted search rows and guard live writes ([#821](https://github.com/anolilab/lunora/issues/821)) ([a7c5696](https://github.com/anolilab/lunora/commit/a7c56969395be8df799afd2b0de90fe341b7170c))


### Dependencies

* **@lunora/sql-store:** upgraded to 1.0.0-alpha.136

## @lunora/hyperdrive [1.0.0-alpha.133](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.132...@lunora/hyperdrive@1.0.0-alpha.133) (2026-09-25)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.37
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.83
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.135

## @lunora/hyperdrive [1.0.0-alpha.132](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.131...@lunora/hyperdrive@1.0.0-alpha.132) (2026-09-25)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.36
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.82
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.134

## @lunora/hyperdrive [1.0.0-alpha.131](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.130...@lunora/hyperdrive@1.0.0-alpha.131) (2026-09-25)

### Bug Fixes

* **search:** key fts5 companions by a rowid map and guard backfills ([#819](https://github.com/anolilab/lunora/issues/819)) ([8d57122](https://github.com/anolilab/lunora/commit/8d5712261cb2d5dc051b7db0f061c376fb995304))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.81
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.133

## @lunora/hyperdrive [1.0.0-alpha.130](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.129...@lunora/hyperdrive@1.0.0-alpha.130) (2026-09-25)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.34
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.80
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.132

## @lunora/hyperdrive [1.0.0-alpha.129](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.128...@lunora/hyperdrive@1.0.0-alpha.129) (2026-09-24)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.41
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.79
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.131

## @lunora/hyperdrive [1.0.0-alpha.128](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.127...@lunora/hyperdrive@1.0.0-alpha.128) (2026-09-24)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.40
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.78
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.130

## @lunora/hyperdrive [1.0.0-alpha.127](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.126...@lunora/hyperdrive@1.0.0-alpha.127) (2026-09-23)


### Dependencies

* **@lunora/sql-store:** upgraded to 1.0.0-alpha.129

## @lunora/hyperdrive [1.0.0-alpha.126](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.125...@lunora/hyperdrive@1.0.0-alpha.126) (2026-09-23)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.33
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.77
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.128

## @lunora/hyperdrive [1.0.0-alpha.125](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.124...@lunora/hyperdrive@1.0.0-alpha.125) (2026-09-23)

### Bug Fixes

* **registry:** match the postgres stub to the driver it stands in for ([#790](https://github.com/anolilab/lunora/issues/790)) ([f3d4397](https://github.com/anolilab/lunora/commit/f3d439763f55e151f7b47b7f0b916100094b9c3e))

## @lunora/hyperdrive [1.0.0-alpha.124](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.123...@lunora/hyperdrive@1.0.0-alpha.124) (2026-09-23)

### Bug Fixes

* **codegen:** reach the source client, the shape thunk and hidden return types ([#781](https://github.com/anolilab/lunora/issues/781)) ([3014b0d](https://github.com/anolilab/lunora/commit/3014b0dbb9f8601d4a95d15c62ca6c1b23eef46e))

## @lunora/hyperdrive [1.0.0-alpha.123](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.122...@lunora/hyperdrive@1.0.0-alpha.123) (2026-09-22)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.75
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.126

## @lunora/hyperdrive [1.0.0-alpha.122](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.121...@lunora/hyperdrive@1.0.0-alpha.122) (2026-09-21)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.74
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.125

## @lunora/hyperdrive [1.0.0-alpha.121](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.120...@lunora/hyperdrive@1.0.0-alpha.121) (2026-09-19)

### ⚠ BREAKING CHANGES

* **hyperdrive:** `Mysql2Like.execute`'s second parameter is `unknown`. An
implementor that reads the argument must narrow it first; the two doubles in this
package now do.


Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

Co-authored-by: Claude Opus 5 <noreply@anthropic.com>

### Bug Fixes

* **hyperdrive:** let Mysql2Like accept a real connection ([#754](https://github.com/anolilab/lunora/issues/754)) ([fadb269](https://github.com/anolilab/lunora/commit/fadb269f3e8af23559f131e5ece944b281caef61))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.73
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.124

## @lunora/hyperdrive [1.0.0-alpha.120](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.119...@lunora/hyperdrive@1.0.0-alpha.120) (2026-09-13)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.39
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.72
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.123

## @lunora/hyperdrive [1.0.0-alpha.119](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.118...@lunora/hyperdrive@1.0.0-alpha.119) (2026-09-13)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.38
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.71
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.122

## @lunora/hyperdrive [1.0.0-alpha.118](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.117...@lunora/hyperdrive@1.0.0-alpha.118) (2026-09-13)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.37
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.70
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.121

## @lunora/hyperdrive [1.0.0-alpha.117](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.116...@lunora/hyperdrive@1.0.0-alpha.117) (2026-09-12)

### ⚠ BREAKING CHANGES

* `NodePgLike`, `PostgresJsLike` and `Mysql2Like` declare their
members with method syntax and an explicit `this: void`. An implementation that
assigned a bare arrow property still satisfies them; code that aliased the
member type keeps working.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

### Bug Fixes

* unbreak the first five minutes of a new project ([#746](https://github.com/anolilab/lunora/issues/746)) ([9915245](https://github.com/anolilab/lunora/commit/9915245c32e6891f098ebece5a3243f5fa5d3c5d))

## @lunora/hyperdrive [1.0.0-alpha.116](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.115...@lunora/hyperdrive@1.0.0-alpha.116) (2026-09-12)

### Documentation

* align package docs with the shipped api ([#706](https://github.com/anolilab/lunora/issues/706)) ([40c24b7](https://github.com/anolilab/lunora/commit/40c24b7218d1326ced4d73c8961c6e339d89f562))
* **hyperdrive:** show the real ctx.sql wiring ([#707](https://github.com/anolilab/lunora/issues/707)) ([caab3fb](https://github.com/anolilab/lunora/commit/caab3fbb6aa629b360267be5c38ba016439581df))


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.31
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.66
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.118

## @lunora/hyperdrive [1.0.0-alpha.115](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.114...@lunora/hyperdrive@1.0.0-alpha.115) (2026-09-12)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.36
* **@lunora/platform:** upgraded to 1.0.0-alpha.30
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.64
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.116

## @lunora/hyperdrive [1.0.0-alpha.114](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.113...@lunora/hyperdrive@1.0.0-alpha.114) (2026-09-10)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.29
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.63
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.115

## @lunora/hyperdrive [1.0.0-alpha.113](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.112...@lunora/hyperdrive@1.0.0-alpha.113) (2026-09-08)

### Bug Fixes

* the five alpha.238 field reports — auth inserts, invite-only, .vectors(), findUnique ([#671](https://github.com/anolilab/lunora/issues/671)) ([34677ef](https://github.com/anolilab/lunora/commit/34677ef5661a487340319de66bd37feaa73e7d71))


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.28
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.62
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.114

## @lunora/hyperdrive [1.0.0-alpha.112](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.111...@lunora/hyperdrive@1.0.0-alpha.112) (2026-09-07)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.61
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.113

## @lunora/hyperdrive [1.0.0-alpha.111](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.110...@lunora/hyperdrive@1.0.0-alpha.111) (2026-09-07)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.35
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.60
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.112

## @lunora/hyperdrive [1.0.0-alpha.110](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.109...@lunora/hyperdrive@1.0.0-alpha.110) (2026-09-06)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.33
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.58
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.111

## @lunora/hyperdrive [1.0.0-alpha.109](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.108...@lunora/hyperdrive@1.0.0-alpha.109) (2026-09-05)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.27
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.57
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.110

## @lunora/hyperdrive [1.0.0-alpha.108](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.107...@lunora/hyperdrive@1.0.0-alpha.108) (2026-09-05)

### ⚠ BREAKING CHANGES

* **data:** `LocalMirror`'s `onChange` callback receives a `"diff" | "clear"`
reason argument. A zero-argument callback is unaffected.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(replica): let a replay reach the log's own readers

`events()` promises to yield every entry "continuing with every future
applyEvent / replayFromLog call", but it streams off `state-changed` and
`replayFromLog` emitted only `replay-error`/`ready`. Its phase-1 catch-up loop
exits once, so every entry a replay appended was invisible to a generator
already running. Each replayed entry now emits `state-changed`, the same
notification `applyEvent` emits for the same reason.

The same append also dropped the source entry's `timestamp`, so `EventLog#append`
stamped `Date.now()` and a replay rewrote history to the moment it ran — forty
lines below `applyEvent`, which pins the timestamp deliberately (REPLICA-07) so a
timestamp-dependent reducer stays reproducible. It is pinned on both paths now.

`EventLog#append` discarded an `InputEvent`'s own required `timestamp` the same
way, while `commitAll` has always preserved it; and `getFrom(fromSeq, 0)`
returned `{ entries: [], hasMore: true }`, which spins a paginating caller on a
page it can never advance past — `limit` is now validated like `maxEntries` and
`truncateBelow`'s floor.

Also corrects `TableDiff.id`'s docblock: it describes a `deriveInsertId`
derivation `apply-diff.ts` deliberately no longer does (hashing the diff id into
a row key is what grew the mirror by a row a second).

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(shard-engine): page and rank past a NULL sort column

A rank sort column genuinely holds NULL — `syncRankIndexEntry` writes
`record[field] ?? null`, so a document simply missing the field is a NULL in
`__sort_k<i>__` — and `col > NULL` / `col < NULL` are both UNKNOWN. The
lexicographic seek used NULL-safe `IS` for the prefix equalities but a bare
comparator at the pivot, so:

- the `rankPage` that first reached the NULL group came back EMPTY, with
  `isDone: false` on the page before it, and pagination stopped there; and
- `rank()` returned a confident position counted against a partial set, next to
  a correct total.

Four sites had the same shape (the DO writer's seek and its `countRankBefore`,
and the SQL store's twins of both). All four now go through one
`rankPivotConditionSql`, which is the treatment `pivotCondition` already applies
to the row-store's keyset seek: a NULL pivot resolves to "every non-null row" or
"no row" depending on which side is sought, and a non-null pivot picks up the
NULL group with an `IS NULL` arm when the ordering puts it there. A branch that
cannot match is dropped rather than emitted as an always-false disjunct.

The SQL store's rank `ORDER BY` also named no NULL placement, so on Postgres
(NULLS LAST ascending) the NULL group sat opposite where the seek assumes it is.
It now states the placement for the sort columns the way `compileOrderBySql`
already does for every other read.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(sql-store): round-trip a scalar in an untyped column

`v.any()`, `v.union()` and `v.from()` all store as TEXT — SQLite affinity TEXT,
Postgres TEXT, MySQL LONGTEXT — and `sqliteEncode` keys off the runtime type, so
a number or boolean written to one was COERCED by the engine on the way in: 42
landed as the text `42.0`, `true` (encoded 1) as `1.0`. The decode had no
declared type to reverse that with, so the caller read back a string. The
codec's own docblock claimed a scalar member "round-trips through SQLite's
native column type"; it cannot, and the unit test that pinned the claim called
`sqliteDecode` with a JS value that had never been bound to a column.

`sqliteEncode` now takes the column's kind and writes a number or boolean in
those three kinds in the marked, self-describing form the composites already
use, which `sqliteDecode` reverses by the marker alone. Strings, bigints and
composites keep the storage form they had: the WHERE path binds through the same
function without a kind, and changing them would stop existing equality filters
matching. Equality on an untyped numeric column did not match before this either
(a stored `42.0` never equalled a bound `42`), so nothing regresses.

The kind reaches the encoder only where the caller knows which column it is
filling — insert, upsert's soft-delete update, patch, replace — through
`serializeDocumentColumn`. `serializeColumnValue` stays kind-blind because it
also binds every WHERE comparison and the rank companion's sort keys, where both
sides of a comparison have to agree byte for byte.

The regression test writes and reads through a real column; asserting on
`sqliteDecode` alone is what let this ship.

`api-snapshots/sql-store.api.md` records this widening together with the
`SqlDialect.columnType` one from the MySQL `.unique()` fix that follows, so the
snapshot lands with that commit rather than being written twice.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(hyperdrive): index a .unique() column whole on mysql

InnoDB cannot index a LONGTEXT without a key prefix, `indexKeyPrefix` supplies
191, and the synthesized `.unique()` index went through the same `indexRef` as
every other index — so the constraint enforced uniqueness of the first 191
CHARACTERS. Two distinct 200-character values sharing that prefix raised
ER_DUP_ENTRY, which `mapWriteError` surfaced as "unique constraint violation":
a rejected write with a correct-looking error, on MySQL only, where D1 and
Postgres both accept it.

A `.unique()` character column is now declared `VARCHAR(768)` (768 × 4 bytes
under utf8mb4 is exactly InnoDB's 3072-byte single-column key limit), bytes
`VARBINARY(768)`, and the synthesized index takes no prefix. A value past the
bound is a loud write error rather than a wrong conflict. The numeric kinds and
bigint's `VARCHAR(64)` key were already indexable whole and are unchanged, as
are SQLite and Postgres, which index text of any length.

Pre-existing MySQL tables keep the type they were created with — the same caveat
the column collation carries, and for the same reason: `CREATE TABLE IF NOT
EXISTS` does not reshape one. Converting is
`ALTER TABLE <t> MODIFY <col> VARCHAR(768) COLLATE utf8mb4_0900_bin`.
* **data:** `SqlDialect.columnType` takes an optional second argument
`{ unique?: boolean }`. A dialect implementing the one-argument signature still
satisfies it.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* security(hyperdrive): reject a vector filter shape json cannot represent

The containment-filter guard exists because a filter this store cannot honour
must be an ERROR rather than a silent drop, and its own docblock names the case
it then failed to catch. The walk recursed through `Object.entries`, which is
`[]` for a `Map`, a `Set`, a `Date` or a class instance — so it inspected
nothing and rejected nothing, while `JSON.stringify` turned the value into `{}`.
`metadata @> '{"tenant":{}}'::jsonb` is satisfied by every row that has metadata
at all: a filter that fails OPEN, across tenants.

At the top level it was worse. `Object.keys(someMap).length` is 0, so the
`length > 0` gates skipped both the guard and the containment clause, and the
query went out with no filter on it whatsoever.

Both are now rejected by prototype — the only test that can see a shape whose
own enumerable entries are not its contents — and the guard runs on any filter
that is present rather than on one with countable keys.
* **data:** a `Date` in a metadata filter is now rejected along with `Map`,
`Set` and class instances. Pre-compute it into an equality-shaped metadata field.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* security(d1): decode a studio table as global only when it is

The database browser branched on `schema.tables[table] !== undefined` — whether
the schema declares that NAME — with no `shardMode` check, in six places. But
only a `.global()` table lives in D1, so a same-named `.shardBy()`/root table
describes a Durable Object's storage, not the D1 table being read. A schema
declaring a shard-local `user` alongside better-auth's D1 `user` sent every read
of the D1 table down the schema branch: it was decoded as a `.global()` row, so
the `password|secret|token|hash|salt|credential` redaction never ran, and the
same wrong branch simultaneously disabled the two guards that exist BECAUSE
redaction is imperfect — the eq-filter equality oracle and the facet's masked
bucket. Every site now goes through one `globalTableDefinition`, the test the
admin export/import path already applies.

Two ordering defects in the same reader:

- the page read was `LIMIT ? OFFSET ?` with no ORDER BY, so which rows a page
  contains was up to the plan and two identical requests could disagree — a row
  could appear on two pages or on none. It now orders by the table's `id` (every
  `.global()` table has a TEXT primary key), or `rowid` for an external table
  without one. The shard browser keyset-paginates for the same reason.
- the facet's `ORDER BY count DESC` had no tiebreaker, so which equally-frequent
  values land in the top-N — and whether the result reports `truncated` — was
  planner-dependent. It now breaks ties on the value.

Also corrects the D1 dialect's docblock, which described `bigint` as "serialized
as a decimal string" where the shared encoder writes the order-preserving
40-character key. Both sibling dialects describe it correctly, and this module is
what the `lunora migrate generate` emitter reads for the physical column form.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* test(shard-engine): give the wide-where case more than one condition

`Object.fromEntries(Array.from({ length: 200 }, () => ["title", "kept"]))` is
`{ title: "kept" }` — an object literal holds each key once. The only
behavioural case in the expression-depth-cap suite therefore ran ONE condition
while claiming 200, and passed identically with `compileWhereSql`'s halving-pair
nesting deleted.

It now builds distinct fields. 90 of them, not 200, because the two caps meet
here: one equality binds one parameter and the bound-parameter ceiling the suite
above pins is 100, so a genuinely-200-term `where` is rejected before it can be
executed at all. The structural `widestChain` assertions still cover the full
200 — those were never vacuous, and they are what discriminates against an
un-nested implementation; a flat 90-term AND is well under stock SQLite's
expression-depth limit, so this case cannot.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(d1): teach the migration lexer sqlite's other identifier quotings

The single-statement check models `'…'`, `"…"`, `--` and `/* */`, but not
SQLite's `[…]` or `` `…` `` — both of which it accepts for MS-Access and MySQL
compatibility. A `;` inside either read as the statement terminator, so a
perfectly valid migration was rejected with "contains more than one SQL
statement". Bracket quoting has no escape (it ends at the first `]`); backtick
doubles to escape, like the other two.

Two adjacent inconsistencies in the same class:

- `buildMysqlExec.all` returned mysql2's result verbatim, where mysql2 hands
  back a `ResultSetHeader` rather than a row array for a statement that returns
  no rows. The sibling `fromMysql2` normalises that to `[]`; two adapters over
  one driver disagreeing about the same shape is how a caller ends up indexing
  into a non-array. Unreachable today.
- `advanceClientWatermark`'s module docblock said the watermark advances "in the
  same transaction" as the writes, while the function's own docblock forty lines
  down says it is NOT atomic with them. Both paths exist (`shard-do.ts`); the
  module doc was the over-broad one and now names which is which.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(sql-store,d1,replica): close the review gaps in the round-26 data fixes

Five review findings, each verified against the code before it was acted on.

A UNIQUE index declared in `definition.indexes` never got the treatment a
`.unique()` column got. `indexRef` consulted only the validator's own flag, so a
declared unique index on a plain text field kept `LONGTEXT` and a `(191)` key
prefix — enforcing uniqueness of the first 191 characters, which is the same
false `ER_DUP_ENTRY` the column flag was fixed for, reachable through the other
producer. Both producers now feed one `fullValueIndexedFields` set that decides
the column type and the prefix together.

A COMPOSITE unique index cannot be handled that way: InnoDB caps a key at 3072
bytes, so bounding two columns to 768 characters each overflows it. Those are now
refused at migration time rather than silently prefixed, because a prefixed
composite UNIQUE constrains something other than what was declared.

The studio page reader chose its ORDER BY column with a test that conflated the
two table kinds. `resolveColumns` returns DISPLAY names for a `.global()` table
(`_id`, whose physical column is `id`) and PHYSICAL names for an external one, so
an external table carrying a literal `_id` column ordered by an `id` it does not
have. External tables are asked for their own primary key instead, which also
covers `WITHOUT ROWID` — those have no `rowid` to fall back on.

`subscribeToMirror` could lose a clear. `applyDiff` fans out to every `onChange`
listener, and one of them may call `clearData()` while this listener is mid-frame;
the assignment at the end of the callback then restored the map the clear had just
reset, so the next identical frame reported no changes over an emptied table. The
frame now captures a clear generation and publishes only if it still holds.

Two docblocks corrected: `mergeDiffs` promised that distinct child sequences mint
distinct ids, which an optional `id`, a shared `timestamp` fallback and a 64-bit
digest all defeat; and the watermark contract cited
`commitMutationBookkeeping(…, { strict })`, which takes no such argument — it
calls `advanceClientMutationWatermark({ strict: true })`. Also dropped an
edit-history sentence that described a previous wording rather than the contract.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

### Bug Fixes

* **data:** stop the mirror, rank pagination and three adapters returning wrong answers ([#604](https://github.com/anolilab/lunora/issues/604)) ([fb4a70c](https://github.com/anolilab/lunora/commit/fb4a70cd55131f72d2f5e3b8431d8396cdb8ee5a))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.32
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.56
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.109

## @lunora/hyperdrive [1.0.0-alpha.107](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.106...@lunora/hyperdrive@1.0.0-alpha.107) (2026-09-03)

### Bug Fixes

* audit rounds 14-16 ([#586](https://github.com/anolilab/lunora/issues/586)) ([6a09b74](https://github.com/anolilab/lunora/commit/6a09b746cfc9fb36f451c208b7a1c3eac16e56f4))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.54
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.107

## @lunora/hyperdrive [1.0.0-alpha.106](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.105...@lunora/hyperdrive@1.0.0-alpha.106) (2026-09-03)

### ⚠ BREAKING CHANGES

* 34 public API changes across mail, storage, payment, replica,
studio, workflow, agent, codegen, cli and the shard runtime. The full list is in

### Bug Fixes

* audit rounds 7-11 ([#579](https://github.com/anolilab/lunora/issues/579)) ([224a42a](https://github.com/anolilab/lunora/commit/224a42a741f524e0110da55917c79fd08c90a885))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.30
* **@lunora/platform:** upgraded to 1.0.0-alpha.25
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.53
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.106

## @lunora/hyperdrive [1.0.0-alpha.105](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.104...@lunora/hyperdrive@1.0.0-alpha.105) (2026-09-02)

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


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.29
* **@lunora/platform:** upgraded to 1.0.0-alpha.24
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.52
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.105

## @lunora/hyperdrive [1.0.0-alpha.104](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.103...@lunora/hyperdrive@1.0.0-alpha.104) (2026-09-01)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.28
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.51
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.104

## @lunora/hyperdrive [1.0.0-alpha.103](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.102...@lunora/hyperdrive@1.0.0-alpha.103) (2026-09-01)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.50
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.103

## @lunora/hyperdrive [1.0.0-alpha.102](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.101...@lunora/hyperdrive@1.0.0-alpha.102) (2026-09-01)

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
* **@lunora/platform:** upgraded to 1.0.0-alpha.23
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.49
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.102

## @lunora/hyperdrive [1.0.0-alpha.101](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.100...@lunora/hyperdrive@1.0.0-alpha.101) (2026-08-31)

### Bug Fixes

* close the silent-success class across all 55 packages ([#536](https://github.com/anolilab/lunora/issues/536)) ([dad6b74](https://github.com/anolilab/lunora/commit/dad6b74b79dd336b13f0b922a6ab32d3345c9657))


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.22
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.48
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.101

## @lunora/hyperdrive [1.0.0-alpha.100](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.99...@lunora/hyperdrive@1.0.0-alpha.100) (2026-08-30)

### Features

* **hyperdrive:** pgvector-backed ctx.vectors, plus a design plan for the embedded runtime ([#530](https://github.com/anolilab/lunora/issues/530)) ([58e0c0c](https://github.com/anolilab/lunora/commit/58e0c0cf154293ef0be8c48683d471b5533559f6))

## @lunora/hyperdrive [1.0.0-alpha.99](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.98...@lunora/hyperdrive@1.0.0-alpha.99) (2026-08-29)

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
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.47
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.100

## @lunora/hyperdrive [1.0.0-alpha.98](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.97...@lunora/hyperdrive@1.0.0-alpha.98) (2026-08-28)


### Dependencies

* **@lunora/sql-store:** upgraded to 1.0.0-alpha.99

## @lunora/hyperdrive [1.0.0-alpha.97](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.96...@lunora/hyperdrive@1.0.0-alpha.97) (2026-08-28)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.25
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.46
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.98

## @lunora/hyperdrive [1.0.0-alpha.96](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.95...@lunora/hyperdrive@1.0.0-alpha.96) (2026-08-28)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.45
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.97

## @lunora/hyperdrive [1.0.0-alpha.95](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.94...@lunora/hyperdrive@1.0.0-alpha.95) (2026-08-27)

### Documentation

* repair 404 package links, and document .source() in the hyperdrive readme ([#501](https://github.com/anolilab/lunora/issues/501)) ([d519ac2](https://github.com/anolilab/lunora/commit/d519ac23f2bd8ddf5a10af5db11f141e8728babf))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.44
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.96

## @lunora/hyperdrive [1.0.0-alpha.94](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.93...@lunora/hyperdrive@1.0.0-alpha.94) (2026-08-27)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.43
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.95

## @lunora/hyperdrive [1.0.0-alpha.93](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.92...@lunora/hyperdrive@1.0.0-alpha.93) (2026-08-27)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.42
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.94

## @lunora/hyperdrive [1.0.0-alpha.92](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.91...@lunora/hyperdrive@1.0.0-alpha.92) (2026-08-26)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.41
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.93

## @lunora/hyperdrive [1.0.0-alpha.91](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.90...@lunora/hyperdrive@1.0.0-alpha.91) (2026-08-26)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.40
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.92

## @lunora/hyperdrive [1.0.0-alpha.90](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.89...@lunora/hyperdrive@1.0.0-alpha.90) (2026-08-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.24
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.39
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.91

## @lunora/hyperdrive [1.0.0-alpha.89](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.88...@lunora/hyperdrive@1.0.0-alpha.89) (2026-08-26)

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
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.38
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.90

## @lunora/hyperdrive [1.0.0-alpha.88](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.87...@lunora/hyperdrive@1.0.0-alpha.88) (2026-08-25)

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

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.37
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.89

## @lunora/hyperdrive [1.0.0-alpha.87](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.86...@lunora/hyperdrive@1.0.0-alpha.87) (2026-08-25)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.36
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.88

## @lunora/hyperdrive [1.0.0-alpha.86](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.85...@lunora/hyperdrive@1.0.0-alpha.86) (2026-08-23)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.34
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.86

## @lunora/hyperdrive [1.0.0-alpha.85](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.84...@lunora/hyperdrive@1.0.0-alpha.85) (2026-08-21)

### ⚠ BREAKING CHANGES

* **search-core:** an exact-boundary page request
(offset + numItems === 1024) now throws BAD_REQUEST instead of
returning a final page. A ≤1024-match corpus paged right up to the cap
previously got a correct last page; it now gets the same refusal every
other cap-reaching request already got, because without the probe row
the page cannot answer hasMore truthfully. The test that asserted the
boundary page succeeded encoded the bug and now expects the throw;
consumer test regexes tracking the error message were updated to match.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01P2mHUwAGcpzDrv4ZNd8MLG

* chore(search-core): align manifest with sibling conventions

Pin @lunora/errors to 1.0.0-alpha.22 like every sibling in the
platform/runtime cluster (runtime, do, shard-engine, d1, sql-store),
so the pin moves with the release tooling instead of floating on
workspace:*. Add the fallow:audit / fallow:dead-code / fallow:health
scripts and the fallow devDependency so the package joins the repo's
dead-code and health gates, and add @vitest/coverage-v8 so the
already-declared test:coverage script can actually run.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01P2mHUwAGcpzDrv4ZNd8MLG

* fix(search-core): reject non-finite page sizes

Math.floor(NaN) is NaN and NaN >= MAX_SEARCH_SCAN is false, so a NaN
numItems slid past both the normalization and the cap guard and came
back as a bogus empty terminal page instead of an error. planSearchPage
now refuses any non-finite numItems with the same BAD_REQUEST family
before normalizing; the cap boundary behavior is unchanged for finite
input. Adds a NaN regression test beside the boundary cases.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01P2mHUwAGcpzDrv4ZNd8MLG

* fix(search-core): keep the errors dep on workspace:*

The exact-version pins on intra-repo dependencies work because
multi-semantic-release rewrites them on every release — as
pnpm-workspace.yaml documents. @lunora/search-core is private with no
.releaserc.json, so nothing rewrites its manifest: an exact pin
resolves locally only while packages/errors happens to sit at that
version, and the next @lunora/errors release would put the local
package outside the range, make preferWorkspacePackages inert, and
resolve the registry tarball instead — which then gets inlined into
@lunora/server, @lunora/do and @lunora/sql-store, all of which bundle
this package. The lockfile records `specifier: workspace:*` either way,
so CI would not catch the flip. Private packages stay on workspace:*,
as @lunora/auth-ui already does.

Also make the scan-cap refusal actionable: the error now names the
largest numItems that would still leave room for the probe row, since a
power-of-two page walk lands its final page exactly on the cap and the
caller otherwise has to guess. Two comments describing the old
report-isDone-at-the-cap behaviour are corrected to match.
* **search-core:** a search page ending exactly on the 1024-document scan
cap now throws BAD_REQUEST instead of returning a final page. This hits
the last page of any walk whose sizes divide the cap — numItems 512 at
offset 512, 256 at 768, 128 at 896, 64 at 960, 32 at 992, and so on.
Such a page cannot fetch the probe row that distinguishes "exactly this
many matches" from "far more", so its isDone was a guess reported as
fact; the error now names the page size to retry with.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01P2mHUwAGcpzDrv4ZNd8MLG

### Bug Fixes

* **search-core:** refuse the capped boundary page ([#464](https://github.com/anolilab/lunora/issues/464)) ([86bfa63](https://github.com/anolilab/lunora/commit/86bfa631be8d7eabe4399b138b44dc85bf1026d6))


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.33
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.85

## @lunora/hyperdrive [1.0.0-alpha.84](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.83...%40lunora%2Fhyperdrive%401.0.0-alpha.84) (2026-08-19)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.32
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.84

## @lunora/hyperdrive [1.0.0-alpha.83](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.82...%40lunora%2Fhyperdrive%401.0.0-alpha.83) (2026-08-18)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.31
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.83

## @lunora/hyperdrive [1.0.0-alpha.82](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.81...%40lunora%2Fhyperdrive%401.0.0-alpha.82) (2026-08-18)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.30
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.82

## @lunora/hyperdrive [1.0.0-alpha.81](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.80...%40lunora%2Fhyperdrive%401.0.0-alpha.81) (2026-08-15)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.29
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.81

## @lunora/hyperdrive [1.0.0-alpha.80](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.79...%40lunora%2Fhyperdrive%401.0.0-alpha.80) (2026-08-14)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.28
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.80
* **@lunora/errors:** upgraded to 1.0.0-alpha.22

## @lunora/hyperdrive [1.0.0-alpha.79](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.78...%40lunora%2Fhyperdrive%401.0.0-alpha.79) (2026-08-11)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.27
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.79

## @lunora/hyperdrive [1.0.0-alpha.78](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.77...%40lunora%2Fhyperdrive%401.0.0-alpha.78) (2026-08-11)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.26
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.78

## @lunora/hyperdrive [1.0.0-alpha.77](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.76...%40lunora%2Fhyperdrive%401.0.0-alpha.77) (2026-08-11)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.21
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.25
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.77

## @lunora/hyperdrive [1.0.0-alpha.76](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.75...%40lunora%2Fhyperdrive%401.0.0-alpha.76) (2026-08-10)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.24
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.76

## @lunora/hyperdrive [1.0.0-alpha.75](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.74...%40lunora%2Fhyperdrive%401.0.0-alpha.75) (2026-08-10)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.23
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.75

## @lunora/hyperdrive [1.0.0-alpha.74](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.73...%40lunora%2Fhyperdrive%401.0.0-alpha.74) (2026-08-09)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.18
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.20
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.74

## @lunora/hyperdrive [1.0.0-alpha.73](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.72...%40lunora%2Fhyperdrive%401.0.0-alpha.73) (2026-08-09)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.19
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.73

## @lunora/hyperdrive [1.0.0-alpha.72](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.71...%40lunora%2Fhyperdrive%401.0.0-alpha.72) (2026-08-09)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.17
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.18
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.72

## @lunora/hyperdrive [1.0.0-alpha.71](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.70...%40lunora%2Fhyperdrive%401.0.0-alpha.71) (2026-08-08)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.17
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.71

## @lunora/hyperdrive [1.0.0-alpha.70](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.69...%40lunora%2Fhyperdrive%401.0.0-alpha.70) (2026-08-08)

## @lunora/hyperdrive [1.0.0-alpha.69](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.68...%40lunora%2Fhyperdrive%401.0.0-alpha.69) (2026-08-07)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.16
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.70

## @lunora/hyperdrive [1.0.0-alpha.68](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.67...%40lunora%2Fhyperdrive%401.0.0-alpha.68) (2026-08-07)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.15
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.69

## @lunora/hyperdrive [1.0.0-alpha.67](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.66...%40lunora%2Fhyperdrive%401.0.0-alpha.67) (2026-08-07)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.16
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.14
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.68

## @lunora/hyperdrive [1.0.0-alpha.66](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.65...%40lunora%2Fhyperdrive%401.0.0-alpha.66) (2026-08-07)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.15
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.13
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.67

## @lunora/hyperdrive [1.0.0-alpha.65](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.64...%40lunora%2Fhyperdrive%401.0.0-alpha.65) (2026-08-04)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.12
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.66

## @lunora/hyperdrive [1.0.0-alpha.64](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.63...%40lunora%2Fhyperdrive%401.0.0-alpha.64) (2026-08-04)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.14
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.11
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.65

## @lunora/hyperdrive [1.0.0-alpha.63](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.62...%40lunora%2Fhyperdrive%401.0.0-alpha.63) (2026-08-04)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.13
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.10
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.64

## @lunora/hyperdrive [1.0.0-alpha.62](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.61...%40lunora%2Fhyperdrive%401.0.0-alpha.62) (2026-08-04)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.9
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.63

## @lunora/hyperdrive [1.0.0-alpha.61](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.60...%40lunora%2Fhyperdrive%401.0.0-alpha.61) (2026-08-03)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.8
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.62

## @lunora/hyperdrive [1.0.0-alpha.60](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.59...%40lunora%2Fhyperdrive%401.0.0-alpha.60) (2026-08-03)


### Dependencies

* **@lunora/sql-store:** upgraded to 1.0.0-alpha.61

## @lunora/hyperdrive [1.0.0-alpha.59](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.58...%40lunora%2Fhyperdrive%401.0.0-alpha.59) (2026-08-02)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.7
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.60

## @lunora/hyperdrive [1.0.0-alpha.58](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.57...%40lunora%2Fhyperdrive%401.0.0-alpha.58) (2026-08-02)


### Dependencies

* **@lunora/sql-store:** upgraded to 1.0.0-alpha.59

## @lunora/hyperdrive [1.0.0-alpha.57](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.56...%40lunora%2Fhyperdrive%401.0.0-alpha.57) (2026-07-31)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.4
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.58

## @lunora/hyperdrive [1.0.0-alpha.56](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.55...%40lunora%2Fhyperdrive%401.0.0-alpha.56) (2026-07-31)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.10
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.3
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.57

## @lunora/hyperdrive [1.0.0-alpha.55](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.54...%40lunora%2Fhyperdrive%401.0.0-alpha.55) (2026-07-31)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.2
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.56

## @lunora/hyperdrive [1.0.0-alpha.54](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.53...%40lunora%2Fhyperdrive%401.0.0-alpha.54) (2026-07-30)

## @lunora/hyperdrive [1.0.0-alpha.53](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.52...%40lunora%2Fhyperdrive%401.0.0-alpha.53) (2026-07-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.56
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.53

## @lunora/hyperdrive [1.0.0-alpha.52](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.51...%40lunora%2Fhyperdrive%401.0.0-alpha.52) (2026-07-29)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.55
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.52

## @lunora/hyperdrive [1.0.0-alpha.51](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.50...%40lunora%2Fhyperdrive%401.0.0-alpha.51) (2026-07-28)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.54
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.51

## @lunora/hyperdrive [1.0.0-alpha.50](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.49...%40lunora%2Fhyperdrive%401.0.0-alpha.50) (2026-07-28)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.53
* **@lunora/errors:** upgraded to 1.0.0-alpha.9
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.50

## @lunora/hyperdrive [1.0.0-alpha.49](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.48...%40lunora%2Fhyperdrive%401.0.0-alpha.49) (2026-07-27)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.52
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.49

## @lunora/hyperdrive [1.0.0-alpha.48](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.47...%40lunora%2Fhyperdrive%401.0.0-alpha.48) (2026-07-27)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.51
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.48

## @lunora/hyperdrive [1.0.0-alpha.47](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.46...%40lunora%2Fhyperdrive%401.0.0-alpha.47) (2026-07-27)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.50
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.47

## @lunora/hyperdrive [1.0.0-alpha.46](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.45...%40lunora%2Fhyperdrive%401.0.0-alpha.46) (2026-07-26)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.49
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.46

## @lunora/hyperdrive [1.0.0-alpha.45](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.44...%40lunora%2Fhyperdrive%401.0.0-alpha.45) (2026-07-26)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.48
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.45

## @lunora/hyperdrive [1.0.0-alpha.44](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.43...%40lunora%2Fhyperdrive%401.0.0-alpha.44) (2026-07-25)

## @lunora/hyperdrive [1.0.0-alpha.43](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.42...%40lunora%2Fhyperdrive%401.0.0-alpha.43) (2026-07-25)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.47
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.44

## @lunora/hyperdrive [1.0.0-alpha.42](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.41...%40lunora%2Fhyperdrive%401.0.0-alpha.42) (2026-07-25)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.46
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.43

## @lunora/hyperdrive [1.0.0-alpha.41](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.40...%40lunora%2Fhyperdrive%401.0.0-alpha.41) (2026-07-25)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.45
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.42

## @lunora/hyperdrive [1.0.0-alpha.40](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.39...%40lunora%2Fhyperdrive%401.0.0-alpha.40) (2026-07-25)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.44
* **@lunora/errors:** upgraded to 1.0.0-alpha.8
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.41

## @lunora/hyperdrive [1.0.0-alpha.39](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.38...%40lunora%2Fhyperdrive%401.0.0-alpha.39) (2026-07-24)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.43
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.40

## @lunora/hyperdrive [1.0.0-alpha.38](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.37...%40lunora%2Fhyperdrive%401.0.0-alpha.38) (2026-07-24)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.42
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.39

## @lunora/hyperdrive [1.0.0-alpha.37](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.36...%40lunora%2Fhyperdrive%401.0.0-alpha.37) (2026-07-23)


### Dependencies

* **@lunora/sql-store:** upgraded to 1.0.0-alpha.38

## @lunora/hyperdrive [1.0.0-alpha.36](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.35...%40lunora%2Fhyperdrive%401.0.0-alpha.36) (2026-07-21)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.37
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.37

## @lunora/hyperdrive [1.0.0-alpha.35](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.34...%40lunora%2Fhyperdrive%401.0.0-alpha.35) (2026-07-21)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.36
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.36

## @lunora/hyperdrive [1.0.0-alpha.34](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.33...%40lunora%2Fhyperdrive%401.0.0-alpha.34) (2026-07-21)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.35
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.35

## @lunora/hyperdrive [1.0.0-alpha.33](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.32...%40lunora%2Fhyperdrive%401.0.0-alpha.33) (2026-07-20)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.34
* **@lunora/errors:** upgraded to 1.0.0-alpha.6
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.34

## @lunora/hyperdrive [1.0.0-alpha.32](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.31...%40lunora%2Fhyperdrive%401.0.0-alpha.32) (2026-07-19)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.33
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.33

## @lunora/hyperdrive [1.0.0-alpha.31](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.30...%40lunora%2Fhyperdrive%401.0.0-alpha.31) (2026-07-18)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.32
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.32

## @lunora/hyperdrive [1.0.0-alpha.30](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.29...%40lunora%2Fhyperdrive%401.0.0-alpha.30) (2026-07-17)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.31
* **@lunora/errors:** upgraded to 1.0.0-alpha.5
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.31

## @lunora/hyperdrive [1.0.0-alpha.29](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.28...%40lunora%2Fhyperdrive%401.0.0-alpha.29) (2026-07-13)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.30
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.30

## @lunora/hyperdrive [1.0.0-alpha.28](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.27...%40lunora%2Fhyperdrive%401.0.0-alpha.28) (2026-07-13)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.29
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.29

## @lunora/hyperdrive [1.0.0-alpha.27](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.26...%40lunora%2Fhyperdrive%401.0.0-alpha.27) (2026-07-12)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.28
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.28

## @lunora/hyperdrive [1.0.0-alpha.26](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.25...%40lunora%2Fhyperdrive%401.0.0-alpha.26) (2026-07-11)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.27
* **@lunora/errors:** upgraded to 1.0.0-alpha.4
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.27

## @lunora/hyperdrive [1.0.0-alpha.25](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.24...%40lunora%2Fhyperdrive%401.0.0-alpha.25) (2026-07-08)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.26
* **@lunora/errors:** upgraded to 1.0.0-alpha.3
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.26

## @lunora/hyperdrive [1.0.0-alpha.24](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.23...%40lunora%2Fhyperdrive%401.0.0-alpha.24) (2026-07-04)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.24
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.24

## @lunora/hyperdrive [1.0.0-alpha.23](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.22...%40lunora%2Fhyperdrive%401.0.0-alpha.23) (2026-07-04)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.23
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.23

## @lunora/hyperdrive [1.0.0-alpha.22](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.21...%40lunora%2Fhyperdrive%401.0.0-alpha.22) (2026-07-03)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.22
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.22

## @lunora/hyperdrive [1.0.0-alpha.21](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.20...%40lunora%2Fhyperdrive%401.0.0-alpha.21) (2026-07-03)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.21
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.21

## @lunora/hyperdrive [1.0.0-alpha.20](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.19...%40lunora%2Fhyperdrive%401.0.0-alpha.20) (2026-07-03)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.20
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.20

## @lunora/hyperdrive [1.0.0-alpha.19](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.18...%40lunora%2Fhyperdrive%401.0.0-alpha.19) (2026-07-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.19
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.19

## @lunora/hyperdrive [1.0.0-alpha.18](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.17...%40lunora%2Fhyperdrive%401.0.0-alpha.18) (2026-07-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.18
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.18

## @lunora/hyperdrive [1.0.0-alpha.17](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.16...%40lunora%2Fhyperdrive%401.0.0-alpha.17) (2026-07-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.17
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.17

## @lunora/hyperdrive [1.0.0-alpha.16](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.15...%40lunora%2Fhyperdrive%401.0.0-alpha.16) (2026-07-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.16
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.16

## @lunora/hyperdrive [1.0.0-alpha.15](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.14...%40lunora%2Fhyperdrive%401.0.0-alpha.15) (2026-07-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.15
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.15

## @lunora/hyperdrive [1.0.0-alpha.14](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.13...%40lunora%2Fhyperdrive%401.0.0-alpha.14) (2026-07-01)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.14
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.14

## @lunora/hyperdrive [1.0.0-alpha.13](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.12...%40lunora%2Fhyperdrive%401.0.0-alpha.13) (2026-06-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.13
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.13

## @lunora/hyperdrive [1.0.0-alpha.12](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.11...%40lunora%2Fhyperdrive%401.0.0-alpha.12) (2026-06-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.12
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.12

## @lunora/hyperdrive [1.0.0-alpha.11](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.10...%40lunora%2Fhyperdrive%401.0.0-alpha.11) (2026-06-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.11
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.11

## @lunora/hyperdrive [1.0.0-alpha.10](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.9...%40lunora%2Fhyperdrive%401.0.0-alpha.10) (2026-06-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.10
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.10

## @lunora/hyperdrive [1.0.0-alpha.9](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.8...%40lunora%2Fhyperdrive%401.0.0-alpha.9) (2026-06-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.9
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.9

## @lunora/hyperdrive [1.0.0-alpha.8](https://github.com/anolilab/lunora/compare/%40lunora%2Fhyperdrive%401.0.0-alpha.7...%40lunora%2Fhyperdrive%401.0.0-alpha.8) (2026-06-29)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.8
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.8

## @lunora/hyperdrive [1.0.0-alpha.7](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.6...@lunora/hyperdrive@1.0.0-alpha.7) (2026-06-28)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.7
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.7

## @lunora/hyperdrive [1.0.0-alpha.6](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.5...@lunora/hyperdrive@1.0.0-alpha.6) (2026-06-27)

### Features

* **queue:** add queues, pipelines, secrets bindings + studio queues page ([#30](https://github.com/anolilab/lunora/issues/30)) ([131460c](https://github.com/anolilab/lunora/commit/131460c5826f2ef600fa0ef81248ede91835dd0c)), closes [#29](https://github.com/anolilab/lunora/issues/29) [#31](https://github.com/anolilab/lunora/issues/31) [visulima#714](https://github.com/visulima/visulima/issues/714)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.6
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.6

## @lunora/hyperdrive [1.0.0-alpha.5](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.4...@lunora/hyperdrive@1.0.0-alpha.5) (2026-06-27)

### Miscellaneous Chores

* update our og pacakge image ([63e6811](https://github.com/anolilab/lunora/commit/63e6811e2dfb94bc2cc38c05292b527e884660b5))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.5
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.5

## @lunora/hyperdrive [1.0.0-alpha.4](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.3...@lunora/hyperdrive@1.0.0-alpha.4) (2026-06-24)

### Miscellaneous Chores

* **deps:** wire fallow into every package ([896a81d](https://github.com/anolilab/lunora/commit/896a81d39a064293234bba3b734cde1036e81a67))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.4
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.4

## @lunora/hyperdrive [1.0.0-alpha.3](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.2...@lunora/hyperdrive@1.0.0-alpha.3) (2026-06-22)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.3
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.3

## @lunora/hyperdrive [1.0.0-alpha.2](https://github.com/anolilab/lunora/compare/@lunora/hyperdrive@1.0.0-alpha.1...@lunora/hyperdrive@1.0.0-alpha.2) (2026-06-22)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.2
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.2

## @lunora/hyperdrive 1.0.0-alpha.1 (2026-06-21)

### Features

* publish all packages publicly for the initial alpha release ([91781b4](https://github.com/anolilab/lunora/commit/91781b485bf7a9891805c6851fe393de5f87ef40))

### Miscellaneous Chores

* lunora start ([786b573](https://github.com/anolilab/lunora/commit/786b5735d986bca4df64ccf642273a085bf7d574))
* normalize package.json key order ([d7a25f0](https://github.com/anolilab/lunora/commit/d7a25f00e0f665dd113ad17e98081b9bd69a1989))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.1
* **@lunora/sql-store:** upgraded to 1.0.0-alpha.1
