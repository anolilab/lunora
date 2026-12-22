## @lunora/config [1.0.0-alpha.509](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.508...@lunora/config@1.0.0-alpha.509) (2026-12-22)

- fix(config): write wrangler configs that deploy and read the whole schema (#2108)

## @lunora/config [1.0.0-alpha.508](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.507...@lunora/config@1.0.0-alpha.508) (2026-12-22)

- build(deps)!: update dependencies and fix all audit findings (#2113)
- fix(config): apply defineContainer edits to an existing wrangler config (#2081)
- fix(seed)!: seed tables with bigint, bytes, geo and unique boolean columns (#2080)

## @lunora/config [1.0.0-alpha.507](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.506...@lunora/config@1.0.0-alpha.507) (2026-12-22)

- fix(cli)!: honour the plugin's schemaDir in every command (#2091)

## @lunora/config [1.0.0-alpha.506](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.505...@lunora/config@1.0.0-alpha.506) (2026-12-22)

- release every package

## @lunora/config [1.0.0-alpha.505](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.504...@lunora/config@1.0.0-alpha.505) (2026-12-22)

- feat(server): let a global table live in a named D1 database (#2066)

## @lunora/config [1.0.0-alpha.504](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.503...@lunora/config@1.0.0-alpha.504) (2026-12-22)

- feat(server): let a service call prove which app is calling (#2063)

## @lunora/config [1.0.0-alpha.503](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.502...@lunora/config@1.0.0-alpha.503) (2026-12-21)

- perf(cli,config): stop rediscovering project facts in doctor and codegen (#2061)

## @lunora/config [1.0.0-alpha.502](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.501...@lunora/config@1.0.0-alpha.502) (2026-12-21)

- fix(config): refuse an assets directory that is the project root (#2053)

## @lunora/config [1.0.0-alpha.501](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.500...@lunora/config@1.0.0-alpha.501) (2026-12-20)

- fix(live): stop a client choosing its replay window and fix the retained-topic replay path (#2007)

## @lunora/config [1.0.0-alpha.500](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.499...@lunora/config@1.0.0-alpha.500) (2026-12-20)

- feat(schema): rename a table or column in place with .renamedFrom() (#1986)

## @lunora/config [1.0.0-alpha.499](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.498...@lunora/config@1.0.0-alpha.499) (2026-12-18)

- fix(container): log a hard-timeout signal as stopping, not stopped (#1962)

## @lunora/config [1.0.0-alpha.498](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.497...@lunora/config@1.0.0-alpha.498) (2026-12-18)

- fix(vite): read codegen inputs from the named config, skip it under celld (#1913)

## @lunora/config [1.0.0-alpha.497](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.496...@lunora/config@1.0.0-alpha.497) (2026-12-18)

- fix(container): log routine container stops at info, keep crashes at error (#1961)

## @lunora/config [1.0.0-alpha.496](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.495...@lunora/config@1.0.0-alpha.496) (2026-12-17)

- fix(cli)!: stop the secrets gate asking for keys the app does not use (#1919)

## @lunora/config [1.0.0-alpha.495](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.494...@lunora/config@1.0.0-alpha.495) (2026-12-17)

- fix(config): check the config a configPath names (#1931)

## @lunora/config [1.0.0-alpha.494](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.493...@lunora/config@1.0.0-alpha.494) (2026-12-17)

- feat(studio): show remote-data sessions in Studio and run them under vite (#1928)

## @lunora/config [1.0.0-alpha.493](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.492...@lunora/config@1.0.0-alpha.493) (2026-12-17)

- feat(cli): follow deployed shard data live under lunora dev --remote-data (#1927)

## @lunora/config [1.0.0-alpha.492](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.491...@lunora/config@1.0.0-alpha.492) (2026-12-16)

- feat(cli)!: add lunora pull to copy deployed shard data into dev (#1899)

## @lunora/config [1.0.0-alpha.491](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.490...@lunora/config@1.0.0-alpha.491) (2026-12-16)

- feat(cli)!: app secrets in the gate, `doctor --strict` replaces `env doctor`, `alchemy init` (#1881)
- fix(config): harden dev-vars scaffolding against pipes, links and stale state (#1914)
- fix(vite): prepare .dev.vars beside the worker's wrangler config (#1902)
- feat(vite): name the BYO Cloudflare plugin's config (#1897)

## @lunora/config [1.0.0-alpha.490](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.489...@lunora/config@1.0.0-alpha.490) (2026-12-15)

- fix(ci): stop type checks reading their own half-built dist (#1896)

## @lunora/config [1.0.0-alpha.489](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.488...@lunora/config@1.0.0-alpha.489) (2026-12-15)

- fix(runtime): skip jurisdiction pin in local dev (#1889)

## @lunora/config [1.0.0-alpha.488](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.487...@lunora/config@1.0.0-alpha.488) (2026-12-14)

- fix!: close the remaining whisper refusal and join gaps (#1880)

## @lunora/config [1.0.0-alpha.487](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.486...@lunora/config@1.0.0-alpha.487) (2026-12-13)

- fix(config)!: carry jurisdiction and current-beta imports into the Alchemy program (#1877)

## @lunora/config [1.0.0-alpha.486](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.485...@lunora/config@1.0.0-alpha.486) (2026-12-11)

- fix!: count only files as skills, report whisper refusals (#1874)

## @lunora/config [1.0.0-alpha.485](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.484...@lunora/config@1.0.0-alpha.485) (2026-12-10)

- feat!: add migrate and report-bug skills, default error docsUrl (#1869)

## @lunora/config [1.0.0-alpha.484](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.483...@lunora/config@1.0.0-alpha.484) (2026-12-05)

- fix: make names, errors and signatures consistent across packages (#1844)

## @lunora/config [1.0.0-alpha.483](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.482...@lunora/config@1.0.0-alpha.483) (2026-12-04)

- feat(payment)!: gate the dev provider on the shared dev rule (#1841)

## @lunora/config [1.0.0-alpha.482](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.481...@lunora/config@1.0.0-alpha.482) (2026-12-04)

- feat(payment): add an offline dev payment provider (#1838)

## @lunora/config [1.0.0-alpha.481](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.480...@lunora/config@1.0.0-alpha.481) (2026-12-04)

- fix: follow up review findings on localization, origin check and rspack watch (#1835)

## @lunora/config [1.0.0-alpha.480](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.479...@lunora/config@1.0.0-alpha.480) (2026-12-04)

- fix(config): read .dev.vars when checking the scheduler origin in dev (#1824)

## @lunora/config [1.0.0-alpha.479](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.478...@lunora/config@1.0.0-alpha.479) (2026-12-04)

- fix(config): summarise exempted advisories in the bundler banner (#1821)

## @lunora/config [1.0.0-alpha.478](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.477...@lunora/config@1.0.0-alpha.478) (2026-12-01)

- fix: close the review findings left open on merged pull requests (#1798)
- deps!: patch cross-spawn and update the Cloudflare toolchain, postgres, better-auth and OpenTelemetry (#1796)
- deps!: update pglite, es-module-lexer, creem and @c15t/react to their latest majors (#1794)

## @lunora/config [1.0.0-alpha.477](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.476...@lunora/config@1.0.0-alpha.477) (2026-11-30)

- perf(cli): warn about export gaps without the capability scan (#1782)

## @lunora/config [1.0.0-alpha.476](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.475...@lunora/config@1.0.0-alpha.476) (2026-11-30)

- perf(cli): print help without loading the sdk generators (#1779)

## @lunora/config [1.0.0-alpha.475](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.474...@lunora/config@1.0.0-alpha.475) (2026-11-29)

- perf(cli): keep light commands and dev status off the codegen and deploy graphs (#1772)

## @lunora/config [1.0.0-alpha.474](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.473...@lunora/config@1.0.0-alpha.474) (2026-11-29)

- perf(cli): keep a large backend's dev start within the default heap (#1752)

## @lunora/config [1.0.0-alpha.473](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.472...@lunora/config@1.0.0-alpha.473) (2026-11-29)

- perf(cli): stop probing for package managers on every run (#1755)

## @lunora/config [1.0.0-alpha.472](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.471...@lunora/config@1.0.0-alpha.472) (2026-11-28)

- fix(cli)!: keep dev crash reports, append to .gitignore, share check-ignore (#1743)

## @lunora/config [1.0.0-alpha.471](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.470...@lunora/config@1.0.0-alpha.471) (2026-11-28)

- fix(cli): make background lunora dev startup reliable and honest (#1733)

## @lunora/config [1.0.0-alpha.470](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.469...@lunora/config@1.0.0-alpha.470) (2026-11-22)

- Republish with the internal dependency ranges the release commit declares. These tarballs were packed from the manifest read before the version step, so they shipped older floors (an existing lockfile could keep a sibling that lacks what the code imports) and some exact pins such as `@lunora/platform@1.0.0-alpha.80` (installs hold a second copy). The release tool now publishes the versioned manifest (#1666).

## @lunora/config [1.0.0-alpha.469](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.468...@lunora/config@1.0.0-alpha.469) (2026-11-20)

- feat(cloud)!: lunora cloud control plane on workers for platforms (#85)

## @lunora/config [1.0.0-alpha.468](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.467...@lunora/config@1.0.0-alpha.468) (2026-11-20)

- feat(cli): run lunora dev on the Node target (#1551) (#1621)

## @lunora/config [1.0.0-alpha.467](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.466...@lunora/config@1.0.0-alpha.467) (2026-11-20)

- feat(platform-node): deliver mail on the Node target (#1551) (#1624)

## @lunora/config [1.0.0-alpha.466](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.465...@lunora/config@1.0.0-alpha.466) (2026-11-18)

- feat(cli): deploy a Node app as a container (#1551) (#1625)

## @lunora/config [1.0.0-alpha.465](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.464...@lunora/config@1.0.0-alpha.465) (2026-11-18)

- feat(platform-node): run crons, secrets and Hyperdrive on the Node target (#1551) (#1618)

## @lunora/config [1.0.0-alpha.464](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.463...@lunora/config@1.0.0-alpha.464) (2026-11-17)

- fix: studio asset follow-ups from #1499 (#1609)

## @lunora/config [1.0.0-alpha.463](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.462...@lunora/config@1.0.0-alpha.463) (2026-11-16)

- perf(codegen)!: load studio documents on their routes and ship them as static assets (#1499)

## @lunora/config [1.0.0-alpha.462](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.461...@lunora/config@1.0.0-alpha.462) (2026-11-14)

- feat(advisor): suppress one finding at one site with an inline directive (#1587)

## @lunora/config [1.0.0-alpha.461](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.460...@lunora/config@1.0.0-alpha.461) (2026-11-14)

- feat(advisor): report source locations on schema and config findings (#1586)

## @lunora/config [1.0.0-alpha.460](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.459...@lunora/config@1.0.0-alpha.460) (2026-11-05)

- feat(vite): dev-loop hints, binding-drift notice and env.ts check (#1494)

## @lunora/config [1.0.0-alpha.459](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.458...@lunora/config@1.0.0-alpha.459) (2026-11-05)

- fix(server): guard httpRoute cache headers and keep error causes in logs (#1488)
- feat(codegen): validate lunora.config; Access-aware health probe; env queue warning (#1492)

## @lunora/config [1.0.0-alpha.458](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.457...@lunora/config@1.0.0-alpha.458) (2026-11-05)

- feat(config): security and cache headers for static assets, scoped run_worker_first (#1487)

## @lunora/config [1.0.0-alpha.457](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.456...@lunora/config@1.0.0-alpha.457) (2026-11-04)

- feat(config): ask an fcm channel with its own token only for FCM_PROJECT_ID (#1479)

## @lunora/config [1.0.0-alpha.456](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.455...@lunora/config@1.0.0-alpha.456) (2026-11-04)

- fix(notify): mint FCM access tokens from a service-account key (#1471)

## @lunora/config [1.0.0-alpha.455](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.454...@lunora/config@1.0.0-alpha.455) (2026-11-04)

- Serve the advisor procedure list from a generated sidecar and an opt-in companion Worker instead of the generated worker (#1465, #1473). Breaking on alpha: `__lunora_admin__:getAdvisorProcedures`, `ShardDO.advisorProcedures()` and the `LUNORA_ADVISOR_PROCEDURES` literal are removed; re-run `lunora codegen` after upgrading, or `tsc` fails with TS4113 on the old `_generated/shard.ts`.

## @lunora/config [1.0.0-alpha.454](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.453...@lunora/config@1.0.0-alpha.454) (2026-11-03)

- fix(ci): mark test fixtures so the secrets scan passes (#1470)

## @lunora/config [1.0.0-alpha.453](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.452...@lunora/config@1.0.0-alpha.453) (2026-11-03)

- fix: resolve open review defects across agent, client, codegen and SDKs (#1460)

## @lunora/config 1.0.0-alpha.453 (2026-11-03)

- fix: resolve open review defects across agent, client, codegen and SDKs (#1460)

## @lunora/config [1.0.0-alpha.452](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.451...@lunora/config@1.0.0-alpha.452) (2026-11-03)

### Build System

* **typecheck:** check lint:types with tsrs instead of tsc ([#1450](https://github.com/anolilab/lunora/issues/1450)) ([34dab36](https://github.com/anolilab/lunora/commit/34dab36db2d19fdfa95dcedf470994fa660002b4))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.396
* **@lunora/seed:** upgraded to 1.0.0-alpha.281
* **@lunora/studio:** upgraded to 1.0.0-alpha.375

## @lunora/config [1.0.0-alpha.451](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.450...@lunora/config@1.0.0-alpha.451) (2026-11-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.395
* **@lunora/seed:** upgraded to 1.0.0-alpha.280
* **@lunora/studio:** upgraded to 1.0.0-alpha.374

## @lunora/config [1.0.0-alpha.450](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.449...@lunora/config@1.0.0-alpha.450) (2026-11-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.393

## @lunora/config [1.0.0-alpha.449](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.448...@lunora/config@1.0.0-alpha.449) (2026-11-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.392

## @lunora/config [1.0.0-alpha.448](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.447...@lunora/config@1.0.0-alpha.448) (2026-11-02)

### Performance Improvements

* **agent:** add a startup-light @lunora/agent/core entry ([#1415](https://github.com/anolilab/lunora/issues/1415)) ([59261a3](https://github.com/anolilab/lunora/commit/59261a32dbd6046c6a6591a2327698b6dbc9baa2))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.391
* **@lunora/seed:** upgraded to 1.0.0-alpha.279

## @lunora/config [1.0.0-alpha.447](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.446...@lunora/config@1.0.0-alpha.447) (2026-11-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.390

## @lunora/config [1.0.0-alpha.446](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.445...@lunora/config@1.0.0-alpha.446) (2026-11-02)

### Features

* **cli:** warn when the built worker nears the startup cpu limit ([#1412](https://github.com/anolilab/lunora/issues/1412)) ([7d5ef6b](https://github.com/anolilab/lunora/commit/7d5ef6b6f870d06dac2c420908a2cc65f5bb0aa4))
* **runtime:** named, revocable admin tokens ([#1402](https://github.com/anolilab/lunora/issues/1402)) ([6efd702](https://github.com/anolilab/lunora/commit/6efd70285fcfe0dd5525b298494bca771c3f6a8c))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.389
* **@lunora/studio:** upgraded to 1.0.0-alpha.373

## @lunora/config [1.0.0-alpha.445](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.444...@lunora/config@1.0.0-alpha.445) (2026-11-02)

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

* **@lunora/codegen:** upgraded to 1.0.0-alpha.388
* **@lunora/container:** upgraded to 1.0.0-alpha.107
* **@lunora/errors:** upgraded to 1.0.0-alpha.84
* **@lunora/seed:** upgraded to 1.0.0-alpha.278
* **@lunora/studio:** upgraded to 1.0.0-alpha.372

## @lunora/config [1.0.0-alpha.444](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.443...@lunora/config@1.0.0-alpha.444) (2026-11-02)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.371

## @lunora/config [1.0.0-alpha.443](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.442...@lunora/config@1.0.0-alpha.443) (2026-11-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.386

## @lunora/config [1.0.0-alpha.442](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.441...@lunora/config@1.0.0-alpha.442) (2026-11-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.385
* **@lunora/container:** upgraded to 1.0.0-alpha.105
* **@lunora/errors:** upgraded to 1.0.0-alpha.82
* **@lunora/seed:** upgraded to 1.0.0-alpha.277
* **@lunora/studio:** upgraded to 1.0.0-alpha.370

## @lunora/config [1.0.0-alpha.441](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.440...@lunora/config@1.0.0-alpha.441) (2026-11-01)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.369

## @lunora/config [1.0.0-alpha.440](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.439...@lunora/config@1.0.0-alpha.440) (2026-10-31)

### Features

* **cli:** isolated per-PR preview deployments ([#1400](https://github.com/anolilab/lunora/issues/1400)) ([2d08947](https://github.com/anolilab/lunora/commit/2d089479c64ec240817ccfa95128159572664ecf))

## @lunora/config [1.0.0-alpha.439](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.438...@lunora/config@1.0.0-alpha.439) (2026-10-31)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.384
* **@lunora/container:** upgraded to 1.0.0-alpha.104
* **@lunora/errors:** upgraded to 1.0.0-alpha.81
* **@lunora/seed:** upgraded to 1.0.0-alpha.276
* **@lunora/studio:** upgraded to 1.0.0-alpha.368

## @lunora/config [1.0.0-alpha.438](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.437...@lunora/config@1.0.0-alpha.438) (2026-10-31)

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

* **@lunora/codegen:** upgraded to 1.0.0-alpha.383
* **@lunora/seed:** upgraded to 1.0.0-alpha.275
* **@lunora/studio:** upgraded to 1.0.0-alpha.367

## @lunora/config [1.0.0-alpha.437](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.436...@lunora/config@1.0.0-alpha.437) (2026-10-31)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.382
* **@lunora/seed:** upgraded to 1.0.0-alpha.274
* **@lunora/studio:** upgraded to 1.0.0-alpha.366

## @lunora/config [1.0.0-alpha.436](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.435...@lunora/config@1.0.0-alpha.436) (2026-10-31)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.381
* **@lunora/container:** upgraded to 1.0.0-alpha.103
* **@lunora/errors:** upgraded to 1.0.0-alpha.80
* **@lunora/seed:** upgraded to 1.0.0-alpha.273
* **@lunora/studio:** upgraded to 1.0.0-alpha.365

## @lunora/config [1.0.0-alpha.435](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.434...@lunora/config@1.0.0-alpha.435) (2026-10-31)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.364

## @lunora/config [1.0.0-alpha.434](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.433...@lunora/config@1.0.0-alpha.434) (2026-10-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.379
* **@lunora/studio:** upgraded to 1.0.0-alpha.363

## @lunora/config [1.0.0-alpha.433](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.432...@lunora/config@1.0.0-alpha.433) (2026-10-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.378
* **@lunora/seed:** upgraded to 1.0.0-alpha.272
* **@lunora/studio:** upgraded to 1.0.0-alpha.362

## @lunora/config [1.0.0-alpha.432](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.431...@lunora/config@1.0.0-alpha.432) (2026-10-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.377
* **@lunora/seed:** upgraded to 1.0.0-alpha.271
* **@lunora/studio:** upgraded to 1.0.0-alpha.361

## @lunora/config [1.0.0-alpha.431](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.430...@lunora/config@1.0.0-alpha.431) (2026-10-30)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.360

## @lunora/config [1.0.0-alpha.430](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.429...@lunora/config@1.0.0-alpha.430) (2026-10-30)

### ⚠ BREAKING CHANGES

* **cli:** a custom transport's error now reaches the caller as
MailSendError with the generic message "@lunora/mail: send failed", and
the original error is on `cause`. Code that matched the raw error text
must read `cause` instead. Consumers that keep the old queue recipe still
work, but they retry every failure, refusals included.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* feat(mail): tell retryable send failures from refusals

A failed send now throws MailSendError with `retryable` set. The
provider's own classification decides it: 408, 429 and 5xx are retryable,
other statuses are refusals, a validation refusal with no status or cause
is a refusal, and a network or timeout failure is retryable. A transport
that throws something unclassified is treated as retryable. The queue
recipe acks and logs refusals and retries the rest, so a refused message
no longer fills the dead-letter queue.
* **cli:** a custom transport's error now reaches the caller as
MailSendError with the generic message "@lunora/mail: send failed", and
the original error is on `cause`. Code that matched the raw error text
must read `cause` instead. Consumers that keep the old queue recipe still
work, but they retry every failure, refusals included.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* docs(cli): describe what doctor --fix changes

doctor was documented as read-only, with no mention of --fix. --fix creates
placeholder D1 databases and mints missing .dev.vars secrets, so say that
and show --dry-run.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(studio): fall back to the catalog hint when an error has none

Studio read only the hint an error carried itself, so a client-side error
with a known code showed no fix. Resolve the catalog hint by code and
message, as the CLI renderer does. An explicit hint still wins.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(studio): fall back to the catalog hint when an error has none

Studio read only the hint an error carried itself, so a client-side error
with a known code showed no fix. Resolve the catalog hint by code and
message, as the CLI renderer does. An explicit hint still wins.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(shard-engine): report duplicate-row unique index refusals under their own code

The refusal was thrown as INTERNAL, which the wire redacts, so the message
naming the duplicate rows and the remedy never reached the caller. It now has
its own code, UNIQUE_INDEX_DUPLICATES, whose hint points at defineMigration.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(cli): fill env-scoped D1 placeholders in doctor --fix

deploy --env reads each env block's d1_databases, but doctor --fix only read
the top level, so a placeholder in an env block was reported and never filled.
The placeholder path now covers every env block.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* test(cli): pin the doctor --fix pointer in the placeholder refusal

The refusal now names lunora doctor --fix. Assert it, so the pointer
cannot be dropped without a failing test.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(vite): show the catalog hint for coded errors in the overlay

The overlay matched errors on their message alone, so a coded error whose
message matched no solution table entry showed nothing, even when the
catalog has a hint for its code. Fall back to that hint.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(cli): check user-owned Cloudflare tokens at the user endpoint

Most tokens are created on a user profile, and the account endpoint does not
verify them. Check the user endpoint first and fall back to the account
endpoint on 401. Report a token as rejected only when both refuse it.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(codegen): refuse user dispatch under the duplicate-rows code

The shard refused user dispatch with an INTERNAL error, which the wire
redacts, so the cause and its remedy never reached the caller. Refuse under
UNIQUE_INDEX_DUPLICATES instead. The hint now says to deploy the migration,
then run migrate up, since the shard retries the build on its own.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* Revert "fix(vite): show the catalog hint for coded errors in the overlay"

This reverts commit eb36e66d885306e810e8c0af72c0487d26829501.

* fix(cli): report env-scoped D1 placeholders in doctor

doctor --fix fills placeholders in env blocks, but doctor only read the top
level, so the finding that sends users to --fix never showed for those
blocks. Report each env block's placeholders, naming the block. A user-endpoint
403 now falls back to the account endpoint, as a 401 does.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(cli): run wrangler for env-scoped D1 placeholders with their environment

`doctor --fix` looked up and created a placeholder's database without its
env block, so wrangler used the top-level account. An env that overrides
account_id could then receive an id from the wrong account. Pass the
environment through CLOUDFLARE_ENV for every wrangler call on that
placeholder.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(cli): verify the token from its reported status, and warn on traces

The redaction warning checked only request logs, but traces keep the request
URL too, so an explicit block with traces on and no redact_query_string is
now flagged as well.

The token check rejects on a status the token reports, not on the HTTP code
alone. A 200 without a readable status is inconclusive and stays unchecked.
An account is also refused on 403 as well as 401, and an account configured
only in an env block is checked when the top level names none.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(mail): classify a numeric HTTP status code as a refusal or a retry

The retry classifier read a status only when the provider wrote it as a
three-digit string. A numeric 422 fell through to the retry default, so a
permanent refusal was redelivered until it reached the dead-letter queue.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(studio): match a thrown string against the catalog hints

errorHint returned nothing for a string before it reached the catalog, so a
thrown message that matches a solution showed no hint in the error alert.
A string is now matched by its text.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(errors): give the duplicate-rows hint the migration id it needs

`lunora migrate up` requires an id and refuses to run without one, so the
hint for a blocked unique index named a command that could not succeed. It
now names the id.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* fix(codegen): list UNIQUE_INDEX_DUPLICATES among the RPC error codes

Generated shards now throw UNIQUE_INDEX_DUPLICATES on user calls, but the
OpenAPI and OpenRPC error lists did not name it, so typed clients and
validators built from them got a code outside their contract. The goldens
and the committed example outputs are regenerated. The OpenRPC numeric error
codes after it shift by one.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

* style: clear the cognitive-complexity and mock-type lint failures

Extract the celld/standard placeholder test in the doctor D1 check into
a local predicate, and type the throwing transport mock in the mail
send-error test.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

# Conflicts:
#	packages/cli/src/commands/doctor/handler.ts

* chore(examples): regenerate clerk-auth and workos-auth lunora output

Bring the committed _generated files in line with the current codegen.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(mail): do not retry a send the provider already accepted

A success result with no message id was classified retryable, so a queue
redelivery would email the recipient twice. Throw a non-retryable error.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix: keep openrpc error numbers stable and tighten error hints

- codegen: append UNIQUE_INDEX_DUPLICATES to the error list so the OpenRPC numbers
  already published for UNPROCESSABLE and VALIDATION_ERROR do not shift; regenerate
  fixtures and example specs
- doctor: name the signal (request logs, traces) that keeps query strings and
  tolerate a null observability block
- mail: read the HTTP status through the error cause chain so a wrapped 403 refusal
  is not retried
- studio: an empty or non-string hint array falls back to the catalog hint

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* refactor(cli): export the doctor token check by name

The module exported its options type by name and the check as a default; a
file with more than one export uses named exports only.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(cli): scope celld doctor D1 checks to top-level bindings

celld rejects --env and projects only the top-level wrangler config, so
doctor and doctor --fix no longer flag or rewrite D1 placeholders in env
blocks for a celld project. Other targets still traverse env blocks.

Also document that observability-query-unredacted covers traces as well
as request logs.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(cli): check the doctor token against every configured account

An account-owned token answers only at its own account, but doctor verified
it against the top-level account (or the first env block's) alone, so a token
for another account the config deploys to was reported as rejected. It is now
checked against each configured account: one active answer passes, and only a
refusal from every account is a rejection. CLOUDFLARE_ACCOUNT_ID still
overrides them all.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(errors): regenerate the error reference after rebasing onto alpha

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(errors): move the duplicate-rows hint into the hints table

Hints left the catalog, which now carries status and title only. The
`UNIQUE_INDEX_DUPLICATES` fix text sat on its catalog entry, where nothing reads
it any more, so the error reference lost it. It now lives in `ERROR_HINTS` with
the other server-side hints, and the reference is regenerated.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* chore(errors): update the api snapshot for the moved hint

`ERROR_CATALOG` no longer types a `hint` on `UNIQUE_INDEX_DUPLICATES`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(mail): retry sends on a mailer with no transport

A queue consumer whose env lacks its send binding builds a producer-only
mailer, and its `send()` rejected as a refusal. The documented consumer recipe
acks a refusal, so every queued mail was dropped until the binding was fixed.
That failure is a deploy fault, not the message's, so it is now retryable and
the messages dead-letter instead.

`lunora doctor` also stops warning about query strings for a signal that
samples no requests, and the two-endpoint token comment sits on the function it
describes.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(cli): honour a failed verify envelope and celld d1 ids in doctor

A token verify answer carrying `result.status: "active"` inside a
`success: false` envelope was read as an active token. A failed envelope now
reports no status, so the check stays inconclusive.

On a celld project the D1 placeholder finding told the user to create a
Cloudflare database. celld takes `database_id` as the database's identity, so
the fix now says to set the id celld should use, as the deploy refusal does.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(mail): ack malformed queue messages in the consumer example

The example read `message.body.idempotencyKey` before its per-message error
handling, so a null body, or one without a key, threw out of the loop and
retried the whole batch. It now acks and logs such a message first.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(errors): answer a blocked unique index with 503

`UNIQUE_INDEX_DUPLICATES` answered 409. The live-stream client reconnects and
re-subscribes only on a 5xx and treats any other 4xx as a final refusal, so a
subscription opened while duplicate rows block a UNIQUE index was dropped for
good, though the shard rebuilds the index on its own once the rows are repaired.

The refusal lifts by itself, which is what 503 means, so the code now answers
503 and the existing reconnect path picks the subscription back up. The message
is still sent unredacted: redaction follows the catalog's `internal` flag, not
the status.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(sql-store): name duplicate rows that block a unique index

The shard engine refuses a `.unique()` index over duplicate rows with
`UNIQUE_INDEX_DUPLICATES`, but the global store's twin still threw a redacted
`INTERNAL` 500 with no hint, so the same condition read differently by
backend. It now throws the same code, and the hint no longer says "shard".

`lunora doctor` also trims configured account ids before probing an
account-owned token, as the credential resolver does.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(cli): keep doctor fixes off real d1 ids and past bad env blocks

`isD1PlaceholderId` matched any id containing "replace", so `doctor --fix`
could overwrite a real database id such as `replacement-orders`. It now uses
the same stand-in test as the celld check. Doctor also reads an env block's
`d1_databases` only when it is an array, so a malformed value no longer throws
out of the whole run.

The mail queue-consumer examples log a malformed message without its body,
which can still carry recipients and content.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(cli): read a null env block safely in doctor observability checks

A wrangler `env` entry set to null threw a TypeError out of `lunora doctor`
before the token, D1 and artifact checks ran. Both observability checks now
read the block optionally, as the D1 and token checks already do.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(mail): retry every send failure not proven permanent

A failed send is now dropped only when it carries an explicit permanent HTTP status (any status
except 408, 429 and 5xx). A plain Error with no code or cause, a non-Error provider result and a
custom-transport throw are retried until the dead-letter queue, instead of being treated as a
validation refusal.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): verify promote --from is live before splitting traffic

A partial promote now reads `wrangler deployments status --json` first and refuses when --from is
not one of the live versions, or when the live deployment cannot be read. A full promote is
unchanged.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(codegen): log a blocked unique index once per retry window

The generated shard recorded indexes blocked by duplicate rows silently, so an operator saw nothing
in the server log while every request was refused. A migration attempt that leaves indexes blocked
now logs them with console.error, at most once per retry window. The wire message is unchanged.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(deps): require the newest @lunora/errors in server and shard-engine

Both packages throw the UNIQUE_INDEX_DUPLICATES code, so the minimum moves to the newest published
@lunora/errors instead of a release that predates it.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(cli): keep checking accounts after one token probe fails

A network failure verifying the token against one configured account threw out
of the account loop, so doctor reported the token unchecked even when a later
account would have verified it. A failed probe now counts as that account being
inconclusive, and the remaining accounts are still asked.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* test(d1): expect the duplicate-rows code from the global store

The global store now refuses a `.unique()` index over duplicate rows with
`UNIQUE_INDEX_DUPLICATES`, so its workerd test expects that code.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(errors): make the duplicate-rows hint cover global tables

The UNIQUE_INDEX_DUPLICATES hint only described the shard path
(defineMigration + migrate up), but the SQL store raises the same code
for `.global()` tables, which a shard migration never reaches. The hint
now says to fix those rows directly in the database.

Also raise the @lunora/errors floor in sql-store to alpha.75, the first
release whose catalog knows the code, and add a workerd test that the
global store refuses a unique index over duplicate rows on D1.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* ci: retrigger the lint and test workflows

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(errors): regenerate the error reference after rebasing onto alpha

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(sql-store): log a unique index blocked by duplicate rows

The global store refuses a `.unique()` index over duplicate rows with
`UNIQUE_INDEX_DUPLICATES`, which is not redacted, so no transport edge logs it,
and every request re-runs the check until the rows are repaired. Operators had
no server-side signal that the store was refusing traffic. It now logs each
blocked index once per isolate, like the shard's blocked-index log.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(templates): redact request query strings in the remaining auth configs

The saas template and the clerk-auth and workos-auth examples declare their own
`observability` block, which the new `redact_query_string` default does not
touch, so they kept logging full request URLs, auth-link tokens and OAuth
callback codes included. Each now sets `redact_query_string: true`.

The CLI docs also list `status` alongside `list` for `deployments --format json`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* perf(cli): verify an account-owned token against all accounts at once

`lunora doctor` asked each configured account in turn, each with its own
five-second timeout, so unreachable accounts held up every later check by
about five seconds each. The accounts are now asked concurrently, so they cost
one timeout in total; any active answer still passes, an inconclusive one still
makes the check unchecked, and only refusals from every account reject the token.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

### Bug Fixes

* **cli:** make doctor and shard refusals point at the fix ([#1373](https://github.com/anolilab/lunora/issues/1373)) ([58946a2](https://github.com/anolilab/lunora/commit/58946a2bc283ceecfcec67b19396810bc5b71a3f))


### Dependencies

* **@lunora/seed:** upgraded to 1.0.0-alpha.270
* **@lunora/studio:** upgraded to 1.0.0-alpha.359

## @lunora/config [1.0.0-alpha.429](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.428...@lunora/config@1.0.0-alpha.429) (2026-10-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.374
* **@lunora/seed:** upgraded to 1.0.0-alpha.269
* **@lunora/studio:** upgraded to 1.0.0-alpha.358

## @lunora/config [1.0.0-alpha.428](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.427...@lunora/config@1.0.0-alpha.428) (2026-10-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.373
* **@lunora/seed:** upgraded to 1.0.0-alpha.268
* **@lunora/studio:** upgraded to 1.0.0-alpha.357

## @lunora/config [1.0.0-alpha.427](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.426...@lunora/config@1.0.0-alpha.427) (2026-10-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.372

## @lunora/config [1.0.0-alpha.426](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.425...@lunora/config@1.0.0-alpha.426) (2026-10-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.371
* **@lunora/seed:** upgraded to 1.0.0-alpha.267
* **@lunora/studio:** upgraded to 1.0.0-alpha.356

## @lunora/config [1.0.0-alpha.425](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.424...@lunora/config@1.0.0-alpha.425) (2026-10-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.370
* **@lunora/seed:** upgraded to 1.0.0-alpha.266
* **@lunora/studio:** upgraded to 1.0.0-alpha.355

## @lunora/config [1.0.0-alpha.424](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.423...@lunora/config@1.0.0-alpha.424) (2026-10-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.369
* **@lunora/seed:** upgraded to 1.0.0-alpha.265
* **@lunora/studio:** upgraded to 1.0.0-alpha.354

## @lunora/config [1.0.0-alpha.423](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.422...@lunora/config@1.0.0-alpha.423) (2026-10-29)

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

* **@lunora/codegen:** upgraded to 1.0.0-alpha.368

## @lunora/config [1.0.0-alpha.422](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.421...@lunora/config@1.0.0-alpha.422) (2026-10-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.367
* **@lunora/seed:** upgraded to 1.0.0-alpha.264
* **@lunora/studio:** upgraded to 1.0.0-alpha.353

## @lunora/config [1.0.0-alpha.421](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.420...@lunora/config@1.0.0-alpha.421) (2026-10-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.366
* **@lunora/seed:** upgraded to 1.0.0-alpha.263
* **@lunora/studio:** upgraded to 1.0.0-alpha.352

## @lunora/config [1.0.0-alpha.420](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.419...@lunora/config@1.0.0-alpha.420) (2026-10-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.365
* **@lunora/seed:** upgraded to 1.0.0-alpha.262
* **@lunora/studio:** upgraded to 1.0.0-alpha.351

## @lunora/config [1.0.0-alpha.419](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.418...@lunora/config@1.0.0-alpha.419) (2026-10-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.364
* **@lunora/seed:** upgraded to 1.0.0-alpha.261
* **@lunora/studio:** upgraded to 1.0.0-alpha.350

## @lunora/config [1.0.0-alpha.418](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.417...@lunora/config@1.0.0-alpha.418) (2026-10-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.363
* **@lunora/container:** upgraded to 1.0.0-alpha.94
* **@lunora/errors:** upgraded to 1.0.0-alpha.73
* **@lunora/seed:** upgraded to 1.0.0-alpha.260
* **@lunora/studio:** upgraded to 1.0.0-alpha.349

## @lunora/config [1.0.0-alpha.417](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.416...@lunora/config@1.0.0-alpha.417) (2026-10-27)

### Performance Improvements

* **config:** compress studio assets the dev hosts serve ([#1368](https://github.com/anolilab/lunora/issues/1368)) ([b978a84](https://github.com/anolilab/lunora/commit/b978a844e4df769d8c04f63b2b216eb2dea79fec))

## @lunora/config [1.0.0-alpha.416](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.415...@lunora/config@1.0.0-alpha.416) (2026-10-27)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.348

## @lunora/config [1.0.0-alpha.415](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.414...@lunora/config@1.0.0-alpha.415) (2026-10-26)

### Code Refactoring

* **config:** extract the relay-secret export-graph resolver ([#1361](https://github.com/anolilab/lunora/issues/1361)) ([bec9225](https://github.com/anolilab/lunora/commit/bec922505024d7f1d72592e4f27140612add3efb))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.361
* **@lunora/seed:** upgraded to 1.0.0-alpha.259
* **@lunora/studio:** upgraded to 1.0.0-alpha.347
* **@visulima/colorize:** 2.1.1 → 3.0.0
* **@visulima/fs:** 6.0.29 → 7.0.0
* **@visulima/package:** 5.0.42 → 6.0.0

## @lunora/config [1.0.0-alpha.414](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.413...@lunora/config@1.0.0-alpha.414) (2026-10-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.360

## @lunora/config [1.0.0-alpha.413](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.412...@lunora/config@1.0.0-alpha.413) (2026-10-26)

### Performance Improvements

* drop unused TypeScript programs from dev startup binding scan ([#1349](https://github.com/anolilab/lunora/issues/1349)) ([8aa7725](https://github.com/anolilab/lunora/commit/8aa772521e2f101f5ad4585c49882df064ccaa8f))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.359

## @lunora/config [1.0.0-alpha.412](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.411...@lunora/config@1.0.0-alpha.412) (2026-10-26)

### Bug Fixes

* **config:** bound the binding-scan parse cache to one project ([#1345](https://github.com/anolilab/lunora/issues/1345)) ([a2c777e](https://github.com/anolilab/lunora/commit/a2c777ed4262a5aa33df6d580552f7aa1b2e731e))

### Performance Improvements

* **codegen:** cheaper codegen passes, no agent/seed graphs at load ([#1346](https://github.com/anolilab/lunora/issues/1346)) ([6df95da](https://github.com/anolilab/lunora/commit/6df95da21c42b2be079a968b90d9192c3808aff2))
* **vite:** stop repeating startup work per build pass and per save ([#1339](https://github.com/anolilab/lunora/issues/1339)) ([aaef949](https://github.com/anolilab/lunora/commit/aaef9498c186af4533789dc826d4ce84ee805691))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.358
* **@lunora/container:** upgraded to 1.0.0-alpha.93
* **@lunora/errors:** upgraded to 1.0.0-alpha.72
* **@lunora/seed:** upgraded to 1.0.0-alpha.258
* **@lunora/studio:** upgraded to 1.0.0-alpha.346

## @lunora/config [1.0.0-alpha.411](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.410...@lunora/config@1.0.0-alpha.411) (2026-10-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.357
* **@lunora/studio:** upgraded to 1.0.0-alpha.345

## @lunora/config [1.0.0-alpha.410](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.409...@lunora/config@1.0.0-alpha.410) (2026-10-26)

### Performance Improvements

* **cli:** cut codegen and ts-morph from the startup path ([#1338](https://github.com/anolilab/lunora/issues/1338)) ([c4d6061](https://github.com/anolilab/lunora/commit/c4d60616455fa86a6d668e247f6223774f352db5))

## @lunora/config [1.0.0-alpha.409](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.408...@lunora/config@1.0.0-alpha.409) (2026-10-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.355
* **@lunora/seed:** upgraded to 1.0.0-alpha.257
* **@lunora/studio:** upgraded to 1.0.0-alpha.344

## @lunora/config [1.0.0-alpha.408](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.407...@lunora/config@1.0.0-alpha.408) (2026-10-26)

### Bug Fixes

* **seed:** validator bounds, unique indexes and dangling FKs ([#1284](https://github.com/anolilab/lunora/issues/1284)) ([8ede8ab](https://github.com/anolilab/lunora/commit/8ede8abc2e7434bc71443ad95388315ff4ec7dee))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.354
* **@lunora/seed:** upgraded to 1.0.0-alpha.256
* **@lunora/studio:** upgraded to 1.0.0-alpha.343

## @lunora/config [1.0.0-alpha.407](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.406...@lunora/config@1.0.0-alpha.407) (2026-10-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.353
* **@lunora/container:** upgraded to 1.0.0-alpha.92
* **@lunora/errors:** upgraded to 1.0.0-alpha.71
* **@lunora/seed:** upgraded to 1.0.0-alpha.255
* **@lunora/studio:** upgraded to 1.0.0-alpha.342

## @lunora/config [1.0.0-alpha.406](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.405...@lunora/config@1.0.0-alpha.406) (2026-10-25)

### Bug Fixes

* **config:** celld audit fixes ([#1283](https://github.com/anolilab/lunora/issues/1283)) ([6fd7854](https://github.com/anolilab/lunora/commit/6fd78547928d41d3569ba71cf94683dac7f49b94))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.352
* **@lunora/seed:** upgraded to 1.0.0-alpha.254
* **@lunora/studio:** upgraded to 1.0.0-alpha.341

## @lunora/config [1.0.0-alpha.405](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.404...@lunora/config@1.0.0-alpha.405) (2026-10-25)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.340

## @lunora/config [1.0.0-alpha.404](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.403...@lunora/config@1.0.0-alpha.404) (2026-10-25)

### Bug Fixes

* bug, security and perf fixes from the 2026-10-19 audit ([#1272](https://github.com/anolilab/lunora/issues/1272)) ([7f9d455](https://github.com/anolilab/lunora/commit/7f9d455405fc23686ee253a404b7e231dc5bb702))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.351
* **@lunora/container:** upgraded to 1.0.0-alpha.91
* **@lunora/errors:** upgraded to 1.0.0-alpha.70
* **@lunora/seed:** upgraded to 1.0.0-alpha.253
* **@lunora/studio:** upgraded to 1.0.0-alpha.339

## @lunora/config [1.0.0-alpha.403](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.402...@lunora/config@1.0.0-alpha.403) (2026-10-24)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.350
* **@lunora/container:** upgraded to 1.0.0-alpha.90
* **@lunora/errors:** upgraded to 1.0.0-alpha.69
* **@lunora/seed:** upgraded to 1.0.0-alpha.252
* **@lunora/studio:** upgraded to 1.0.0-alpha.338

## @lunora/config [1.0.0-alpha.402](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.401...@lunora/config@1.0.0-alpha.402) (2026-10-23)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.337

## @lunora/config [1.0.0-alpha.401](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.400...@lunora/config@1.0.0-alpha.401) (2026-10-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.349
* **@lunora/seed:** upgraded to 1.0.0-alpha.251
* **@lunora/studio:** upgraded to 1.0.0-alpha.336

## @lunora/config [1.0.0-alpha.400](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.399...@lunora/config@1.0.0-alpha.400) (2026-10-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.348
* **@lunora/seed:** upgraded to 1.0.0-alpha.250
* **@lunora/studio:** upgraded to 1.0.0-alpha.335

## @lunora/config [1.0.0-alpha.399](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.398...@lunora/config@1.0.0-alpha.399) (2026-10-22)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.347
* **@lunora/seed:** upgraded to 1.0.0-alpha.249
* **@lunora/studio:** upgraded to 1.0.0-alpha.334

## @lunora/config [1.0.0-alpha.398](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.397...@lunora/config@1.0.0-alpha.398) (2026-10-22)

### Performance Improvements

* **config:** skip lib loading in the validator syntax check ([#1303](https://github.com/anolilab/lunora/issues/1303)) ([ebb62f6](https://github.com/anolilab/lunora/commit/ebb62f61520c9b60ab79c9ba2a9389f609b76172))

## @lunora/config [1.0.0-alpha.397](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.396...@lunora/config@1.0.0-alpha.397) (2026-10-22)

### Performance Improvements

* **config:** reuse codegen project for studio edits ([#1301](https://github.com/anolilab/lunora/issues/1301)) ([a990bb3](https://github.com/anolilab/lunora/commit/a990bb3015c27921863d32a329faaa43f30601d7))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.345

## @lunora/config [1.0.0-alpha.396](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.395...@lunora/config@1.0.0-alpha.396) (2026-10-22)

### Performance Improvements

* **codegen:** resolve relative targets with TypeScript's resolver, without a program ([#1299](https://github.com/anolilab/lunora/issues/1299)) ([d360cd8](https://github.com/anolilab/lunora/commit/d360cd814241787e9647c5d2562988b35dbebf27))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.344

## @lunora/config [1.0.0-alpha.395](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.394...@lunora/config@1.0.0-alpha.395) (2026-10-22)

### Bug Fixes

* **config:** parse a scan's candidate files in one project ([#1298](https://github.com/anolilab/lunora/issues/1298)) ([cf7113b](https://github.com/anolilab/lunora/commit/cf7113bbcc5be6281841df3adf45944ad1dcf8f1))

## @lunora/config [1.0.0-alpha.394](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.393...@lunora/config@1.0.0-alpha.394) (2026-10-22)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.343
* **@lunora/seed:** upgraded to 1.0.0-alpha.247
* **@lunora/studio:** upgraded to 1.0.0-alpha.332

## @lunora/config [1.0.0-alpha.393](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.392...@lunora/config@1.0.0-alpha.393) (2026-10-22)

### Features

* **vite:** write the server bundle's metafile for lunora build ([#1290](https://github.com/anolilab/lunora/issues/1290)) ([9f88e40](https://github.com/anolilab/lunora/commit/9f88e407777daaecec07363ddf733219327c7b73))

## @lunora/config [1.0.0-alpha.392](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.391...@lunora/config@1.0.0-alpha.392) (2026-10-21)

### Features

* **cli:** run the vite or rsbuild build before lunora build ([#1289](https://github.com/anolilab/lunora/issues/1289)) ([5a93210](https://github.com/anolilab/lunora/commit/5a9321020df6c55a50805745177e903fa90a4570))

## @lunora/config [1.0.0-alpha.391](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.390...@lunora/config@1.0.0-alpha.391) (2026-10-20)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.340
* **@lunora/container:** upgraded to 1.0.0-alpha.89
* **@lunora/errors:** upgraded to 1.0.0-alpha.68
* **@lunora/seed:** upgraded to 1.0.0-alpha.246
* **@lunora/studio:** upgraded to 1.0.0-alpha.331

## @lunora/config [1.0.0-alpha.390](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.389...@lunora/config@1.0.0-alpha.390) (2026-10-20)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.339
* **@lunora/studio:** upgraded to 1.0.0-alpha.330

## @lunora/config [1.0.0-alpha.389](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.388...@lunora/config@1.0.0-alpha.389) (2026-10-20)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.329

## @lunora/config [1.0.0-alpha.388](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.387...@lunora/config@1.0.0-alpha.388) (2026-10-20)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.338
* **@lunora/seed:** upgraded to 1.0.0-alpha.245
* **@lunora/studio:** upgraded to 1.0.0-alpha.328

## @lunora/config [1.0.0-alpha.387](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.386...@lunora/config@1.0.0-alpha.387) (2026-10-20)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.337
* **@lunora/container:** upgraded to 1.0.0-alpha.88
* **@lunora/seed:** upgraded to 1.0.0-alpha.244
* **@lunora/studio:** upgraded to 1.0.0-alpha.327

## @lunora/config [1.0.0-alpha.386](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.385...@lunora/config@1.0.0-alpha.386) (2026-10-20)

### Features

* **agent:** human-supplied secrets, sensitive-argument masking and usage metering ([#1251](https://github.com/anolilab/lunora/issues/1251)) ([85cb84b](https://github.com/anolilab/lunora/commit/85cb84b8afb23d7c3654d640eb2a5cd2492074df))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.336
* **@lunora/container:** upgraded to 1.0.0-alpha.87
* **@lunora/errors:** upgraded to 1.0.0-alpha.67
* **@lunora/seed:** upgraded to 1.0.0-alpha.243
* **@lunora/studio:** upgraded to 1.0.0-alpha.326

## @lunora/config [1.0.0-alpha.385](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.384...@lunora/config@1.0.0-alpha.385) (2026-10-20)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.335
* **@lunora/container:** upgraded to 1.0.0-alpha.86
* **@lunora/errors:** upgraded to 1.0.0-alpha.66
* **@lunora/seed:** upgraded to 1.0.0-alpha.242
* **@lunora/studio:** upgraded to 1.0.0-alpha.325

## @lunora/config [1.0.0-alpha.384](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.383...@lunora/config@1.0.0-alpha.384) (2026-10-20)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.324

## @lunora/config [1.0.0-alpha.383](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.382...@lunora/config@1.0.0-alpha.383) (2026-10-19)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.334
* **@lunora/container:** upgraded to 1.0.0-alpha.85
* **@lunora/errors:** upgraded to 1.0.0-alpha.65
* **@lunora/seed:** upgraded to 1.0.0-alpha.241
* **@lunora/studio:** upgraded to 1.0.0-alpha.323

## @lunora/config [1.0.0-alpha.382](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.381...@lunora/config@1.0.0-alpha.382) (2026-10-19)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.333
* **@lunora/container:** upgraded to 1.0.0-alpha.84
* **@lunora/errors:** upgraded to 1.0.0-alpha.64
* **@lunora/seed:** upgraded to 1.0.0-alpha.240
* **@lunora/studio:** upgraded to 1.0.0-alpha.322

## @lunora/config [1.0.0-alpha.381](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.380...@lunora/config@1.0.0-alpha.381) (2026-10-19)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.331
* **@lunora/studio:** upgraded to 1.0.0-alpha.321

## @lunora/config [1.0.0-alpha.380](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.379...@lunora/config@1.0.0-alpha.380) (2026-10-19)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.330
* **@lunora/container:** upgraded to 1.0.0-alpha.83
* **@lunora/errors:** upgraded to 1.0.0-alpha.63
* **@lunora/seed:** upgraded to 1.0.0-alpha.239
* **@lunora/studio:** upgraded to 1.0.0-alpha.320

## @lunora/config [1.0.0-alpha.379](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.378...@lunora/config@1.0.0-alpha.379) (2026-10-19)

### Features

* **cli:** add a cloudflare cost audit skill and a cron cadence lint ([#1269](https://github.com/anolilab/lunora/issues/1269)) ([365571a](https://github.com/anolilab/lunora/commit/365571a2c39e366e3ba9826ce5656ff1526d8015))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.329
* **@lunora/studio:** upgraded to 1.0.0-alpha.319

## @lunora/config [1.0.0-alpha.378](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.377...@lunora/config@1.0.0-alpha.378) (2026-10-19)

### Features

* **cli:** smoke-load lazy modules before deploy ([#1257](https://github.com/anolilab/lunora/issues/1257)) ([b758e17](https://github.com/anolilab/lunora/commit/b758e17a3e4fbae34f6830d1b4eee09d56e77b4e))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.328

## @lunora/config [1.0.0-alpha.377](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.376...@lunora/config@1.0.0-alpha.377) (2026-10-18)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.327
* **@lunora/seed:** upgraded to 1.0.0-alpha.238
* **@lunora/studio:** upgraded to 1.0.0-alpha.318

## @lunora/config [1.0.0-alpha.376](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.375...@lunora/config@1.0.0-alpha.376) (2026-10-18)

### Bug Fixes

* **config:** treat a stale wrangler login as logged out in dev ([#1256](https://github.com/anolilab/lunora/issues/1256)) ([8883eb4](https://github.com/anolilab/lunora/commit/8883eb4e90a4021395a121373afa119db6886be5))

## @lunora/config [1.0.0-alpha.375](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.374...@lunora/config@1.0.0-alpha.375) (2026-10-18)

### Features

* **cli:** provision KV and Hyperdrive bindings, and serve Hyperdrive from PGlite in dev ([#1242](https://github.com/anolilab/lunora/issues/1242)) ([1b38891](https://github.com/anolilab/lunora/commit/1b388917c15564a88693f41d204d458bfaf0d1b0))
* **config:** write the Artifacts binding and leave it out when logged out ([#1243](https://github.com/anolilab/lunora/issues/1243)) ([5e7f80f](https://github.com/anolilab/lunora/commit/5e7f80fb9b3f28868606455d9f48a05000e45162))


### Dependencies

* **@lunora/seed:** upgraded to 1.0.0-alpha.237
* **@lunora/studio:** upgraded to 1.0.0-alpha.317

## @lunora/config [1.0.0-alpha.374](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.373...@lunora/config@1.0.0-alpha.374) (2026-10-18)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.326
* **@lunora/seed:** upgraded to 1.0.0-alpha.236
* **@lunora/studio:** upgraded to 1.0.0-alpha.316

## @lunora/config [1.0.0-alpha.373](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.372...@lunora/config@1.0.0-alpha.373) (2026-10-18)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.325
* **@lunora/container:** upgraded to 1.0.0-alpha.82
* **@lunora/errors:** upgraded to 1.0.0-alpha.62
* **@lunora/seed:** upgraded to 1.0.0-alpha.235
* **@lunora/studio:** upgraded to 1.0.0-alpha.315

## @lunora/config [1.0.0-alpha.372](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.371...@lunora/config@1.0.0-alpha.372) (2026-10-18)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.324
* **@lunora/container:** upgraded to 1.0.0-alpha.81
* **@lunora/errors:** upgraded to 1.0.0-alpha.61
* **@lunora/seed:** upgraded to 1.0.0-alpha.234
* **@lunora/studio:** upgraded to 1.0.0-alpha.314

## @lunora/config [1.0.0-alpha.371](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.370...@lunora/config@1.0.0-alpha.371) (2026-10-18)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.323

## @lunora/config [1.0.0-alpha.370](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.369...@lunora/config@1.0.0-alpha.370) (2026-10-18)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.322
* **@lunora/container:** upgraded to 1.0.0-alpha.80
* **@lunora/errors:** upgraded to 1.0.0-alpha.60
* **@lunora/seed:** upgraded to 1.0.0-alpha.233
* **@lunora/studio:** upgraded to 1.0.0-alpha.313

## @lunora/config [1.0.0-alpha.369](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.368...@lunora/config@1.0.0-alpha.369) (2026-10-18)

### Bug Fixes

* **codegen:** address review of the lazy function registry ([#1236](https://github.com/anolilab/lunora/issues/1236)) ([#1239](https://github.com/anolilab/lunora/issues/1239)) ([424449a](https://github.com/anolilab/lunora/commit/424449a14263e4714fb19185c323cbb3892ac901))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.321
* **@lunora/seed:** upgraded to 1.0.0-alpha.232
* **@lunora/studio:** upgraded to 1.0.0-alpha.312

## @lunora/config [1.0.0-alpha.368](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.367...@lunora/config@1.0.0-alpha.368) (2026-10-18)

### Features

* **codegen:** load procedure modules on demand ([#1236](https://github.com/anolilab/lunora/issues/1236)) ([655247d](https://github.com/anolilab/lunora/commit/655247d2c806433e656aec35ec69e2fa5133071c))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.320
* **@lunora/studio:** upgraded to 1.0.0-alpha.311

## @lunora/config [1.0.0-alpha.367](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.366...@lunora/config@1.0.0-alpha.367) (2026-10-18)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.319
* **@lunora/container:** upgraded to 1.0.0-alpha.79
* **@lunora/errors:** upgraded to 1.0.0-alpha.59
* **@lunora/seed:** upgraded to 1.0.0-alpha.231
* **@lunora/studio:** upgraded to 1.0.0-alpha.310

## @lunora/config [1.0.0-alpha.366](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.365...@lunora/config@1.0.0-alpha.366) (2026-10-17)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.318

## @lunora/config [1.0.0-alpha.365](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.364...@lunora/config@1.0.0-alpha.365) (2026-10-17)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.317
* **@lunora/container:** upgraded to 1.0.0-alpha.78
* **@lunora/errors:** upgraded to 1.0.0-alpha.58
* **@lunora/seed:** upgraded to 1.0.0-alpha.230
* **@lunora/studio:** upgraded to 1.0.0-alpha.309

## @lunora/config [1.0.0-alpha.364](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.363...@lunora/config@1.0.0-alpha.364) (2026-10-17)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.316
* **@lunora/seed:** upgraded to 1.0.0-alpha.229
* **@lunora/studio:** upgraded to 1.0.0-alpha.308

## @lunora/config [1.0.0-alpha.363](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.362...@lunora/config@1.0.0-alpha.363) (2026-10-16)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.315
* **@lunora/seed:** upgraded to 1.0.0-alpha.228

## @lunora/config [1.0.0-alpha.362](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.361...@lunora/config@1.0.0-alpha.362) (2026-10-16)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.314
* **@lunora/seed:** upgraded to 1.0.0-alpha.227
* **@lunora/studio:** upgraded to 1.0.0-alpha.307

## @lunora/config [1.0.0-alpha.361](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.360...@lunora/config@1.0.0-alpha.361) (2026-10-16)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.306

## @lunora/config [1.0.0-alpha.360](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.359...@lunora/config@1.0.0-alpha.360) (2026-10-16)

### Performance Improvements

* **cli:** load commands on demand and keep ts-morph off the light import path ([#1224](https://github.com/anolilab/lunora/issues/1224)) ([695a17d](https://github.com/anolilab/lunora/commit/695a17d5255c650ff20d8618ff92d06ee729de9a))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.313

## @lunora/config [1.0.0-alpha.359](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.358...@lunora/config@1.0.0-alpha.359) (2026-10-16)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.312
* **@lunora/seed:** upgraded to 1.0.0-alpha.226
* **@lunora/studio:** upgraded to 1.0.0-alpha.305

## @lunora/config [1.0.0-alpha.358](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.357...@lunora/config@1.0.0-alpha.358) (2026-10-15)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.311
* **@lunora/seed:** upgraded to 1.0.0-alpha.225
* **@lunora/studio:** upgraded to 1.0.0-alpha.304

## @lunora/config [1.0.0-alpha.357](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.356...@lunora/config@1.0.0-alpha.357) (2026-10-15)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.310
* **@lunora/seed:** upgraded to 1.0.0-alpha.224
* **@lunora/studio:** upgraded to 1.0.0-alpha.303

## @lunora/config [1.0.0-alpha.356](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.355...@lunora/config@1.0.0-alpha.356) (2026-10-15)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.309
* **@lunora/seed:** upgraded to 1.0.0-alpha.223
* **@lunora/studio:** upgraded to 1.0.0-alpha.302

## @lunora/config [1.0.0-alpha.355](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.354...@lunora/config@1.0.0-alpha.355) (2026-10-15)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.308
* **@lunora/container:** upgraded to 1.0.0-alpha.76
* **@lunora/errors:** upgraded to 1.0.0-alpha.56
* **@lunora/seed:** upgraded to 1.0.0-alpha.222
* **@lunora/studio:** upgraded to 1.0.0-alpha.301

## @lunora/config [1.0.0-alpha.354](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.353...@lunora/config@1.0.0-alpha.354) (2026-10-15)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.307
* **@lunora/seed:** upgraded to 1.0.0-alpha.221

## @lunora/config [1.0.0-alpha.353](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.352...@lunora/config@1.0.0-alpha.353) (2026-10-15)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.306
* **@lunora/studio:** upgraded to 1.0.0-alpha.300

## @lunora/config [1.0.0-alpha.352](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.351...@lunora/config@1.0.0-alpha.352) (2026-10-15)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.304
* **@lunora/seed:** upgraded to 1.0.0-alpha.220
* **@lunora/studio:** upgraded to 1.0.0-alpha.299

## @lunora/config [1.0.0-alpha.351](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.350...@lunora/config@1.0.0-alpha.351) (2026-10-15)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.303
* **@lunora/seed:** upgraded to 1.0.0-alpha.219
* **@lunora/studio:** upgraded to 1.0.0-alpha.298

## @lunora/config [1.0.0-alpha.350](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.349...@lunora/config@1.0.0-alpha.350) (2026-10-15)

### Performance Improvements

* **cli:** memoise discovery and push secrets in one call ([#1196](https://github.com/anolilab/lunora/issues/1196)) ([94925fc](https://github.com/anolilab/lunora/commit/94925fcdb86d6f8c13c3208e4b2903e6102e20b2))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.302
* **@lunora/container:** upgraded to 1.0.0-alpha.75
* **@lunora/errors:** upgraded to 1.0.0-alpha.55
* **@lunora/seed:** upgraded to 1.0.0-alpha.218
* **@lunora/studio:** upgraded to 1.0.0-alpha.297

## @lunora/config [1.0.0-alpha.349](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.348...@lunora/config@1.0.0-alpha.349) (2026-10-14)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.296

## @lunora/config [1.0.0-alpha.348](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.347...@lunora/config@1.0.0-alpha.348) (2026-10-14)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.300
* **@lunora/seed:** upgraded to 1.0.0-alpha.217
* **@lunora/studio:** upgraded to 1.0.0-alpha.295

## @lunora/config [1.0.0-alpha.347](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.346...@lunora/config@1.0.0-alpha.347) (2026-10-14)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.299
* **@lunora/seed:** upgraded to 1.0.0-alpha.216
* **@lunora/studio:** upgraded to 1.0.0-alpha.294

## @lunora/config [1.0.0-alpha.346](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.345...@lunora/config@1.0.0-alpha.346) (2026-10-14)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.298
* **@lunora/seed:** upgraded to 1.0.0-alpha.215
* **@lunora/studio:** upgraded to 1.0.0-alpha.293

## @lunora/config [1.0.0-alpha.345](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.344...@lunora/config@1.0.0-alpha.345) (2026-10-14)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.292

## @lunora/config [1.0.0-alpha.344](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.343...@lunora/config@1.0.0-alpha.344) (2026-10-14)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.297
* **@lunora/container:** upgraded to 1.0.0-alpha.74
* **@lunora/errors:** upgraded to 1.0.0-alpha.54
* **@lunora/seed:** upgraded to 1.0.0-alpha.214
* **@lunora/studio:** upgraded to 1.0.0-alpha.291

## @lunora/config [1.0.0-alpha.343](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.342...@lunora/config@1.0.0-alpha.343) (2026-10-13)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.296
* **@lunora/seed:** upgraded to 1.0.0-alpha.213
* **@lunora/studio:** upgraded to 1.0.0-alpha.290

## @lunora/config [1.0.0-alpha.342](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.341...@lunora/config@1.0.0-alpha.342) (2026-10-13)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.295

## @lunora/config [1.0.0-alpha.341](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.340...@lunora/config@1.0.0-alpha.341) (2026-10-12)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.294
* **@lunora/container:** upgraded to 1.0.0-alpha.73
* **@lunora/errors:** upgraded to 1.0.0-alpha.53
* **@lunora/seed:** upgraded to 1.0.0-alpha.212
* **@lunora/studio:** upgraded to 1.0.0-alpha.289

## @lunora/config [1.0.0-alpha.340](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.339...@lunora/config@1.0.0-alpha.340) (2026-10-12)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.293
* **@lunora/seed:** upgraded to 1.0.0-alpha.211
* **@lunora/studio:** upgraded to 1.0.0-alpha.288

## @lunora/config [1.0.0-alpha.339](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.338...@lunora/config@1.0.0-alpha.339) (2026-10-12)

### Bug Fixes

* close audit findings from the 2026-10-10 review ([#1129](https://github.com/anolilab/lunora/issues/1129)) ([9acca87](https://github.com/anolilab/lunora/commit/9acca8722e592f61060f872e1906af1e5f44fb62))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.292
* **@lunora/seed:** upgraded to 1.0.0-alpha.210
* **@lunora/studio:** upgraded to 1.0.0-alpha.287

## @lunora/config [1.0.0-alpha.338](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.337...@lunora/config@1.0.0-alpha.338) (2026-10-11)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.286

## @lunora/config [1.0.0-alpha.337](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.336...@lunora/config@1.0.0-alpha.337) (2026-10-10)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.285

## @lunora/config [1.0.0-alpha.336](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.335...@lunora/config@1.0.0-alpha.336) (2026-10-10)

### Bug Fixes

* **dev:** drop the ai binding without a cf login ([#1097](https://github.com/anolilab/lunora/issues/1097)) ([2844e76](https://github.com/anolilab/lunora/commit/2844e76e381effe33054018417ae392979a28da2))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.291
* **@lunora/seed:** upgraded to 1.0.0-alpha.209

## @lunora/config [1.0.0-alpha.335](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.334...@lunora/config@1.0.0-alpha.335) (2026-10-10)

### Bug Fixes

* **cli,config:** harden cloudflare profile and tidy reconcile target ([#1096](https://github.com/anolilab/lunora/issues/1096)) ([17dea79](https://github.com/anolilab/lunora/commit/17dea79aba2b64a748374d54a84812b9cb410ecf))

## @lunora/config [1.0.0-alpha.334](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.333...@lunora/config@1.0.0-alpha.334) (2026-10-10)

### Features

* **config:** enable upload_source_maps on the cloudflare target ([#1094](https://github.com/anolilab/lunora/issues/1094)) ([4a22914](https://github.com/anolilab/lunora/commit/4a22914343d6464b2c84e9a3b68fd6e3234db006))

## @lunora/config [1.0.0-alpha.333](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.332...@lunora/config@1.0.0-alpha.333) (2026-10-10)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.290
* **@lunora/seed:** upgraded to 1.0.0-alpha.208
* **@lunora/studio:** upgraded to 1.0.0-alpha.284

## @lunora/config [1.0.0-alpha.332](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.331...@lunora/config@1.0.0-alpha.332) (2026-10-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.289

## @lunora/config [1.0.0-alpha.331](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.330...@lunora/config@1.0.0-alpha.331) (2026-10-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.287
* **@visulima/fs:** 6.0.28 → 6.0.29
* **@visulima/package:** 5.0.41 → 5.0.42

## @lunora/config [1.0.0-alpha.330](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.329...@lunora/config@1.0.0-alpha.330) (2026-10-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.285

## @lunora/config [1.0.0-alpha.329](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.328...@lunora/config@1.0.0-alpha.329) (2026-10-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.284
* **@lunora/container:** upgraded to 1.0.0-alpha.72
* **@lunora/seed:** upgraded to 1.0.0-alpha.207

## @lunora/config [1.0.0-alpha.328](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.327...@lunora/config@1.0.0-alpha.328) (2026-10-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.283
* **@lunora/studio:** upgraded to 1.0.0-alpha.281

## @lunora/config [1.0.0-alpha.327](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.326...@lunora/config@1.0.0-alpha.327) (2026-10-09)

### Bug Fixes

* **config:** carry a top-level service entrypoint into the env copies ([#1064](https://github.com/anolilab/lunora/issues/1064)) ([1791189](https://github.com/anolilab/lunora/commit/1791189866aea6600f16a3ac02f0c2cda4f2065d))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.282
* **@lunora/seed:** upgraded to 1.0.0-alpha.206
* **@lunora/studio:** upgraded to 1.0.0-alpha.280

## @lunora/config [1.0.0-alpha.326](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.325...@lunora/config@1.0.0-alpha.326) (2026-10-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.281
* **@lunora/seed:** upgraded to 1.0.0-alpha.205

## @lunora/config [1.0.0-alpha.325](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.324...@lunora/config@1.0.0-alpha.325) (2026-10-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.280
* **@lunora/seed:** upgraded to 1.0.0-alpha.204
* **@lunora/studio:** upgraded to 1.0.0-alpha.279

## @lunora/config [1.0.0-alpha.324](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.323...@lunora/config@1.0.0-alpha.324) (2026-10-08)

### Bug Fixes

* **queue:** route renamed queues, add maxConcurrency, type ctx.queues ([#1041](https://github.com/anolilab/lunora/issues/1041)) ([57c6a86](https://github.com/anolilab/lunora/commit/57c6a867ca68630d8662fe78196c4afa6cf35517))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.279
* **@lunora/seed:** upgraded to 1.0.0-alpha.203
* **@lunora/studio:** upgraded to 1.0.0-alpha.278

## @lunora/config [1.0.0-alpha.323](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.322...@lunora/config@1.0.0-alpha.323) (2026-10-08)

### Bug Fixes

* **notify:** errors range, per-message urgency, channel secrets, SW hang ([#1043](https://github.com/anolilab/lunora/issues/1043)) ([f0e6b1c](https://github.com/anolilab/lunora/commit/f0e6b1cea73d9f5f05b793a1ebf79306e159c148))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.278
* **@lunora/container:** upgraded to 1.0.0-alpha.71
* **@lunora/errors:** upgraded to 1.0.0-alpha.52
* **@lunora/seed:** upgraded to 1.0.0-alpha.202
* **@lunora/studio:** upgraded to 1.0.0-alpha.277

## @lunora/config [1.0.0-alpha.322](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.321...@lunora/config@1.0.0-alpha.322) (2026-10-08)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.277
* **@lunora/seed:** upgraded to 1.0.0-alpha.201
* **@lunora/studio:** upgraded to 1.0.0-alpha.276

## @lunora/config [1.0.0-alpha.321](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.320...@lunora/config@1.0.0-alpha.321) (2026-10-07)

### Bug Fixes

* **config:** index optional vector metadata columns by their inner kind ([#1034](https://github.com/anolilab/lunora/issues/1034)) ([4149265](https://github.com/anolilab/lunora/commit/41492657dbbcacb0dff004d95ca44e4b1d107836)), closes [#1033](https://github.com/anolilab/lunora/issues/1033)

## @lunora/config [1.0.0-alpha.320](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.319...@lunora/config@1.0.0-alpha.320) (2026-10-07)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.276
* **@lunora/studio:** upgraded to 1.0.0-alpha.275

## @lunora/config [1.0.0-alpha.319](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.318...@lunora/config@1.0.0-alpha.319) (2026-10-07)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.275
* **@lunora/seed:** upgraded to 1.0.0-alpha.200
* **@lunora/studio:** upgraded to 1.0.0-alpha.274

## @lunora/config [1.0.0-alpha.318](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.317...@lunora/config@1.0.0-alpha.318) (2026-10-07)

### Bug Fixes

* **config:** scaffold only the imported payment adapter's secrets ([#1026](https://github.com/anolilab/lunora/issues/1026)) ([05173b1](https://github.com/anolilab/lunora/commit/05173b15aa1c72866e96284fffe6e9da5ed67fc9))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.274
* **@lunora/seed:** upgraded to 1.0.0-alpha.199
* **@lunora/studio:** upgraded to 1.0.0-alpha.273

## @lunora/config [1.0.0-alpha.317](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.316...@lunora/config@1.0.0-alpha.317) (2026-10-07)

### Features

* **cli:** check artifacts namespace jurisdiction on deploy ([#1017](https://github.com/anolilab/lunora/issues/1017)) ([2a53718](https://github.com/anolilab/lunora/commit/2a53718e565c5b0f322b29915248940ab2b34e48))
* **codegen:** discover queues declared in a module's queues.ts ([#1018](https://github.com/anolilab/lunora/issues/1018)) ([f5dc76c](https://github.com/anolilab/lunora/commit/f5dc76c6acdde00f6bae02e4b56852619feedb16))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.273
* **@lunora/seed:** upgraded to 1.0.0-alpha.198
* **@lunora/studio:** upgraded to 1.0.0-alpha.272

## @lunora/config [1.0.0-alpha.316](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.315...@lunora/config@1.0.0-alpha.316) (2026-10-06)

### Features

* **platform-celld:** publish the package and test against celld v0.6.1 ([#1013](https://github.com/anolilab/lunora/issues/1013)) ([e695d1c](https://github.com/anolilab/lunora/commit/e695d1ccf114755b1d8169d6ce635487eef11bbb))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.272
* **@lunora/seed:** upgraded to 1.0.0-alpha.197
* **@lunora/studio:** upgraded to 1.0.0-alpha.271

## @lunora/config [1.0.0-alpha.315](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.314...@lunora/config@1.0.0-alpha.315) (2026-10-06)

### ⚠ BREAKING CHANGES

* **codegen:** an app whose only import of a capability package names
allowlisted helpers no longer gets ctx.<prop> emitted or the binding
inferred by @lunora/config; import the factory or read ctx.<prop> to keep it.

Plan 447 ships; remove it and its plans/README.md row.


Claude-Session: https://claude.ai/code/session_019eqAUAYWECEXnGUUr8A1Fr

Co-authored-by: Daniel Bannert <daniel.bannert@corify.de>
Co-authored-by: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

### Bug Fixes

* **codegen:** don't gate binding-free capability helpers ([#1012](https://github.com/anolilab/lunora/issues/1012)) ([79dfe5b](https://github.com/anolilab/lunora/commit/79dfe5b86cf7f647d60e8f0ea7ef32a47e0b9df3))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.271

## @lunora/config [1.0.0-alpha.314](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.313...@lunora/config@1.0.0-alpha.314) (2026-10-06)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.270
* **@lunora/seed:** upgraded to 1.0.0-alpha.196
* **@lunora/studio:** upgraded to 1.0.0-alpha.270

## @lunora/config [1.0.0-alpha.313](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.312...@lunora/config@1.0.0-alpha.313) (2026-10-06)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.269
* **@lunora/seed:** upgraded to 1.0.0-alpha.195
* **@lunora/studio:** upgraded to 1.0.0-alpha.269

## @lunora/config [1.0.0-alpha.312](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.311...@lunora/config@1.0.0-alpha.312) (2026-10-06)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.268
* **@lunora/seed:** upgraded to 1.0.0-alpha.194
* **@lunora/studio:** upgraded to 1.0.0-alpha.268

## @lunora/config [1.0.0-alpha.311](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.310...@lunora/config@1.0.0-alpha.311) (2026-10-06)

### Features

* durable object class budget check and opt-in merged class ([#995](https://github.com/anolilab/lunora/issues/995)) ([fa5a78e](https://github.com/anolilab/lunora/commit/fa5a78ed39f03c5d39c9d209fc83c49f27bdb6f7))

### Code Refactoring

* **cli:** read package manifests through shared visulima helpers ([#994](https://github.com/anolilab/lunora/issues/994)) ([dd9891e](https://github.com/anolilab/lunora/commit/dd9891e704fb70eb65b2e1be74038331a7857f7a))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.267
* **@lunora/studio:** upgraded to 1.0.0-alpha.267

## @lunora/config [1.0.0-alpha.310](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.309...@lunora/config@1.0.0-alpha.310) (2026-10-06)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.266

## @lunora/config [1.0.0-alpha.309](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.308...@lunora/config@1.0.0-alpha.309) (2026-10-05)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.266

## @lunora/config [1.0.0-alpha.308](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.307...@lunora/config@1.0.0-alpha.308) (2026-10-05)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.265
* **@lunora/seed:** upgraded to 1.0.0-alpha.193
* **@lunora/studio:** upgraded to 1.0.0-alpha.265
* **dotenv:** 17.4.2 → 18.0.5
* **@visulima/package:** 5.0.32 → 5.0.41

## @lunora/config [1.0.0-alpha.307](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.306...@lunora/config@1.0.0-alpha.307) (2026-10-05)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.264
* **@lunora/seed:** upgraded to 1.0.0-alpha.192
* **@lunora/studio:** upgraded to 1.0.0-alpha.264

## @lunora/config [1.0.0-alpha.306](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.305...@lunora/config@1.0.0-alpha.306) (2026-10-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.263
* **@lunora/seed:** upgraded to 1.0.0-alpha.191
* **@lunora/studio:** upgraded to 1.0.0-alpha.263

## @lunora/config [1.0.0-alpha.305](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.304...@lunora/config@1.0.0-alpha.305) (2026-10-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.262
* **@lunora/seed:** upgraded to 1.0.0-alpha.190
* **@lunora/studio:** upgraded to 1.0.0-alpha.262

## @lunora/config [1.0.0-alpha.304](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.303...@lunora/config@1.0.0-alpha.304) (2026-10-04)

### Features

* **cli:** warn when a project has a cloudflare cli config ([#965](https://github.com/anolilab/lunora/issues/965)) ([070d20d](https://github.com/anolilab/lunora/commit/070d20d3d139d012b93410f9d8fb519305e30e38)), closes [#964](https://github.com/anolilab/lunora/issues/964) [#964](https://github.com/anolilab/lunora/issues/964)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.261
* **@lunora/seed:** upgraded to 1.0.0-alpha.189
* **@lunora/studio:** upgraded to 1.0.0-alpha.261

## @lunora/config [1.0.0-alpha.303](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.302...@lunora/config@1.0.0-alpha.303) (2026-10-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.260
* **@lunora/seed:** upgraded to 1.0.0-alpha.188
* **@lunora/studio:** upgraded to 1.0.0-alpha.260

## @lunora/config [1.0.0-alpha.302](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.301...@lunora/config@1.0.0-alpha.302) (2026-10-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.259
* **@lunora/seed:** upgraded to 1.0.0-alpha.187

## @lunora/config [1.0.0-alpha.301](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.300...@lunora/config@1.0.0-alpha.301) (2026-10-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.258
* **@lunora/seed:** upgraded to 1.0.0-alpha.186
* **@lunora/studio:** upgraded to 1.0.0-alpha.259

## @lunora/config [1.0.0-alpha.300](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.299...@lunora/config@1.0.0-alpha.300) (2026-10-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.257
* **@lunora/seed:** upgraded to 1.0.0-alpha.185
* **@lunora/studio:** upgraded to 1.0.0-alpha.258

## @lunora/config [1.0.0-alpha.299](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.298...@lunora/config@1.0.0-alpha.299) (2026-10-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.256
* **@lunora/seed:** upgraded to 1.0.0-alpha.184
* **@lunora/studio:** upgraded to 1.0.0-alpha.257

## @lunora/config [1.0.0-alpha.298](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.297...@lunora/config@1.0.0-alpha.298) (2026-10-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.255
* **@lunora/seed:** upgraded to 1.0.0-alpha.183

## @lunora/config [1.0.0-alpha.297](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.296...@lunora/config@1.0.0-alpha.297) (2026-10-03)

### ⚠ BREAKING CHANGES

* capability inference and the codegen probe surface changed.

### Features

* **cli:** add lunora dev --tunnel via cloudflare quick tunnels ([#941](https://github.com/anolilab/lunora/issues/941)) ([1446ad1](https://github.com/anolilab/lunora/commit/1446ad1f290f56f54de54b055d873ae434d3bdd7))

### Bug Fixes

* capability inference follow-up to [#945](https://github.com/anolilab/lunora/issues/945) ([#950](https://github.com/anolilab/lunora/issues/950)) ([e6c762e](https://github.com/anolilab/lunora/commit/e6c762e67e12aa15fb1f7ae1311c420d500f0d0b))
* follow-ups to the cloudflare limits and ray id reviews ([#942](https://github.com/anolilab/lunora/issues/942), [#943](https://github.com/anolilab/lunora/issues/943)) ([#949](https://github.com/anolilab/lunora/issues/949)) ([34a4597](https://github.com/anolilab/lunora/commit/34a4597a14128ea2e48d52d101d0fbbf9b61e932)), closes [#944](https://github.com/anolilab/lunora/issues/944) [#944](https://github.com/anolilab/lunora/issues/944)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.254
* **@lunora/container:** upgraded to 1.0.0-alpha.69
* **@lunora/seed:** upgraded to 1.0.0-alpha.182
* **@lunora/studio:** upgraded to 1.0.0-alpha.256

## @lunora/config [1.0.0-alpha.296](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.295...@lunora/config@1.0.0-alpha.296) (2026-10-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.253
* **@lunora/seed:** upgraded to 1.0.0-alpha.181
* **@lunora/studio:** upgraded to 1.0.0-alpha.255

## @lunora/config [1.0.0-alpha.295](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.294...@lunora/config@1.0.0-alpha.295) (2026-10-03)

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

* **@lunora/codegen:** upgraded to 1.0.0-alpha.252
* **@lunora/container:** upgraded to 1.0.0-alpha.68
* **@lunora/errors:** upgraded to 1.0.0-alpha.50
* **@lunora/seed:** upgraded to 1.0.0-alpha.180
* **@lunora/studio:** upgraded to 1.0.0-alpha.254

## @lunora/config [1.0.0-alpha.294](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.293...@lunora/config@1.0.0-alpha.294) (2026-10-03)

### Features

* cloudflare changelog 2026-10-01/02 parity ([#923](https://github.com/anolilab/lunora/issues/923)) ([23287d9](https://github.com/anolilab/lunora/commit/23287d97c0e041e35d7a000b5b0fbce79fbbb732))
* fetch-only service entrypoints, ctx.services test fakes, resumable upload docs ([#938](https://github.com/anolilab/lunora/issues/938)) ([6b3ff8a](https://github.com/anolilab/lunora/commit/6b3ff8a2728663e053587ee03f9b8a059bcc1177))

### Bug Fixes

* cloudflare oct 2026 limits + observability block ([#942](https://github.com/anolilab/lunora/issues/942)) ([6145c8c](https://github.com/anolilab/lunora/commit/6145c8cfd7d5ca5fb7ff1eb1a862b93c8bc5657e))

### Code Refactoring

* **codegen:** capability-table follow-up and config binding inference fix ([#945](https://github.com/anolilab/lunora/issues/945)) ([66b7d12](https://github.com/anolilab/lunora/commit/66b7d12d905bc98132f72c621e2823d6b1e2bcd7))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.251
* **@lunora/container:** upgraded to 1.0.0-alpha.67
* **@lunora/seed:** upgraded to 1.0.0-alpha.179
* **@lunora/studio:** upgraded to 1.0.0-alpha.253

## @lunora/config [1.0.0-alpha.293](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.292...@lunora/config@1.0.0-alpha.293) (2026-10-02)

### Bug Fixes

* services dev session, rpc fetch binding, and docs/codegen nits ([#935](https://github.com/anolilab/lunora/issues/935)) ([b89bbd3](https://github.com/anolilab/lunora/commit/b89bbd34c0a8d83cd8eae3d60abda3fe7cacdb88))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.248
* **@lunora/seed:** upgraded to 1.0.0-alpha.178
* **@lunora/studio:** upgraded to 1.0.0-alpha.250

## @lunora/config [1.0.0-alpha.292](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.291...@lunora/config@1.0.0-alpha.292) (2026-10-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.247
* **@lunora/container:** upgraded to 1.0.0-alpha.65
* **@lunora/seed:** upgraded to 1.0.0-alpha.177
* **@lunora/studio:** upgraded to 1.0.0-alpha.249

## @lunora/config [1.0.0-alpha.291](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.290...@lunora/config@1.0.0-alpha.291) (2026-10-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.246
* **@lunora/seed:** upgraded to 1.0.0-alpha.176
* **@lunora/studio:** upgraded to 1.0.0-alpha.248

## @lunora/config [1.0.0-alpha.290](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.289...@lunora/config@1.0.0-alpha.290) (2026-10-02)

### Features

* **codegen:** typed service bindings to sibling workers ([#918](https://github.com/anolilab/lunora/issues/918)) ([e57cf93](https://github.com/anolilab/lunora/commit/e57cf930ea443c21b1d1d6abf2600d031f010c5c))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.245
* **@lunora/seed:** upgraded to 1.0.0-alpha.175
* **@lunora/studio:** upgraded to 1.0.0-alpha.247

## @lunora/config [1.0.0-alpha.289](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.288...@lunora/config@1.0.0-alpha.289) (2026-10-01)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.244
* **@lunora/seed:** upgraded to 1.0.0-alpha.174
* **@lunora/studio:** upgraded to 1.0.0-alpha.246

## @lunora/config [1.0.0-alpha.288](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.287...@lunora/config@1.0.0-alpha.288) (2026-10-01)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.243
* **@lunora/seed:** upgraded to 1.0.0-alpha.173
* **@lunora/studio:** upgraded to 1.0.0-alpha.245

## @lunora/config [1.0.0-alpha.287](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.286...@lunora/config@1.0.0-alpha.287) (2026-09-30)

### Features

* cloudflare parity 1/3 — workflows, containers, browser run, tracing, ai, bindings ([#914](https://github.com/anolilab/lunora/issues/914)) ([e5297a9](https://github.com/anolilab/lunora/commit/e5297a97527f0863457e234e739a554b466750d1))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.242
* **@lunora/container:** upgraded to 1.0.0-alpha.64
* **@lunora/errors:** upgraded to 1.0.0-alpha.48
* **@lunora/seed:** upgraded to 1.0.0-alpha.172
* **@lunora/studio:** upgraded to 1.0.0-alpha.244

## @lunora/config [1.0.0-alpha.286](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.285...@lunora/config@1.0.0-alpha.286) (2026-09-30)

### ⚠ BREAKING CHANGES

* `EmitAppOptions.tableNames` is replaced by `tables`
(`{ name, shardMode }[]`).

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* fix(runtime): resolve the shard registry stub per call

createDynamicShardRegistry cached its registry stub for its lifetime, and
the generated worker builds its options once per isolate. workerd refuses
I/O on a stub created during a different request, so every request after
the first failed with "Cannot perform I/O on behalf of a different request".

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* feat(do): register written .shardBy() tables with the shard registry

A Durable Object namespace cannot be enumerated, so cross-shard export,
CDC sync and migrations only reach the shards ShardRegistryDO lists, and
nothing ever registered one. After a write flushes, ShardDO now registers
its key for each `.shardBy()` table it touched, once per table per
instance, through a `shardRegistry()` hook the generated subclass
overrides. The stub is pinned to the DO's own jurisdiction (via the new
shard-engine `stubByName`, split out of `siblingStub`). A failed
registration is logged and retried on the next write, never thrown at a
caller whose write already committed.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* feat(codegen): wire the shard registry into generated apps

For a schema with `.shardBy()` tables, codegen now emits:

- `.shardRegistry((env) => env.SHARD_REGISTRY)` on the app builder, which
  feeds the namespace to the shard (so it registers what it writes) and
  gives the worker a coordinator over `createDynamicShardRegistry`, so
  export, CDC sync and migrations reach every registered shard;
- `_generated/shardRegistry.ts`, re-exporting `ShardRegistryDO`.

As with the scheduler module, the file's existence drives the rest:
`@lunora/vite` composes `.shardRegistry(...)` and star-re-exports the class
into `virtual:lunora/worker`, and `@lunora/config` maps `ShardRegistryDO`
to `SHARD_REGISTRY` so `lunora dev` reconciles the binding and migration.
The default registry's refusal now names `.shardRegistry(...)`.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* feat(templates): bind the shard registry in every .shardBy() starter

All 14 templates shard `messages` by `channelId`, so a fresh app's
`lunora export` and backups refused it. Each now binds SHARD_REGISTRY to
ShardRegistryDO in its v1 migration; hand-written entries declare
`.shardRegistry(...)` and export the class, while `virtual:lunora/worker`
templates get both from the composed entry. The playground is wired the
same way, with the class added in a v2 migration.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* docs(docs): document the shard registry

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* fix(do): keep replicas and relays out of the shard registry

A read replica (`<owner>::replica::<region>`) or relay is a ShardDO in the
same namespace, and a replica's CDC apply flushes like any write, so it
registered itself as a shard. It refuses admin RPCs with 421, so every
later export, backup and migration of that table failed with a 502.

Registration now also runs past the response (deferPastResponse) instead
of on the write's tail, claims each table before the round trip so
concurrent first writes send one request, bounds the request with a 5s
timeout, and backs off 30s after a failure. The /register call moves into
shard-registry-do next to the route it targets.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* fix(runtime): settle the export fan-out before committing a status

Export now runs its shard-local fan-out (prepareExportRows) before it
builds the Response, so a failed shard answers 502 and a `.shardBy()`
table the default registry cannot list answers 400, instead of a 200
whose body ends early. That replaces the separate discovery pre-check.

The default registry answers a root (or undeclared) table with the
default shard itself rather than an empty list, because fan-out, rank and
shard traffic have no empty-list fallback and reached no shard at all.
Its refusal now names the unbound SHARD_REGISTRY case. `requireCoordinator`
in the orchestration routes became `assertAdminPost`, which is all it did.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* fix(cli): only blame the dev server for an unreachable local worker

adminFetch now adds the "is the dev server running?" hint only for a
loopback target, and rethrows anything that is not a network TypeError
(an abort, a timeout) as it is. It takes the admin commands' own init
shape, so the call sites lose their casts, and backup's PITR/prune legs
use it too. The six `typeof fetchImpl` guards it made unreachable are
gone. `lunora import` now says no batch was acknowledged, not that no
row was written, and keeps the resume advice.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* refactor(codegen): one isShardByTable check and a fragment module

`isShardByTable` in ir.ts replaces four spellings of the `.shardBy()`
check. The shard registry's config field, constant and override move into
`emitShardRegistryFragments` (shard-bindings), which brings shard.ts back
under 1k lines. `EmitAppOptions.tables` is `Pick<TableIR, ...>` and
`emitShardRegistry` takes the table list instead of two booleans.
Orphaned and inaccurate comments in emit-app are fixed. Config derives the
composed entry's framework DOs from one module-to-class map.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* docs: state the shard-registry mapping on every host

Node and celld capability notes now say where fan-out shard keys come
from (the Node host's own registry; ShardRegistryDO on celld). Templates
and the playground export ShardRegistryDO from the generated
shardRegistry module the docs show, and analog/nuxt forward it from their
server module. The sharding docs note that a key is never removed and
that the 30s delay applies to every worker.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* feat: prune empty shards from the shard registry

A shard key stayed registered after its shard emptied, so every export,
backup, CDC sync and migration kept visiting it. `lunora shards prune`
(POST /_lunora/admin/shard-registry/prune) asks every registered shard to
release the `.shardBy()` tables it holds no rows of.

The shard decides, through a new `__lunora_admin__:releaseShardRegistration`
RPC: its emptiness check and unregister run on the same chain as its own
registrations, and clearing the table's claim means a write that lands
mid-prune registers again after the unregister. A caller-side probe then
delete could hide a shard written in between. An unreachable shard keeps
its entries and the route answers 207 (the CLI exits 1); `--dry-run`
reports without touching the registry. A caching registry is invalidated
for the released tables, via a new optional `ShardRegistry.invalidate`.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* fix: green the lint and template-entry CI jobs

- playground: order the `ShardRegistryDO` re-export the way
  perfectionist/sort-exports wants.
- vis-templates: the Nitro entry test swapped only the first
  `"./lunora/server"` specifier, and the analog/nuxt entries now re-export
  `ShardRegistryDO` from it too. Swap every occurrence, stub the class,
  and assert the entry exports it.
- do: skip the registry step entirely on a shard with no registry, so a
  write flush there does no extra promise work.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

### Bug Fixes

* make admin data commands work on builder and sharded apps ([#912](https://github.com/anolilab/lunora/issues/912)) ([39c9f8c](https://github.com/anolilab/lunora/commit/39c9f8ce03f5c6ab1b0ccaca8a7e3254b227b02b))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.241
* **@lunora/seed:** upgraded to 1.0.0-alpha.171
* **@lunora/studio:** upgraded to 1.0.0-alpha.243

## @lunora/config [1.0.0-alpha.285](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.284...@lunora/config@1.0.0-alpha.285) (2026-09-30)

### ⚠ BREAKING CHANGES

* **ai:** `ctx.ai` is no longer present on query and mutation contexts at
runtime. Code reaching it through a cast from a query or mutation now gets
`undefined`; move the inference into an action.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(platform): state ai gateway routing in the capability matrix

The `ai` rating now covers the `<provider>/<model>` and `dynamic/<route>` ids
`ctx.ai.model()` routes through AI Gateway: native on Cloudflare over the same
`AI` binding, and part of the existing `unsupported` rating on node and celld,
which have no gateway (or `env.AI` binding) to route through.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* feat(cli): add ai gateway provisioning and doctor checks

Add `lunora ai gateway`, which creates (or reuses) a Cloudflare AI Gateway over
the REST API (POST/GET /accounts/{account_id}/ai-gateway/gateways) and writes
LUNORA_AI_GATEWAY_ID + LUNORA_AI_GATEWAY_ACCOUNT_ID into the wrangler `vars`,
preserving comments. The id defaults to the worker name (--id overrides); log
collection is on by default (--no-logs turns it off); --dry-run makes no API
call and edits nothing. Credentials come from CLOUDFLARE_API_TOKEN and
CLOUDFLARE_ACCOUNT_ID (falling back to wrangler `account_id`).

`lunora doctor` gains three codes: ai-binding-missing (warn),
ai-gateway-token-unused (warn) and ai-gateway-default (info).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* feat(studio): add ai usage panel

New Observability page (tab `aiUsage`) showing what ctx.ai.model(...) calls cost:
total spend, input/output tokens and call count, a per-minute cost sparkline, breakdowns
by function path and by model, and the recent ai.generate / ai.stream calls linking
through to their trace.

Totals read the durable gen_ai.usage.{input_tokens,output_tokens,cost} counter series
from getMetricHistory: bucket `sum` is the tokens/USD spent, bucket `count` the calls
(one ctx.metrics.count per call). Calls = max(input count, output count) so a call
reporting both is not counted twice. Cost stays split by lunora.usage.cost.source;
estimated (or unlabelled) cost is always marked "Estimated" and never shown as
provider-reported. With no history yet, totals fall back to the live trace ring and
the page says they reset on hibernation.

The pure fold lives in features/ai-usage/ai-usage.ts with unit tests in the node
`unit` project.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* feat(ai): route provider slugs to a self-hosted proxy off cloudflare

LUNORA_AI_PROXY_URL (+ LUNORA_AI_PROXY_TOKEN) points ctx.ai at any
OpenAI-compatible proxy (LiteLLM, OpenRouter, your own). "<provider>/<model>"
slugs go there unchanged instead of AI Gateway, and no AI binding is needed, so
ctx.ai works on celld. @cf/... ids and ctx.ai.run still need the binding.

celld's `ai` capability moves from unsupported to emulated, so codegen emits
ctx.ai there again. lunora doctor skips the binding and default-gateway checks
when the proxy var is set.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* fix(ai): settle stream spans on cancel and share usage accounting

- Stream telemetry re-emits parts through a ReadableStream, so an ai.stream span closes on
  consumer cancel and fails on an upstream error; a TransformStream's flush never ran on
  either, leaving the span and its gen_ai.usage counters pending forever.
- recordUsage/modelIdOf live in usage.ts and are shared with defineRag, whose embeds now
  also count into ctx.metrics (RagContext.metrics), so RAG spend reaches the durable
  history. The duplicate EmbedSpan/EmbedTracer types are gone in favour of AiSpan/AiTracer.
- The binding path selects the gateway by LUNORA_AI_GATEWAY_ID alone; the account id is
  only needed for a bring-your-own provider's baseURL.
- No per-call slug metadata on top of an explicit gateway's own, which could exceed AI
  Gateway's 5-key limit and get the whole object rejected.
- createAi no longer throws without a binding, provider or proxy: it returns a facade whose
  calls throw one directed error (embeddings and ai.run included), so codegen always emits
  createAi and drops its aiStub.
- node rates ai as emulated through LUNORA_AI_PROXY_URL, like celld.
- Docs: unified-catalog providers are paid through Unified Billing on the run path; keys
  stored on the gateway apply only to gateway-path providers.
* **ai:** createAi({}) returns a throwing facade instead of throwing at construction.
Every ctx.ai app now bundles @ai-sdk/openai and @ai-sdk/anthropic.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* fix(cli): align ai doctor checks with the runtime

- ai-gateway-token-unused now fires whenever ctx.ai is used with LUNORA_AI_GATEWAY_TOKEN set:
  the Workers AI binding cannot send it, with or without a gateway id.
- The checks read top-level vars, env.<name>.vars and .dev.vars, so a proxy or gateway id
  set outside top-level vars no longer triggers a spurious finding.
- Binding inference runs once in runDoctor and feeds both the export and AI checks.
- WranglerConfig types the `ai` binding; the env var names live in one CLI module.
- `lunora ai gateway` reuses @lunora/config's applyModify (now exported from
  @lunora/config/cloudflare) and returns one failure shape from its resolvers.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* fix(studio): count cost-only ai calls and fold usage per model

- The history call count takes the largest series count per (function, model) pair and sums
  across pairs, so a call that reported only a cost is counted and two models' counts are
  never merged by max.
- One slice-based flow serves both the history and live halves.
- ai.embed spans (defineRag) show up in recent calls.
- formatUsd/formatTokens move to reports/metrics-format and use the renderer's locale.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* docs(platform-node): match the ai row to the emulated rating

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* fix(ai): refuse a proxy token over plain http

- LUNORA_AI_PROXY_TOKEN is never sent to a non-HTTPS LUNORA_AI_PROXY_URL off loopback; the
  proxy provider throws a directed error on use instead, as it does for an unparsable URL.
- `lunora ai gateway --dry-run` warns when the account id a real run needs is missing.
- doctor reads an unreadable .dev.vars as unset instead of aborting the run.
- The node `agents` note no longer claims `ai` is unsupported there.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* fix(ai): record stream usage that arrived before an upstream error

A stream that emitted its `finish` part and then errored lost that usage: the span failed
before recordUsage ran. The instrumented stream now settles once with its outcome and the
error, so usage is recorded first and the error is then rethrown to fail the span.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

### Features

* **ai:** AI Gateway model routing, per-function AI spend, and ctx.ai action-only ([#910](https://github.com/anolilab/lunora/issues/910)) ([f0e8623](https://github.com/anolilab/lunora/commit/f0e8623068b35d7c05bdb1b131761b95de768f9c))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.240
* **@lunora/seed:** upgraded to 1.0.0-alpha.170
* **@lunora/studio:** upgraded to 1.0.0-alpha.242

## @lunora/config [1.0.0-alpha.284](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.283...@lunora/config@1.0.0-alpha.284) (2026-09-30)

### Features

* Rsbuild templates (React SPA + TanStack Start) with Studio under @lunora/rspack ([#909](https://github.com/anolilab/lunora/issues/909)) ([2d8b101](https://github.com/anolilab/lunora/commit/2d8b10146738ff8f1c06db9414006af69555b5f0))

## @lunora/config [1.0.0-alpha.283](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.282...@lunora/config@1.0.0-alpha.283) (2026-09-29)

### Features

* **platform-celld:** add celld as a platform host ([#359](https://github.com/anolilab/lunora/issues/359)) ([6391cbc](https://github.com/anolilab/lunora/commit/6391cbc295c64e0ffbab2eddf17eb36faa513767))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.238
* **@lunora/seed:** upgraded to 1.0.0-alpha.169
* **@lunora/studio:** upgraded to 1.0.0-alpha.241

## @lunora/config [1.0.0-alpha.282](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.281...@lunora/config@1.0.0-alpha.282) (2026-09-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.237
* **@lunora/seed:** upgraded to 1.0.0-alpha.168
* **@lunora/studio:** upgraded to 1.0.0-alpha.240

## @lunora/config [1.0.0-alpha.281](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.280...@lunora/config@1.0.0-alpha.281) (2026-09-29)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.239

## @lunora/config [1.0.0-alpha.280](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.279...@lunora/config@1.0.0-alpha.280) (2026-09-28)

### Features

* **rspack:** add an Rspack/webpack adapter ([#898](https://github.com/anolilab/lunora/issues/898)) ([79a869f](https://github.com/anolilab/lunora/commit/79a869fb488b7ddaadd284299f3c635d4fcd27d0)), closes [#906](https://github.com/anolilab/lunora/issues/906)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.236

## @lunora/config [1.0.0-alpha.279](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.278...@lunora/config@1.0.0-alpha.279) (2026-09-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.235
* **@lunora/seed:** upgraded to 1.0.0-alpha.167
* **@lunora/studio:** upgraded to 1.0.0-alpha.238

## @lunora/config [1.0.0-alpha.278](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.277...@lunora/config@1.0.0-alpha.278) (2026-09-28)


### Dependencies

* **@lunora/seed:** upgraded to 1.0.0-alpha.166
* **@lunora/studio:** upgraded to 1.0.0-alpha.237

## @lunora/config [1.0.0-alpha.277](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.276...@lunora/config@1.0.0-alpha.277) (2026-09-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.234
* **@lunora/seed:** upgraded to 1.0.0-alpha.165
* **@lunora/studio:** upgraded to 1.0.0-alpha.236

## @lunora/config [1.0.0-alpha.276](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.275...@lunora/config@1.0.0-alpha.276) (2026-09-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.233
* **@lunora/container:** upgraded to 1.0.0-alpha.62
* **@lunora/errors:** upgraded to 1.0.0-alpha.46
* **@lunora/seed:** upgraded to 1.0.0-alpha.164
* **@lunora/studio:** upgraded to 1.0.0-alpha.235

## @lunora/config [1.0.0-alpha.275](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.274...@lunora/config@1.0.0-alpha.275) (2026-09-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.232
* **@lunora/seed:** upgraded to 1.0.0-alpha.163
* **@lunora/studio:** upgraded to 1.0.0-alpha.234

## @lunora/config [1.0.0-alpha.274](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.273...@lunora/config@1.0.0-alpha.274) (2026-09-27)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.233

## @lunora/config [1.0.0-alpha.273](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.272...@lunora/config@1.0.0-alpha.273) (2026-09-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.231
* **@lunora/studio:** upgraded to 1.0.0-alpha.232

## @lunora/config [1.0.0-alpha.272](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.271...@lunora/config@1.0.0-alpha.272) (2026-09-27)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.231

## @lunora/config [1.0.0-alpha.271](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.270...@lunora/config@1.0.0-alpha.271) (2026-09-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.230
* **@lunora/studio:** upgraded to 1.0.0-alpha.230

## @lunora/config [1.0.0-alpha.270](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.269...@lunora/config@1.0.0-alpha.270) (2026-09-27)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.229

## @lunora/config [1.0.0-alpha.269](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.268...@lunora/config@1.0.0-alpha.269) (2026-09-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.229
* **@lunora/container:** upgraded to 1.0.0-alpha.61
* **@lunora/errors:** upgraded to 1.0.0-alpha.45
* **@lunora/seed:** upgraded to 1.0.0-alpha.162
* **@lunora/studio:** upgraded to 1.0.0-alpha.227

## @lunora/config [1.0.0-alpha.268](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.267...@lunora/config@1.0.0-alpha.268) (2026-09-27)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.226

## @lunora/config [1.0.0-alpha.267](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.266...@lunora/config@1.0.0-alpha.267) (2026-09-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.228
* **@lunora/studio:** upgraded to 1.0.0-alpha.225

## @lunora/config [1.0.0-alpha.266](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.265...@lunora/config@1.0.0-alpha.266) (2026-09-26)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.224

## @lunora/config [1.0.0-alpha.265](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.264...@lunora/config@1.0.0-alpha.265) (2026-09-26)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.223

## @lunora/config [1.0.0-alpha.264](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.263...@lunora/config@1.0.0-alpha.264) (2026-09-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.227
* **@lunora/seed:** upgraded to 1.0.0-alpha.161
* **@lunora/studio:** upgraded to 1.0.0-alpha.222

## @lunora/config [1.0.0-alpha.263](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.262...@lunora/config@1.0.0-alpha.263) (2026-09-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.226
* **@lunora/studio:** upgraded to 1.0.0-alpha.221

## @lunora/config [1.0.0-alpha.262](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.261...@lunora/config@1.0.0-alpha.262) (2026-09-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.225
* **@lunora/seed:** upgraded to 1.0.0-alpha.160
* **@lunora/studio:** upgraded to 1.0.0-alpha.220

## @lunora/config [1.0.0-alpha.261](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.260...@lunora/config@1.0.0-alpha.261) (2026-09-26)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.219

## @lunora/config [1.0.0-alpha.260](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.259...@lunora/config@1.0.0-alpha.260) (2026-09-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.224
* **@lunora/container:** upgraded to 1.0.0-alpha.60
* **@lunora/errors:** upgraded to 1.0.0-alpha.44
* **@lunora/seed:** upgraded to 1.0.0-alpha.159
* **@lunora/studio:** upgraded to 1.0.0-alpha.218

## @lunora/config [1.0.0-alpha.259](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.258...@lunora/config@1.0.0-alpha.259) (2026-09-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.222
* **@lunora/container:** upgraded to 1.0.0-alpha.59
* **@lunora/errors:** upgraded to 1.0.0-alpha.43
* **@lunora/seed:** upgraded to 1.0.0-alpha.158
* **@lunora/studio:** upgraded to 1.0.0-alpha.217

## @lunora/config [1.0.0-alpha.258](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.257...@lunora/config@1.0.0-alpha.258) (2026-09-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.221
* **@lunora/container:** upgraded to 1.0.0-alpha.58
* **@lunora/errors:** upgraded to 1.0.0-alpha.42
* **@lunora/seed:** upgraded to 1.0.0-alpha.157
* **@lunora/studio:** upgraded to 1.0.0-alpha.216

## @lunora/config [1.0.0-alpha.257](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.256...@lunora/config@1.0.0-alpha.257) (2026-09-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.220
* **@lunora/container:** upgraded to 1.0.0-alpha.57

## @lunora/config [1.0.0-alpha.256](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.255...@lunora/config@1.0.0-alpha.256) (2026-09-26)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.215

## @lunora/config [1.0.0-alpha.255](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.254...@lunora/config@1.0.0-alpha.255) (2026-09-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.219
* **@lunora/seed:** upgraded to 1.0.0-alpha.156
* **@lunora/studio:** upgraded to 1.0.0-alpha.214

## @lunora/config [1.0.0-alpha.254](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.253...@lunora/config@1.0.0-alpha.254) (2026-09-25)

### Bug Fixes

* **config:** remove dropped queue tuning and retune --env consumers ([#830](https://github.com/anolilab/lunora/issues/830)) ([753650e](https://github.com/anolilab/lunora/commit/753650e921801a24b4a4f0be2dbba19ea32c553d)), closes [#817](https://github.com/anolilab/lunora/issues/817)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.217

## @lunora/config [1.0.0-alpha.253](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.252...@lunora/config@1.0.0-alpha.253) (2026-09-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.216

## @lunora/config [1.0.0-alpha.252](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.251...@lunora/config@1.0.0-alpha.252) (2026-09-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.215
* **@lunora/seed:** upgraded to 1.0.0-alpha.154
* **@lunora/studio:** upgraded to 1.0.0-alpha.212

## @lunora/config [1.0.0-alpha.251](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.250...@lunora/config@1.0.0-alpha.251) (2026-09-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.214
* **@lunora/seed:** upgraded to 1.0.0-alpha.153
* **@lunora/studio:** upgraded to 1.0.0-alpha.211

## @lunora/config [1.0.0-alpha.250](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.249...@lunora/config@1.0.0-alpha.250) (2026-09-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.213
* **@lunora/seed:** upgraded to 1.0.0-alpha.152
* **@lunora/studio:** upgraded to 1.0.0-alpha.210

## @lunora/config [1.0.0-alpha.249](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.248...@lunora/config@1.0.0-alpha.249) (2026-09-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.212

## @lunora/config [1.0.0-alpha.248](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.247...@lunora/config@1.0.0-alpha.248) (2026-09-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.211
* **@lunora/seed:** upgraded to 1.0.0-alpha.151
* **@lunora/studio:** upgraded to 1.0.0-alpha.209

## @lunora/config [1.0.0-alpha.247](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.246...@lunora/config@1.0.0-alpha.247) (2026-09-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.210
* **@lunora/seed:** upgraded to 1.0.0-alpha.150
* **@lunora/studio:** upgraded to 1.0.0-alpha.208

## @lunora/config [1.0.0-alpha.246](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.245...@lunora/config@1.0.0-alpha.246) (2026-09-25)

### ⚠ BREAKING CHANGES

* **queue,workflow:** the id formats changed. An instance in flight when this
deploys re-derives new ids on its next replay: a ctx.run that already applied
under the old id can apply once more, and a parent that already spawned
children re-spawns them under the new child ids (the old children still run
and finish, but the parent now joins the new ones).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(queue,workflow): stop dispatch declines spending retry budgets

A shard answers `409 DISPATCH_IN_PROGRESS` when a dispatch id is already
running: the caller's own earlier attempt is still executing. The decline is
retryable, so the queue consumer rethrew the batch and a workflow step threw,
and both runtimes charged it as a failed attempt. That is reachable with
defaults: `ctx.run` gives up after 30s with a retryable 503 while the shard
keeps running the action, and every redelivery during that run meets the
claim. With the default zero retry_delay a `maxRetries: 3` queue spent its
whole budget on declines within seconds and dropped the message (no DLQ) while
the action was still running; on the real broker a message saw attempts 1, 2
and 3 inside two seconds and was gone. A workflow step at the engine's default
retries errored the instance for any action over about five and a half
minutes; on the real engine three declines against `limit: 2` errored it.

Both now bound declines by the shard claim's fifteen-minute ceiling, exported
from @lunora/dispatch as DISPATCH_CLAIM_CEILING_MS (pinned equal to
@lunora/do's IN_FLIGHT_CLAIM_CEILING_MS) alongside `isDispatchDecline`:

- Queues have no uncounted retry, so a declined message is retried with
  `delaySeconds` equal to the ceiling. The claim cannot outlive that delay, so
  one claim costs at most one attempt; the next delivery is served the
  finished result or runs the call if the first attempt died. It is never
  acked. A decline on a message's last delivery cannot be saved by a delay;
  that case is retried anyway and logged, naming the DLQ-or-drop outcome.
  The scheduler's queue workpool consumer had the same flaw and gets the
  same delayed retry.
- A workflow waits a decline out inside the call: the same id is re-dispatched
  after 1s doubling to 30s pauses until it is served, for at most the ceiling
  since the first decline, then the decline is rethrown to the engine's
  ordinary retry. A step `timeout` shorter than the wait (Cloudflare's default
  is ten minutes) can still charge one attempt.

The guarantee stays at-least-once in both: a decline is never treated as done.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* docs(platform): state the dispatch gap in the Node queues rating

The Node `queues` note rated the host "emulated" without saying that
message.run and ctx.run POST to /_lunora/scheduler/dispatch, which
@lunora/platform-node serves no HTTP for, so a queue handler that calls a
Lunora function fails at runtime. The `workflows` note already disclosed the
same gap for ctx.run; the two now agree. The platform-node docs table is
updated in step (lint:node-capabilities-docs).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* docs(queue,workflow): document dispatch declines and the dedup window

The workflow docs still said two concurrent action dispatches of one id "can
both miss the cache and both run". The shard's in-flight claim now declines
the second with 409 DISPATCH_IN_PROGRESS; the section says so, including the
fifteen-minute ceiling past which a still-running handler can be run over.

Both pages now describe what a decline costs: a workflow waits it out inside
the call without spending the step's retries, and a queue retries the message
after the claim ceiling so a slow call costs at most one attempt, with the
last-delivery case called out. The queue page also gains what it never
stated: message.run's replay-dedup ids expire with the shard's 24-hour dedup
window, so a redelivery later than that re-applies its calls. The workflow
page documents the workflow-scoped id format, and the queue page notes that
reconcile now keeps an existing consumer's tuning in step with defineQueue.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* chore(api): accept the dispatch and workflow surface changes

@lunora/dispatch exports DISPATCH_CLAIM_CEILING_MS and isDispatchDecline;
createRunStep's deps take dedupNamespace in place of instanceId.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(config): retune queue consumers in place and report them apart

Retuning an existing consumer rewrote the whole `queues` node through one
applyModify, which drops every comment inside it, reorders producers and
consumers and expands one-line entries. Retuning happens on every tuning
drift, and the consumers that drift are the hand-tuned ones that carry
comments. Each drifted field is now written at its own path
(`queues.consumers[i].<key>`); the whole-block write remains only for
appending a missing producer or consumer.

A retune was also pushed into `added`, so `lunora deploy` logged a
max_retries change as "provisioned bindings". ReconcileBindingsResult gains
an `updated` list, and the deploy command and the Vite plugin log it on its
own line.

The five tuning `if` blocks become a CONSUMER_TUNING_KEYS table, which also
lets QueueConsumerEntry declare its keys instead of an index signature.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(dispatch): recognise claim declines by a shard-set header

isDispatchDecline trusted the `DISPATCH_IN_PROGRESS` code, which the shard
echoes from any handler-thrown LunoraError. An action forwarding a nested
decline therefore made its workflow caller re-run it for fifteen minutes and
parked its queue message for fifteen. The shard's claim path now sets
`x-lunora-dispatch-declined: 1` on its decline, a header no handler can set on
the dispatch response; the runner carries it onto the rebuilt error and
isDispatchDecline requires it. SchedulerDO's uncharged re-arm keys on the same
header, so a handler-thrown error with that code is charged as the failure it
is.

The claim ceiling, the code and the header name live in
shared/dispatch-claim.ts, inlined into @lunora/do, @lunora/dispatch and
@lunora/scheduler, replacing two hand-kept 900_000 literals and the
cross-package equality test that `test:affected` would not have rerun.

One decline policy, owned by @lunora/dispatch: retryDeclinedMessage retries
past the ceiling (DISPATCH_DECLINE_RETRY_DELAY_SECONDS) and logs a decline on
a message's last delivery. @lunora/queue and the scheduler's queue workpool
both call it, so the workpool gains the last-delivery log;
QueueConsumerOptions takes an optional `maxRetries` to recognise that
delivery. Also: a declaredMaxRetries helper in the queue consumer and a
private isDispatchFailure brand check in the runner.

The queue capture record's deadLettered comment now also states that
reconcile never removes an option taken out of defineQueue and never writes
`env.<name>` blocks.

Cleanup alongside: wait-out-decline.ts is renamed wait-out-declines.ts after
its export; the workerd test workers mark their fake declines with the header,
the queue one passes the decline env and fetch to every batch (smokeQueue
makes no dispatch), and the workflow one installs its origin routing once at
module scope.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* docs(queue): state what reconcile leaves alone and what a decline costs

Reconcile keeps declared tuning in step but never removes an option taken
out of defineQueue and never writes `env.<name>` blocks; the page now says
both. It also says plainly that a declined message waits the full fifteen
minutes even when the action behind it finishes seconds later, since the
consumer cannot see it finish.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* chore(api): accept the decline policy and reconcile surface changes

@lunora/dispatch exports retryDeclinedMessage, DeclinedMessageLike,
DISPATCH_DECLINE_RETRY_DELAY_SECONDS and DEFAULT_QUEUE_MAX_RETRIES;
ReconcileBindingsResult gains `updated`; QueueConsumerOptions gains
`maxRetries`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

### Bug Fixes

* **queue,workflow:** dispatch declines, workflow-scoped dedup ids, queue tuning deploy ([#817](https://github.com/anolilab/lunora/issues/817)) ([7c90b21](https://github.com/anolilab/lunora/commit/7c90b21d9218452dc8f04be13d39ab23463efebb))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.209
* **@lunora/seed:** upgraded to 1.0.0-alpha.149
* **@lunora/studio:** upgraded to 1.0.0-alpha.207

## @lunora/config [1.0.0-alpha.245](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.244...@lunora/config@1.0.0-alpha.245) (2026-09-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.208
* **@lunora/seed:** upgraded to 1.0.0-alpha.148
* **@lunora/studio:** upgraded to 1.0.0-alpha.206

## @lunora/config [1.0.0-alpha.244](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.243...@lunora/config@1.0.0-alpha.244) (2026-09-24)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.207

## @lunora/config [1.0.0-alpha.243](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.242...@lunora/config@1.0.0-alpha.243) (2026-09-24)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.206
* **@lunora/container:** upgraded to 1.0.0-alpha.56
* **@lunora/errors:** upgraded to 1.0.0-alpha.41
* **@lunora/seed:** upgraded to 1.0.0-alpha.147
* **@lunora/studio:** upgraded to 1.0.0-alpha.205

## @lunora/config [1.0.0-alpha.242](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.241...@lunora/config@1.0.0-alpha.242) (2026-09-24)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.205
* **@lunora/seed:** upgraded to 1.0.0-alpha.146
* **@lunora/studio:** upgraded to 1.0.0-alpha.204

## @lunora/config [1.0.0-alpha.241](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.240...@lunora/config@1.0.0-alpha.241) (2026-09-24)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.204
* **@lunora/container:** upgraded to 1.0.0-alpha.55
* **@lunora/errors:** upgraded to 1.0.0-alpha.40
* **@lunora/seed:** upgraded to 1.0.0-alpha.145
* **@lunora/studio:** upgraded to 1.0.0-alpha.203

## @lunora/config [1.0.0-alpha.240](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.239...@lunora/config@1.0.0-alpha.240) (2026-09-23)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.202

## @lunora/config [1.0.0-alpha.239](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.238...@lunora/config@1.0.0-alpha.239) (2026-09-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.203
* **@lunora/container:** upgraded to 1.0.0-alpha.54
* **@lunora/seed:** upgraded to 1.0.0-alpha.143
* **@lunora/studio:** upgraded to 1.0.0-alpha.201

## @lunora/config [1.0.0-alpha.238](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.237...@lunora/config@1.0.0-alpha.238) (2026-09-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.202
* **@lunora/container:** upgraded to 1.0.0-alpha.53
* **@lunora/seed:** upgraded to 1.0.0-alpha.142

## @lunora/config [1.0.0-alpha.237](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.236...@lunora/config@1.0.0-alpha.237) (2026-09-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.201
* **@lunora/seed:** upgraded to 1.0.0-alpha.141
* **@lunora/studio:** upgraded to 1.0.0-alpha.200

## @lunora/config [1.0.0-alpha.236](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.235...@lunora/config@1.0.0-alpha.236) (2026-09-23)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.199

## @lunora/config [1.0.0-alpha.235](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.234...@lunora/config@1.0.0-alpha.235) (2026-09-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.200
* **@lunora/studio:** upgraded to 1.0.0-alpha.198

## @lunora/config [1.0.0-alpha.234](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.233...@lunora/config@1.0.0-alpha.234) (2026-09-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.199
* **@lunora/studio:** upgraded to 1.0.0-alpha.197

## @lunora/config [1.0.0-alpha.233](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.232...@lunora/config@1.0.0-alpha.233) (2026-09-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.198
* **@lunora/seed:** upgraded to 1.0.0-alpha.140
* **@lunora/studio:** upgraded to 1.0.0-alpha.196

## @lunora/config [1.0.0-alpha.232](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.231...@lunora/config@1.0.0-alpha.232) (2026-09-22)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.197
* **@lunora/seed:** upgraded to 1.0.0-alpha.139
* **@lunora/studio:** upgraded to 1.0.0-alpha.195

## @lunora/config [1.0.0-alpha.231](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.230...@lunora/config@1.0.0-alpha.231) (2026-09-22)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.196
* **@lunora/seed:** upgraded to 1.0.0-alpha.138
* **@lunora/studio:** upgraded to 1.0.0-alpha.194

## @lunora/config [1.0.0-alpha.230](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.229...@lunora/config@1.0.0-alpha.230) (2026-09-22)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.194
* **@lunora/seed:** upgraded to 1.0.0-alpha.137
* **@lunora/studio:** upgraded to 1.0.0-alpha.193

## @lunora/config [1.0.0-alpha.229](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.228...@lunora/config@1.0.0-alpha.229) (2026-09-22)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.192

## @lunora/config [1.0.0-alpha.228](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.227...@lunora/config@1.0.0-alpha.228) (2026-09-21)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.193
* **@lunora/studio:** upgraded to 1.0.0-alpha.191

## @lunora/config [1.0.0-alpha.227](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.226...@lunora/config@1.0.0-alpha.227) (2026-09-21)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.192
* **@lunora/seed:** upgraded to 1.0.0-alpha.136
* **@lunora/studio:** upgraded to 1.0.0-alpha.190

## @lunora/config [1.0.0-alpha.226](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.225...@lunora/config@1.0.0-alpha.226) (2026-09-19)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.191
* **@lunora/seed:** upgraded to 1.0.0-alpha.135
* **@lunora/studio:** upgraded to 1.0.0-alpha.189

## @lunora/config [1.0.0-alpha.225](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.224...@lunora/config@1.0.0-alpha.225) (2026-09-19)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.190
* **@lunora/seed:** upgraded to 1.0.0-alpha.134
* **@lunora/studio:** upgraded to 1.0.0-alpha.188

## @lunora/config [1.0.0-alpha.224](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.223...@lunora/config@1.0.0-alpha.224) (2026-09-13)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.189
* **@lunora/studio:** upgraded to 1.0.0-alpha.187

## @lunora/config [1.0.0-alpha.223](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.222...@lunora/config@1.0.0-alpha.223) (2026-09-13)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.188
* **@lunora/container:** upgraded to 1.0.0-alpha.52
* **@lunora/errors:** upgraded to 1.0.0-alpha.39
* **@lunora/seed:** upgraded to 1.0.0-alpha.133
* **@lunora/studio:** upgraded to 1.0.0-alpha.186

## @lunora/config [1.0.0-alpha.222](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.221...@lunora/config@1.0.0-alpha.222) (2026-09-13)

### Bug Fixes

* close template, CLI and reference drift ([#750](https://github.com/anolilab/lunora/issues/750)) ([a5188b5](https://github.com/anolilab/lunora/commit/a5188b5927b5e9233dab40c9521a62ca332c38cf))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.187
* **@lunora/container:** upgraded to 1.0.0-alpha.51
* **@lunora/errors:** upgraded to 1.0.0-alpha.38
* **@lunora/seed:** upgraded to 1.0.0-alpha.132
* **@lunora/studio:** upgraded to 1.0.0-alpha.185

## @lunora/config [1.0.0-alpha.221](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.220...@lunora/config@1.0.0-alpha.221) (2026-09-13)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.186
* **@lunora/container:** upgraded to 1.0.0-alpha.50
* **@lunora/errors:** upgraded to 1.0.0-alpha.37
* **@lunora/seed:** upgraded to 1.0.0-alpha.131
* **@lunora/studio:** upgraded to 1.0.0-alpha.184

## @lunora/config [1.0.0-alpha.220](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.219...@lunora/config@1.0.0-alpha.220) (2026-09-12)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.184
* **@lunora/seed:** upgraded to 1.0.0-alpha.129
* **@lunora/studio:** upgraded to 1.0.0-alpha.182

## @lunora/config [1.0.0-alpha.219](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.218...@lunora/config@1.0.0-alpha.219) (2026-09-12)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.183
* **@lunora/studio:** upgraded to 1.0.0-alpha.181

## @lunora/config [1.0.0-alpha.218](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.217...@lunora/config@1.0.0-alpha.218) (2026-09-12)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.182
* **@lunora/seed:** upgraded to 1.0.0-alpha.128
* **@lunora/studio:** upgraded to 1.0.0-alpha.180

## @lunora/config [1.0.0-alpha.217](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.216...@lunora/config@1.0.0-alpha.217) (2026-09-12)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.180
* **@lunora/studio:** upgraded to 1.0.0-alpha.178

## @lunora/config [1.0.0-alpha.216](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.215...@lunora/config@1.0.0-alpha.216) (2026-09-12)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.179
* **@lunora/container:** upgraded to 1.0.0-alpha.49
* **@lunora/errors:** upgraded to 1.0.0-alpha.36
* **@lunora/seed:** upgraded to 1.0.0-alpha.127
* **@lunora/studio:** upgraded to 1.0.0-alpha.177

## @lunora/config [1.0.0-alpha.215](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.214...@lunora/config@1.0.0-alpha.215) (2026-09-12)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.178
* **@lunora/seed:** upgraded to 1.0.0-alpha.126
* **@lunora/studio:** upgraded to 1.0.0-alpha.176

## @lunora/config [1.0.0-alpha.214](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.213...@lunora/config@1.0.0-alpha.214) (2026-09-11)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.177
* **@lunora/seed:** upgraded to 1.0.0-alpha.125
* **@lunora/studio:** upgraded to 1.0.0-alpha.175

## @lunora/config [1.0.0-alpha.213](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.212...@lunora/config@1.0.0-alpha.213) (2026-09-11)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.176
* **@lunora/seed:** upgraded to 1.0.0-alpha.124
* **@lunora/studio:** upgraded to 1.0.0-alpha.174

## @lunora/config [1.0.0-alpha.212](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.211...@lunora/config@1.0.0-alpha.212) (2026-09-10)

### Features

* **config,cli:** flag a missing CPU cap and R2 lifecycle rule ([#683](https://github.com/anolilab/lunora/issues/683)) ([b3efd19](https://github.com/anolilab/lunora/commit/b3efd196d475b61175a24da6704a2d43999392d3))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.175
* **@lunora/seed:** upgraded to 1.0.0-alpha.123
* **@lunora/studio:** upgraded to 1.0.0-alpha.173

## @lunora/config [1.0.0-alpha.211](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.210...@lunora/config@1.0.0-alpha.211) (2026-09-10)

### Bug Fixes

* **config,cli,vite:** close the fail-open holes in the entry export check ([#677](https://github.com/anolilab/lunora/issues/677)) ([ccec4b7](https://github.com/anolilab/lunora/commit/ccec4b732fed0c208be896c12ce5fede0203320c)), closes [#653](https://github.com/anolilab/lunora/issues/653) [#652](https://github.com/anolilab/lunora/issues/652) [#678](https://github.com/anolilab/lunora/issues/678)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.174
* **@lunora/seed:** upgraded to 1.0.0-alpha.122
* **@lunora/studio:** upgraded to 1.0.0-alpha.172

## @lunora/config [1.0.0-alpha.210](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.209...@lunora/config@1.0.0-alpha.210) (2026-09-08)

### Bug Fixes

* **config,cli,nuxt:** decide build-time gates on code, not on comments ([#675](https://github.com/anolilab/lunora/issues/675)) ([394954b](https://github.com/anolilab/lunora/commit/394954b4191d89e57c2175c014911a226bae9201))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.173
* **@lunora/seed:** upgraded to 1.0.0-alpha.121
* **@lunora/studio:** upgraded to 1.0.0-alpha.171

## @lunora/config [1.0.0-alpha.209](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.208...@lunora/config@1.0.0-alpha.209) (2026-09-08)

### Bug Fixes

* **config:** decide the unchained .vectors() check from the project, not the entry ([#673](https://github.com/anolilab/lunora/issues/673)) ([0dbc943](https://github.com/anolilab/lunora/commit/0dbc94391b61a3a1493be5daeaa40cadca3c3cb6)), closes [#666](https://github.com/anolilab/lunora/issues/666)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.172
* **@lunora/seed:** upgraded to 1.0.0-alpha.120
* **@lunora/studio:** upgraded to 1.0.0-alpha.170

## @lunora/config [1.0.0-alpha.208](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.207...@lunora/config@1.0.0-alpha.208) (2026-09-08)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.171
* **@lunora/seed:** upgraded to 1.0.0-alpha.119
* **@lunora/studio:** upgraded to 1.0.0-alpha.169

## @lunora/config [1.0.0-alpha.207](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.206...@lunora/config@1.0.0-alpha.207) (2026-09-08)

### Bug Fixes

* the five alpha.238 field reports — auth inserts, invite-only, .vectors(), findUnique ([#671](https://github.com/anolilab/lunora/issues/671)) ([34677ef](https://github.com/anolilab/lunora/commit/34677ef5661a487340319de66bd37feaa73e7d71))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.170
* **@lunora/seed:** upgraded to 1.0.0-alpha.118
* **@lunora/studio:** upgraded to 1.0.0-alpha.168

## @lunora/config [1.0.0-alpha.206](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.205...@lunora/config@1.0.0-alpha.206) (2026-09-08)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.169
* **@lunora/seed:** upgraded to 1.0.0-alpha.117
* **@lunora/studio:** upgraded to 1.0.0-alpha.167

## @lunora/config [1.0.0-alpha.205](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.204...@lunora/config@1.0.0-alpha.205) (2026-09-08)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.168
* **@lunora/seed:** upgraded to 1.0.0-alpha.116
* **@lunora/studio:** upgraded to 1.0.0-alpha.166

## @lunora/config [1.0.0-alpha.204](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.203...@lunora/config@1.0.0-alpha.204) (2026-09-07)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.167
* **@lunora/seed:** upgraded to 1.0.0-alpha.115
* **@lunora/studio:** upgraded to 1.0.0-alpha.165

## @lunora/config [1.0.0-alpha.203](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.202...@lunora/config@1.0.0-alpha.203) (2026-09-07)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.166
* **@lunora/seed:** upgraded to 1.0.0-alpha.114
* **@lunora/studio:** upgraded to 1.0.0-alpha.164

## @lunora/config [1.0.0-alpha.202](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.201...@lunora/config@1.0.0-alpha.202) (2026-09-07)

### Bug Fixes

* **config:** fail validation on a Durable Object class the worker entry does not export ([#653](https://github.com/anolilab/lunora/issues/653)) ([b7ddc20](https://github.com/anolilab/lunora/commit/b7ddc2091e362ee4c592e3113f01e4fe5e89d378))

## @lunora/config [1.0.0-alpha.201](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.200...@lunora/config@1.0.0-alpha.201) (2026-09-07)

### Bug Fixes

* **do,shard-engine,runtime,client:** repair four core-path defects ([#649](https://github.com/anolilab/lunora/issues/649)) ([6fb9990](https://github.com/anolilab/lunora/commit/6fb99906617ed2811020d5d2ddeda16b312f8e03))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.165
* **@lunora/container:** upgraded to 1.0.0-alpha.48
* **@lunora/errors:** upgraded to 1.0.0-alpha.35
* **@lunora/seed:** upgraded to 1.0.0-alpha.113
* **@lunora/studio:** upgraded to 1.0.0-alpha.163

## @lunora/config [1.0.0-alpha.200](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.199...@lunora/config@1.0.0-alpha.200) (2026-09-07)

### Bug Fixes

* **config:** warn when a SchedulerDO has no LUNORA_ORIGIN_URL ([#646](https://github.com/anolilab/lunora/issues/646)) ([e8c55c7](https://github.com/anolilab/lunora/commit/e8c55c7aa493e6684a7a57facc7928c72bb530e0))


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.162

## @lunora/config [1.0.0-alpha.199](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.198...@lunora/config@1.0.0-alpha.199) (2026-09-06)

### Features

* **codegen:** discover the crons configured on createWorker ([#636](https://github.com/anolilab/lunora/issues/636)) ([218342f](https://github.com/anolilab/lunora/commit/218342f8e612b6852f9f918abb78f7a0c7fc7273))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.164
* **@lunora/studio:** upgraded to 1.0.0-alpha.161

## @lunora/config [1.0.0-alpha.198](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.197...@lunora/config@1.0.0-alpha.198) (2026-09-06)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.162
* **@lunora/seed:** upgraded to 1.0.0-alpha.112
* **@lunora/studio:** upgraded to 1.0.0-alpha.160

## @lunora/config [1.0.0-alpha.197](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.196...@lunora/config@1.0.0-alpha.197) (2026-09-06)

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
* **svelte,vue,config:** four loose ends, two of them false comments ([#633](https://github.com/anolilab/lunora/issues/633)) ([d86364b](https://github.com/anolilab/lunora/commit/d86364b9ea05e7e770cf041c7ff86cf1af8239ca))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.161
* **@lunora/seed:** upgraded to 1.0.0-alpha.111
* **@lunora/studio:** upgraded to 1.0.0-alpha.159

## @lunora/config [1.0.0-alpha.196](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.195...@lunora/config@1.0.0-alpha.196) (2026-09-06)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.160
* **@lunora/container:** upgraded to 1.0.0-alpha.46
* **@lunora/errors:** upgraded to 1.0.0-alpha.33
* **@lunora/seed:** upgraded to 1.0.0-alpha.110
* **@lunora/studio:** upgraded to 1.0.0-alpha.158

## @lunora/config [1.0.0-alpha.195](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.194...@lunora/config@1.0.0-alpha.195) (2026-09-05)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.159
* **@lunora/seed:** upgraded to 1.0.0-alpha.109
* **@lunora/studio:** upgraded to 1.0.0-alpha.157

## @lunora/config [1.0.0-alpha.194](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.193...@lunora/config@1.0.0-alpha.194) (2026-09-05)

### Bug Fixes

* **config,runtime:** repair alpha's typecheck, lint and tests after the audit merges ([#614](https://github.com/anolilab/lunora/issues/614)) ([91c89bc](https://github.com/anolilab/lunora/commit/91c89bcd9a86e719b2b946dfddb5d2ac114b065b))


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.156

## @lunora/config [1.0.0-alpha.193](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.192...@lunora/config@1.0.0-alpha.193) (2026-09-05)

### ⚠ BREAKING CHANGES

* **codegen:** `@lunora/config` no longer exports `ResourceGraph`,
`NamedResource`, `ShardNamespaceResource`, `ProvisionResult` or `DriverContext`,
and `DeployDriver` is now `{ id, name, toolchain? }` — `infer` and `provision`
are gone. `@lunora/bindings/images` no longer exports `DrawOverlay`, and
`TransformOptions` has no `draw` key.


Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

Co-authored-by: Claude Opus 5 (1M context) <noreply@anthropic.com>
* **cli:** `requiredPackagesFor` / `assertRequiredPackages` take a signals
object in place of the trailing `hasVectors` boolean. `ImportSummary.storage`
carries capped `ambiguous`/`unmigrated` samples plus new `ambiguousTotal` /
`unmigratedTotal` counts. `InferredBindings` gains `usesNotify` and `usesR2sql`.
`OfferDeps.resolveAuthUiItem` may now return `undefined`, which callers must read
as a refusal. `verify` and `build` accept `--strict-advisories` /
`--no-strict-advisories`, and `verify` now fails on ERROR-level advisories under
the same CI-on/local-off default as every other caller.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(cli): escape the NUL key separator and type the registry dispatch mocks

The storage-remap dedup key used a raw NUL byte as its separator, which makes git
treat the file as binary — invisible in diff, blame and review — and fails the
`no-nul-bytes` postinstall gate, which turns every CI job red in its setup step
while naming the cause in none of them. `\\u0000` is byte-identical at runtime.

The new registry-dispatch test's mocks returned `{ code, items }` where all three
runners return `AddCommandResult` (`bindings`/`code`/`deps`/`skipped`/`written`),
and its toolbox cast named a wider options type than `execute` accepts. Neither
surfaced earlier because the branch's verification skipped `lint:types`.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

### Bug Fixes

* **cli:** make migrate fail loudly, and close thirteen more command defects ([#608](https://github.com/anolilab/lunora/issues/608)) ([1eb481f](https://github.com/anolilab/lunora/commit/1eb481f96ba00a00975e250212e5198f3065d658))
* **codegen:** gate on the context binding, not the identifier text ([#609](https://github.com/anolilab/lunora/issues/609)) ([c0bc210](https://github.com/anolilab/lunora/commit/c0bc2105833a32d44b71fec7e05ff503ac94d86d))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.158
* **@lunora/container:** upgraded to 1.0.0-alpha.45
* **@lunora/errors:** upgraded to 1.0.0-alpha.32
* **@lunora/seed:** upgraded to 1.0.0-alpha.108
* **@lunora/studio:** upgraded to 1.0.0-alpha.155

## @lunora/config [1.0.0-alpha.192](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.191...@lunora/config@1.0.0-alpha.192) (2026-09-05)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.154

## @lunora/config [1.0.0-alpha.191](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.190...@lunora/config@1.0.0-alpha.191) (2026-09-04)

### ⚠ BREAKING CHANGES

* `@lunora/config/cloudflare` exports `mergeWranglerEnvironment`,
and `WranglerConfig["placement"]` gains `region` / `host` / `hostname`.

Declined: D6 — `triggers` and `compatibility_date` are both `inheritable` in
wrangler, so the top-level write is correct for every environment that does not
override them, and the bindings reconciler already prints the top-level-only
advisory on the same run. D7 is inert until a second toolchain driver exists.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(agent,mcp): close the traversal, retry-storm and prototype-lookup gaps

The MCP documentation corpus is exposed twice — as tools and as resources — and only the tool
path applied the URL guard. `lunora_get_doc` normalises the model-supplied `url` and rejects `..`,
`%2e%2e`, `%252e` and backslashes; `resources/read` stripped the `lunora-docs:` prefix and handed
the remainder straight to the index, which appends it to `/llms.mdx` and fetches. Both
`lunora-docs:/../../admin/secrets` and its percent-encoded form resolved to
`https://<docs-origin>/admin/secrets` and returned that page as documentation. The hosted docs
site is unaffected (its index is a slug map); the local server pointed at a self-hosted
`--docs-url` — the internal-host case the guard's own docblock names — is not. `read` now routes
through the tool's `normalizeDocUrl` rather than repeating its checks, so the two callers cannot
drift apart again.

The loop's "invalid input, let the model recover" branch never fired for a batteries-included
tool. A bare `jsonSchema()` carries no validator, and the AI SDK's `safeValidateTypes` returns
success unchanged when `validate == null`, so a wrong-typed model argument was never marked
`invalid`: it reached `execute`, the dispatched function answered 400, and that threw inside the
loop's native `step.do`, which knows nothing of `isDeterministicDispatchFailure` and retried the
same deterministic 400 until the run failed. The tool step now converts a branded deterministic
dispatch failure into a tool-result row the next turn can read, the way `@lunora/workflow`'s
`createRunStep` does; transient failures keep the host's retry. The `codeTool` documentation
claimed each step's input "is validated against that tool's own `inputSchema`" — it now says what
the check actually depends on.

A voice control frame was cast to the closed `VoiceClientFrame` union straight off `JSON.parse`,
and everything the tail did not recognise was treated as a text turn. So `{type:"x",text:…}`
skipped the 4 000-character bound (keyed on `type === "text"`) and reached the model measured only
against the 17 024-character raw-frame limit, while `{"type":"text"}` read `.length` off
`undefined`. Frames are now narrowed by a real predicate and an unknown one is refused before the
thread round-trip and the session-turn counter.

`codeTool` resolved model-supplied names with `in` and bare indexing, both of which walk the
prototype chain: a step naming `constructor`/`toString`/`__proto__` found a truthy non-tool and
died on `tool.execute is not a function` — a TypeError the host retries — instead of the
documented BAD_REQUEST, and `$from: "constructor"` handed a composed tool the `Object`
constructor as an argument. Both now use `Object.hasOwn`, matching `getPath` in the same file.

`approvalTimeout: 0` was accepted and clamped only from above, so `step.waitForEvent` elapsed
immediately and every human-in-the-loop tool was recorded as "approval timed out" and reported to
the model as a user rejection before a client could render the marker. Validated at declaration
time on the resolved milliseconds, so the string form and `NaN` are covered too.
* `defineAgent` now throws on an `approvalTimeout` that resolves to zero or less.
A tool call that fails with a deterministic dispatch error is persisted as a tool-result row and
the run continues, where it previously failed the run.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(templates): make every scaffold deployable, and gate on it

Three templates could not be deployed at all from a fresh scaffold. None of it was visible to
any gate, because the template smoke matrix builds and typechecks but never tried to deploy.

analog: `main` pointed at Nitro's `cloudflare-module` output, which is a single
`export default createHandler(...)` — it re-exports nothing, and nitropack 2.13.4 has no hook that
appends named exports to it (`exports.cloudflare.ts` was fiction; zero hits across its `dist/`).
`wrangler deploy` rejected every scaffold with "Durable Objects … not exported in your entrypoint
file: ShardDO". Replaced with a root `worker.ts` wrapper re-exporting Nitro's handler plus
`ShardDO`, the shape the Nuxt template already uses, and deleted `exports.cloudflare.ts`.

astro: the composed entry was `src/worker.ts`, which `lunora deploy` treats as a SvelteKit-shaped
entry and passes to wrangler POSITIONALLY. The @astrojs/cloudflare adapter writes a deploy redirect
carrying `no_bundle: true`, so that positional was uploaded as the worker verbatim — 1.4 KiB of
untranspiled TypeScript, exit 0, binding table printed. Renamed to `src/server.ts` (matching
solid-v2), so the positional never fires and wrangler ships the adapter-built
`dist/server/entry.mjs` (17 modules) it was always meant to.

nuxt + analog: no `assets` binding. Nitro's Cloudflare runtime serves client assets only via
`env.ASSETS`, so SSR HTML rendered and every `/_nuxt/*` and `/assets/*` request 404'd. Bound each
preset's own `output.publicDir`.

next: `lunora verify|deploy|dev` probe the root `wrangler.jsonc` and require the SHARD binding, but
the root config was the OpenNext SSR worker, so a fresh scaffold failed `lunora verify`. Swapped the
two: the Lunora worker takes `wrangler.jsonc`, the SSR worker becomes `wrangler.opennext.jsonc`,
and every OpenNext command is passed `--config` (build, preview and deploy all accept it).

@lunora/astro only recognised `withLunora(` as the composition seam, so the scaffold's
`.buildFrameworkWorker(host)` — what every class-B template uses — warned "subscriptions will
silently 404" on every build of a correctly composed worker.
* the astro template's composed entry is `src/server.ts`, and `@lunora/astro`'s
default `serverEntry` follows it. The next template's `wrangler.lunora.jsonc` is now the root
`wrangler.jsonc` and its OpenNext config is `wrangler.opennext.jsonc`.

The gate: `scripts/template-build-smoke.sh` now runs each template's own deploy path as a
credential-free dry run and checks four things, because each defect above needs a different one —
the exit code catches analog, the emitted bundle catches astro (a `.ts` file in a worker bundle
means the entry was never transpiled), and the printed binding table catches the missing assets.
Templates that pass `validateWrangler: false` to the Vite plugin keep it; they are gated here at the
deploy boundary instead. Also fixes stale template docs: the nuxt and astro READMEs documented
loader files that do not exist, and the init picker called both single-worker templates "a
standalone Lunora worker".

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(sdks): pin the codec behaviours the fixtures never asserted

The case list was not known to be complete, and where it was silent the ports
drifted silently. Enumerating the reference codec branch by branch — every tag,
every payload guard, every re-encode — against the fixtures turned up 58 behaviours
with no case that would fail if a port got them wrong, four of which were already
wrong in every port.

`sdks/README.md` now carries the derived coverage matrix: one row per reference
behaviour, the case that pins it, and for the five that stay unpinned the
measurement that says why.

Found by adding the cases first and recording which ports went red:

- A `set` never de-duplicated. The reference decodes into a real `Set`, so its
  items collapse under SameValueZero like map keys do; all eight carried both
  copies and re-encoded a set the reference cannot emit. Same identity helper,
  now applied to both.
- A duplicate map key replaced the stored KEY as well as its value.
  `Map.prototype.set` keeps the key it holds, so `[[0,"a"],[-0,"b"]]` re-encodes
  with the `0` it first held. Invisible until a signed zero collapsed onto an
  unsigned one; wrong in all eight.
- SameValueZero holds -0 equal to 0, and every port's number formatting kept the
  sign, so a signed zero was its own map key and its own set item.
- A `bigint` digit string was carried verbatim in rust and swift, where the
  reference canonicalises through `BigInt().toString()` — `"007"` re-encoded as
  `"007"`, and the two ends keyed one subscription two ways.
- rust narrowed a negative zero to i64 while building the encoded tree, so the
  stable key spelled it `0`. `stableStringify` reads that tree and has its own
  `-0` branch, so the narrowing handed `{ "a": -0.0 }` the cache key of
  `{ "a": 0 }`. It now stays f64, which spells `-0.0` on the wire where the
  reference spells `0` — the same number to every JSON reader, and the lesser of
  the two divergences the value model forces.

New cases that every port already satisfied are kept as regression pins and named
as such in the matrix: the eight untested typed-array constructors (their tables
were complete, which the paired misalignment rejections prove), the unknown-tag
re-escape, and twenty-one payload-slot rejections.

Deliberately not pinned, each measured: a lone surrogate in a stable key (ruby's
JSON parser rejects the fixture file outright, go's substitutes U+FFFD — neither
can carry the input, and neither can reach the value on a real wire); an `Error`
`name`/`message` that is not a string, where the reference is JS-accidentally
lenient; and `Error` own props carrying `__proto__`, which the reference's encode
side drops through the prototype setter its decode side guards against — a defect
to fix there rather than freeze into eight languages.

Two capability rows added for gaps the manifest may not hold, since it can only
require behaviour every port has: no port merges a row `delta` into a cached list
(all eight replace the value with the row-change envelope), and none handles the
`chunk` or `whisper` frames.

Executed cases, before -> after: python 98 -> 98, go 168 -> 226, ruby 77 -> 77,
rust 9 -> 9, swift 11 -> 11, java 331 -> 389, kotlin 336 -> 394, dart 82 -> 82.
The counters that did not move report suites, not fixture rows; the fixtures grew
from 62 to 108 wire cases and from 12 to 24 stable-key cases in every leg.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(protocol): guard __proto__ in the error branch of encodeWire

`encodeWire`'s `Error` branch built its props object with a plain
`properties[key] = …`, while its own plain-object branch and both decode
branches route `"__proto__"` through `Object.defineProperty`. For that one key
the assignment fires the prototype SETTER instead of creating an own property,
so `["$lunora.wire$","error","E","m",{"__proto__":{"p":1}}]` — which `decodeWire`
correctly reconstructs with `__proto__` as an own data property — re-encoded as
`{}`. The field was silently dropped on every re-encode, and the props object
itself came back wearing a wire-supplied prototype, which `JSON.stringify` hides.

The branch now uses the same `UNSAFE_KEY` guard as its three siblings, so the
one spelling is consistent across all four sites that rebuild a wire object. It
was the only unguarded write left in the file.

`protocol/fixtures/wire-codec.json` gains `error-proto-key`, the `error`-tag twin
of the existing `proto-key` case. All eight non-JS ports already passed it
unchanged — `__proto__` is an ordinary map key everywhere but JS — so this was a
reference-only defect, and the fixture now pins correct behaviour rather than the
bug. `packages/client/__tests__/wire-codec.test.ts` adds the pollution axis the
JSON round trip cannot see: the encoded props object must still have
`Object.prototype`.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(cli,config,astro,d1): close nine scaffold, dev and parsing defects

`lunora init` followed a symlinked target. `cwd/<name>` was probed with `existsSync`, which
resolves the link, so a link pointing at an empty directory passed the emptiness check and
became the scaffold target: writes landed outside `cwd`, and the reset path — which empties a
pre-existing target back out — would delete files there the run never wrote. The target is now
probed with `lstat` and a symlink is refused. Every scaffold path routes through that one gate.

A scaffold that threw mid-copy left its partial writes behind. `copyTemplate` writes
sequentially, so an fs failure lands after earlier files are already on disk, and
`runInitCommand` rethrew with the target still there — the retry, with the cause fixed, was then
refused with "target directory not empty". The throw path now resets, and the copy marks the
target complete the moment it finishes, so a failure in the reporting that follows cannot delete
a project that was fully written.

The interactive checklist announced "Project initialized!" as soon as the copy task finished,
which is before the empty-template check can fail the run — an empty remote template printed
success and then exited 1. The header is now a neutral statement of what the tasks did; the one
success line still comes after the check.

`lunora dev --remote` snapshotted `wrangler.jsonc` into the temp config wrangler is spawned with
BEFORE provisioning the bindings the project's code implies, so the worker ran with a config one
binding short. Provisioning — and the target resolve — now happen ahead of the plan, which also
closes the window that could orphan the temp config.

`tuiTasks` waited unconditionally for the task chain to settle on its error path. The Ctrl-C
listener attaches in a layout effect while the chain starts in a passive one, so an interrupt in
between ended the app with nothing left to settle and the CLI hung forever. The wait is now
armed by the chain actually starting, and still covers an in-flight task.

The deploy preflight dereferenced `d1_databases` entries after only an `Array.isArray` check, so
`"d1_databases": [null]` threw a TypeError out of a gate instead of letting the validator report
the malformed config. Nullish entries are dropped at the one normalisation boundary the gates
read through.

`reconcileDurableObjects` replayed the `migrations` list without normalising it, so a stray
`null` record, rename entry or class name threw out of a step that runs on every dev-server
start. It now reuses the validator's own `objectBindingEntries` / `stringEntries`, which already
fold the identical hand-edited list.

`@lunora/astro`'s composition check scanned raw source, so a commented-out or quoted
`withLunora(...)` suppressed the "`/_lunora/*` will be unrouted" warning for an entry that
composed nothing. Comments and string literals are blanked before the probe runs; a template
literal's interpolations are kept, because those are real code.

The `CREATE TRIGGER` probe in `@lunora/d1` allowed only whitespace between the keywords, so
`CREATE /* comment */ TRIGGER` — which SQLite accepts — stopped reading as a trigger and its
body's first `;` was rejected as a second statement.

Reviewed and declined: `containers` stays in `NON_INHERITABLE_KEYS`. wrangler's own config
resolver registers it through `notInheritable(...)` with a `void 0` default, and warns that the
key "is not inherited by environments" — so resolving it to `undefined` for an environment that
omits it is exactly what wrangler does.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix: stop replays, transports and gates from dropping work silently

Six defects that all share a shape: something that looked handled was quietly discarded.

`step.do` memoizes BY NAME, and the tool step's name (`tool:<name>:<id>`) did not change when
its memoized value became an outcome envelope. A run parked across that deploy — approval
hibernation, a long multi-turn — resumes and is handed the OLD raw output back, which the new
code read as an envelope: the tool row persisted as `"undefined"` (poisoning every later turn
AND every later run on the thread) or, for a string/number/null memo, threw `Cannot use 'in'
operator`. The outcome now travels behind a wrapper key, and anything arriving without it is
read as the raw output it was. A distinct wrapper rather than probing the value: `{ ok: true }`
is an ordinary tool result, and a bare probe unwraps it to `true`.

The same tool path persisted a deterministic failure's text raw while the success path capped
it. `outcome.failed` is a server-supplied, unbounded message on a row re-rendered into every
later turn, so it is capped identically now.

The Python client synthesized an `INTERNAL` error envelope for an unreadable error body. That
routes through `parse_rpc_response` as a coded VERDICT, and `INTERNAL` is in neither
`TRANSIENT_ERROR_CODES` nor `RATE_LIMIT_ERROR_CODES` — so the offline queue settled the write
terminally. A 302 from a load balancer or a WAF's HTML page on a 4xx dropped a queued durable
write. Returning the status with no envelope restores the transport branch (`transient=True`)
that the other seven ports take. The redirect refusal itself is unchanged.

`mergeWranglerEnvironment` was exported without its return type, so a consumer could call it
but not name its result. `WranglerEnvironmentMerge` is exported now, and the CLI's composed
worker entry imports `COMPOSED_WORKER_ENTRY` instead of repeating the literal a docblock asked
it to keep in sync by hand.

`.gitignore` appends land BELOW what the file already had and git takes the last match, so
adding `.dev.vars.*` under an existing `!.dev.vars.example` re-ignored a file the templates
ship. Both writers — `lunora deploy`'s secret guard and the `lunora init` overlay — now
re-state their negations after the additions.

The template smoke matrix's TypeScript-in-bundle gate ran `find` on a directory it never
checked existed. `find` exits 1 there, `pipefail` carries it through `head`, and because both
call sites are `if ! run_deploy_dryrun …` — which suppresses errexit — the gate passed
VACUOUSLY on the one run where no bundle was emitted. It now fails with a reason.
* `@lunora/astro`'s `lunora()` integration defaults `serverEntry` to
`src/server.ts`, not `src/worker.ts`. A project on the old name and no explicit `serverEntry`
warned "not found" on every build; it now gets a warning naming the rename, why the old path
is unsafe for Astro (`lunora deploy` passes it to wrangler positionally, and the adapter
redirect's `no_bundle` then uploads it untranspiled), and the option that keeps the old name.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

### Bug Fixes

* make every template deployable, and close the SDK, deploy and adapter gaps ([#591](https://github.com/anolilab/lunora/issues/591)) ([2630283](https://github.com/anolilab/lunora/commit/26302835bdd4b02dccbed5e8e6e7b8705ff4f155))

## @lunora/config [1.0.0-alpha.190](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.189...@lunora/config@1.0.0-alpha.190) (2026-09-04)

### ⚠ BREAKING CHANGES

* the KV mutual-exclusion error is raised with code `BAD_REQUEST`
instead of `INTERNAL`, and it now fires from the admin `putValue` path as well as
`createKv`.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(vite): materialize the remote wrangler config after bindings are provisioned

`planViteRemoteBindings` ran at plugin-factory time, before any Vite hook. The temp
config it writes is a copy of `wrangler.jsonc` with `"remote": true` injected on each
eligible binding, and Lunora provisions the bindings the project's code implies from
`wranglerValidatorPlugin`'s `config` hook — so the copy was always taken one write too
early. Under `LUNORA_REMOTE` the cloudflare plugin was then pointed at a snapshot that
predated the provisioning, and the dev worker booted without the binding that had just
been written. This is the remote twin of the local defect that moving the reconcile into
`config` closed; that move did not reach this path.

Observed live against a real account on an example app: `vite dev` logged
"inferred bindings -> AI (Workers AI) (written to .../wrangler.jsonc)", the file on disk
gained `"ai": { "binding": "AI" }`, the materialized temp config did not, and a probe
route reported `["DB","LUNORA_ADMIN_TOKEN","SHARD","WORKER_ENV"]`. After the change the
same probe reports `["AI","DB","LUNORA_ADMIN_TOKEN","SHARD","WORKER_ENV"]` and the temp
config carries `"ai": { "binding": "AI", "remote": true }`.

Materialization now happens in the `config` hook, which is registered after the
validator's and therefore runs after it (both are `enforce: "pre"`). The build gate moves
with it, so `vite build` no longer writes a temp config it never uses. Cleanup folds into
the same plugin because the disposer cannot be captured before the plan exists; a
re-entered `config` hook disposes the previous generation rather than orphaning its file.
* `remoteBindingsConfigPlugin` and `remoteBindingsCleanupPlugin` are
replaced by a single `remoteBindingsPlugin(options, planOptions)`, which takes the plan
inputs rather than an already-materialized plan.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(notify): close the register-side takeover and the dead-device blackout

`ctx.push.register()` upserted a subscription with `user_id = ?` in the `DO UPDATE SET` list, so
registering an endpoint already stored for someone else re-owned it. The id is derived from the
endpoint, i.e. a caller-controlled key — the same precondition `unregister` was given an atomic
`deleteOwned` for. Registering a victim's endpoint with garbage keys under your own id took their
device dark (an encryption failure is not a gone signal, so it was never pruned either) and handed
you `unregister` over it. Both stores now refuse a put that would move a row to a different owner —
D1 in the `ON CONFLICT … DO UPDATE`'s own `WHERE`, memory with no await between check and write —
and the legacy-prefix eviction inside `put`, a DELETE on a different primary key the guarded upsert
never sees, is scoped the same way (with the CLAIM predicate, so an anonymous device that signs in
still loses its old row).

FCM dead tokens were never detected as gone. The provider forwards `body.error.message` only, and
FCM HTTP v1 keeps `UNREGISTERED` in `error.details[].errorCode`, which it drops — so the codes
`isGoneError` matched could not arrive and every uninstalled device stayed registered forever, was
re-POSTed on every broadcast, and counted `failed`. Match the `NOT_FOUND` prose the transport
actually emits, still scoped to FCM.

A gone subscription also cost four POSTs and ~2.2 s of backoff before being deleted, because
`retryMiddleware` had no `shouldRetry`; those attempts then fed a circuit breaker whose counter is
closure state shared by every channel, so two dead devices blacked out `chat`/`webhook`/`inApp` for
30 s — and the second device's result became `Circuit open`, which is not a gone signal, so it
survived to repeat it. Permanent failures are no longer retried, and the breaker is per provider and
ignores them; it still opens for five consecutive transient failures.

On the retry path a gone receipt was reported `failed`, so the pruned id went back into `failedIds`
and the narrower retry could only throw `no registered subscription` until the queue dead-lettered
an unsubscribe. It settles as `expired` now, kinded by the id's own prefix, as does an id whose row
is already gone.

Seeded `email` columns used faker's `free_email` default, so generated rows carried deliverable
gmail/hotmail/yahoo addresses; seed a staging database, run any user-driven mail flow, and the app
mails real strangers from its own verified domain. They are built on the RFC 2606 reserved
`example.com` now — goldens regenerated, since an explicit provider also shifts faker's draw.

Also: the mail capture sink logs when it has nowhere to record instead of returning a success-shaped
`uncaptured` in silence; the inbound `verify` gate proceeds only on `true`/`undefined` rather than
on anything but `false`; the queue recipe and `idempotencyKey` docs say that consumer-side dedupe is
the only mechanism, since no transport can reach Resend's `Idempotency-Key` request header; the
studio seed host answers `409 fk-parents-empty` (a code its client already decoded and nothing ever
sent) instead of returning children whose fabricated parents it drops; and `flagshipProvider`
refuses a literal empty `authToken` as the thunk path already did.
* `SubscriptionStore.put` must refuse a put that would move a row to a different
owner, and `ctx.push.register()` now rejects with `FORBIDDEN` for an endpoint registered to another
user. `@lunora/seed` generates `@example.com` addresses, changing every seeded email value.
`handleSeedRequest` returns 409 instead of 200 for a table whose foreign-key parents were not
supplied in `existingIds`.

Test doubles were the reason two of these went unnoticed and are tightened here: the notify mock
engine now wires the real resilience middleware through the same `attachResilience` production
uses (a bare `createNotification` exercised none of it), the mock push provider answers each
provider's real gone phrasing per kind, and `fakeD1` models the `ON CONFLICT … DO UPDATE … WHERE`
refusal and each of the three `DELETE` owner predicates instead of overwriting and deleting
unconditionally.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(workflow): spawn compensations under an id the engine accepts

The Workflows engine validates an instance id on `create` before it does anything
else: at most 100 characters matching `^[a-zA-Z0-9_][a-zA-Z0-9-_]*$`. `:` is not in
that class, so `ctx.parallel`'s group-saga rollback — spawned as
`<childId>:compensate` — was rejected on every attempt, in every deployment. The
rejection is not a duplicate-instance error, so the durable step burned its whole
retry budget, the catch in `compensateCompleted` logged it and moved on, and the
group failed with the completed branches never rolled back. A `chargeCard` branch
with `compensateWith: "refundCard"` took the money and refunded nothing.

The five unit tests hard-coded the `:compensate` id against a `create` double that
accepted any string, and the workerd smoke never spawns, so nothing caught it. The
double now applies the engine's own id check, and a new test asserts that every id
the package mints from a Cloudflare-shaped parent — children and compensations
alike — satisfies that grammar, so a future suffix carrying a `:` fails there.

Only the suffix is ours to constrain. The parent id it is appended to belongs to
the host, and `@lunora/platform-node` runs this same orchestrator on
`@visulima/workflow`, whose `generateRunId` mints `<definitionId>:<uuid>` and
accepts no override. A test pins that a host-issued parent id the Cloudflare engine
would refuse still fans out and compensates, so the Cloudflare grammar stays in the
assertion that belongs to Cloudflare rather than leaking into the portable path.

Also in this change:

- `ctx.parallel` reads an attached child's terminal `status()` instead of waiting
  for an event that has already been consumed. `instance.restart()` on a parent
  that had fanned out wipes the parent's step cache AND its event map, so the
  re-run spawn steps re-attach to children that already signalled; the joins then
  hibernated for the branch timeout (24 hours by default) and failed the group with
  the finished children's results sitting unread on their handles. The status read
  costs nothing on a first spawn — only the attach path performs it — and also
  recovers a join whose signal was lost for any other reason.

- `isDuplicateInstanceError` no longer misses an `already_exists` spelling. The
  predicate cannot be pinned against a live engine (miniflare never rejects a
  duplicate create at all, so the attach branch is unreachable under workerd), and
  the test now records why along with the separator variants it does defend.
* a group-saga compensation instance is now created as
`<childId>-compensate`, not `<childId>:compensate`. Nothing could observe the old
id — the engine rejected it — but an app that derived the name itself must update.
The `lunora:spawn:*` durable step now memoizes a branch outcome rather than the
child id; a parent already in flight replays the old string and joins as before.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(container): key the readiness gate on the run, not on onStop

`lunoraReadiness` was cleared only in `onStop`, but the base reaches that hook
solely through `syncPendingStoppedEvents` — which `start()` never calls (only
`startAndWaitForPorts`, `stop()` and the alarm loop do), while the monitor callback
that observes a container exit merely records the state. So an explicit `start()`
inside the up-to-three-minute window before the next alarm found the finished run's
settled gate and returned early, skipping BOTH `armHardTimeout` and the `readyOn`
probes: run 2 had no hard timeout at all and was proxied to before it reported
ready. The hard timeout's own SIGTERM lands squarely in that window, so the
runaway-cost backstop disarmed itself on the way out.

The mirror case is why "always re-arm" is not the answer: a no-op `start()` on an
already-running container — an isolate recycled under a live run, or a periodic
"ensure started" call — begins no new run, and re-arming stamped a fresh generation
that orphaned the live schedule row and pushed the total-lifetime cap out
indefinitely.

Both now hang off one synchronous observation taken before anything is started:
the container was not running (a new run — drop the old gate, arm, probe) or it was
(no new run — probe for this isolate, leave the armed schedule alone). Read before
any await, so two concurrent starts of a stopped container still share one gate.
The two sites that drop a failed gate are identity-checked, so a gate failing late
for a run that has since ended cannot discard the current run's.

The existing test called `onStop` by hand between the two starts, encoding exactly
the assumption that does not hold; it now lets the run end the way the base does.
The start double stubs both entry points and flips the container's `running` flag
the way `doStartContainer` does, so a no-op start is distinguishable from a first
start.

Also in this change:

- `startAndWaitForPorts()` resolves the Secrets Store env. It was the only start
  entry that did not, despite being the path `containerFetch` routes through and the
  one an app can call itself; `doStartContainer` reads `this.envVars`, so a container
  started that way booted without its `secretsStore` values. Resolution moves out of
  `containerFetch`, which now performs it only when a start is actually needed.

- `hardTimeout` is documented as what it is. `stop()` sends SIGTERM and does not
  escalate to `destroy()`, so a container that traps or ignores the signal outlives
  its cap; the docs promised it would "never run longer than an hour, busy or not".
  The hook docblock names the escalation an app can add.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* build: regenerate the lockfile against the released manifest versions

`alpha`'s release commits bumped `@lunora/observability` to alpha.56 and
`@lunora/platform-cloudflare` to alpha.32 without updating `pnpm-lock.yaml`, so
every CI job fails in its setup step: the workflows install with
`--frozen-lockfile`, which refuses a lockfile whose specifiers disagree with the
manifests. That turns roughly a dozen checks red at once, including both
required ones, for reasons that look unrelated to the change under review.

Regenerated rather than hand-edited — a text-merged lockfile passes locally and
fails on the merge ref CI actually builds.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* test(flags): reword a comment that tripped the secret-entropy rule

The literal env-var reference in the new test's comment reads as a high-entropy
string to `no-secrets`, which fails `lint:eslint` at --max-warnings=0. The
comment says the same thing without spelling the identifier.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix: close the id, run-identity and provisioning gaps left open

`ctx.parallel`'s group-saga rollback was still unreachable, gated on length instead of the colon.
The engine's create-time id check tests `id.length > 100` BEFORE the character class, and a branch
id is caller-controlled right up to that ceiling — an explicit `branch(…, { id })`, or a derived
`<parentId>-c<n>` under a long host-issued parent. Adding `-compensate` puts the rollback over it,
`create` rejects, `compensateCompleted` logs and continues, and a completed branch that took payment
is never refunded. An over-long compensation id now folds back under the ceiling, keeping a digest
of the whole child id and the readable suffix. The regression test's short synthetic parent only
ever exercised the character class; it says so now, and a 90-character branch id covers the rest.

`codeTool` and `agent.asTool()` could never be used together. `codeTool` gives each script step a
tool-call id of `${toolCallId}:${step.id}` and takes any tool in its map, so `agentAsTool`'s
`sub-<name>-<toolCallId>` carried a colon into `create`, which rejects it — not as a duplicate, so
it rethrows and the per-step `step.do` burns its retries. The call id is hashed into the instance id
now (the thread key still carries it raw), and the docblock that called this "a note for whoever
changes the shape, not a live hazard" is gone. The agent binding double applies the engine's own id
check, which is what let this pass unnoticed.

The attach path returned a child's outcome straight into the durable step cache while only the event
path bounded it. Both channels cap at 1 MiB, and a step return the host cannot serialise aborts the
instance rather than failing one branch, so the attach path bounds it the same way.

Provisioning was reachable only through `validateWrangler`. `reconcileBindingsSafely` lived in the
wrangler validator's `config` hook, so turning the CHECKS off — an option whose name promises
nothing about writes — took the write back out of `config`, and the Cloudflare plugin parsed
`wrangler.jsonc`, and `remoteBindingsPlugin` copied it, before the binding existed: the exact
missing-`env.DB` boot that hook was moved to fix. It is its own unconditionally registered plugin
now, still `enforce: "pre"` and still ahead of the remote-bindings copy.

A re-entrant Vite `config` pass left `configPath` naming a deleted file: cleanup unlinked temp A, a
new plan wrote temp B, and `withRemoteBindings` read the A still on the options object as a
user-supplied path and returned unchanged. The plugin tracks what it injected, so only a path it did
not write counts as the user's.

The container's `beginStart()` snapshot was a TOCTOU across two awaits — a Secrets Store RPC, and
the base's own pre-start work. A container exiting in that window let a new run start with
`wasRunning === true`, so the hard timeout was never armed and (via `start()`) the readiness probes
were skipped too: run 2 ran uncapped and was proxied to before it reported ready. The snapshot moved
past the secrets resolution, and an `onStop` observed ACROSS the base call now demotes it. What
remains uncovered is an exit inside `start()`'s own base call, which never syncs pending stop
events — documented on `beginStart`, along with the hard timeout being a one-shot signal that
nothing re-sends to a container ignoring SIGTERM.

Docs and comments that overstated a guarantee: the mail queue recipe promised exactly-once for a
mark written after the send and read from an eventually-consistent store; `register()`'s owner guard
hard-fails browser account switching, because `subscribeToPush` reuses the browser's subscription
and every account derives the same id, so the README now makes the sign-out `unregister` part of the
recipe rather than an aside; the half-open breaker lets through every send already in flight, not
"exactly one"; `isPermanentFailure` is channel-less as well as kind-less and now governs retry for
chat/webhook/inApp; the duplicate-instance matcher is unreachable LOCALLY, not in production, which
is why `createOrAttach` exists at all.
* `flagshipProvider({ authToken: "" })` now throws at construction instead of
evaluating flags against their checked-in defaults — a deployment reading an unset secret straight
off `env` fails to boot rather than failing closed in silence. Omit `authToken` for an
unauthenticated endpoint, or pass a thunk. A sub-agent child run's instance id is now
`sub-<name>-<digest>` rather than `sub-<name>-<toolCallId>`, so a run in flight across the upgrade
starts a second child instead of re-attaching.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* chore(deps): regenerate the lockfile after merging alpha

The merge took the branch's lockfile, which still carried the released-version
specifiers the new root overrides replace.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

### Bug Fixes

* make saga compensation, container restarts and push ownership actually work ([#592](https://github.com/anolilab/lunora/issues/592)) ([6fae07a](https://github.com/anolilab/lunora/commit/6fae07a056a6c93fea1fc11aa88c8d35ee031019))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.157
* **@lunora/container:** upgraded to 1.0.0-alpha.44
* **@lunora/seed:** upgraded to 1.0.0-alpha.107
* **@lunora/studio:** upgraded to 1.0.0-alpha.153

## @lunora/config [1.0.0-alpha.189](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.188...@lunora/config@1.0.0-alpha.189) (2026-09-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.156
* **@lunora/seed:** upgraded to 1.0.0-alpha.106
* **@lunora/studio:** upgraded to 1.0.0-alpha.152

## @lunora/config [1.0.0-alpha.188](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.187...@lunora/config@1.0.0-alpha.188) (2026-09-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.154
* **@lunora/container:** upgraded to 1.0.0-alpha.42
* **@lunora/studio:** upgraded to 1.0.0-alpha.150

## @lunora/config [1.0.0-alpha.187](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.186...@lunora/config@1.0.0-alpha.187) (2026-09-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.153
* **@lunora/seed:** upgraded to 1.0.0-alpha.104
* **@lunora/studio:** upgraded to 1.0.0-alpha.149

## @lunora/config [1.0.0-alpha.186](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.185...@lunora/config@1.0.0-alpha.186) (2026-09-03)

### Bug Fixes

* audit rounds 14-16 ([#586](https://github.com/anolilab/lunora/issues/586)) ([6a09b74](https://github.com/anolilab/lunora/commit/6a09b746cfc9fb36f451c208b7a1c3eac16e56f4))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.152
* **@lunora/seed:** upgraded to 1.0.0-alpha.103
* **@lunora/studio:** upgraded to 1.0.0-alpha.148

## @lunora/config [1.0.0-alpha.185](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.184...@lunora/config@1.0.0-alpha.185) (2026-09-03)

### ⚠ BREAKING CHANGES

* 34 public API changes across mail, storage, payment, replica,
studio, workflow, agent, codegen, cli and the shard runtime. The full list is in

### Bug Fixes

* audit rounds 7-11 ([#579](https://github.com/anolilab/lunora/issues/579)) ([224a42a](https://github.com/anolilab/lunora/commit/224a42a741f524e0110da55917c79fd08c90a885))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.151
* **@lunora/container:** upgraded to 1.0.0-alpha.41
* **@lunora/errors:** upgraded to 1.0.0-alpha.30
* **@lunora/seed:** upgraded to 1.0.0-alpha.102
* **@lunora/studio:** upgraded to 1.0.0-alpha.147

## @lunora/config [1.0.0-alpha.184](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.183...@lunora/config@1.0.0-alpha.184) (2026-09-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.150
* **@lunora/seed:** upgraded to 1.0.0-alpha.101
* **@lunora/studio:** upgraded to 1.0.0-alpha.146

## @lunora/config [1.0.0-alpha.183](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.182...@lunora/config@1.0.0-alpha.183) (2026-09-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.149
* **@lunora/container:** upgraded to 1.0.0-alpha.40
* **@lunora/errors:** upgraded to 1.0.0-alpha.29
* **@lunora/seed:** upgraded to 1.0.0-alpha.100
* **@lunora/studio:** upgraded to 1.0.0-alpha.145

## @lunora/config [1.0.0-alpha.182](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.181...@lunora/config@1.0.0-alpha.182) (2026-09-01)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.148
* **@lunora/container:** upgraded to 1.0.0-alpha.39
* **@lunora/errors:** upgraded to 1.0.0-alpha.28
* **@lunora/seed:** upgraded to 1.0.0-alpha.99
* **@lunora/studio:** upgraded to 1.0.0-alpha.144

## @lunora/config [1.0.0-alpha.181](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.180...@lunora/config@1.0.0-alpha.181) (2026-09-01)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.147
* **@lunora/seed:** upgraded to 1.0.0-alpha.98
* **@lunora/studio:** upgraded to 1.0.0-alpha.143

## @lunora/config [1.0.0-alpha.180](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.179...@lunora/config@1.0.0-alpha.180) (2026-09-01)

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

* **@lunora/codegen:** upgraded to 1.0.0-alpha.146
* **@lunora/container:** upgraded to 1.0.0-alpha.38
* **@lunora/errors:** upgraded to 1.0.0-alpha.27
* **@lunora/seed:** upgraded to 1.0.0-alpha.97
* **@lunora/studio:** upgraded to 1.0.0-alpha.142

## @lunora/config [1.0.0-alpha.179](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.178...@lunora/config@1.0.0-alpha.179) (2026-08-31)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.145

## @lunora/config [1.0.0-alpha.178](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.177...@lunora/config@1.0.0-alpha.178) (2026-08-31)

### Bug Fixes

* close the silent-success class across all 55 packages ([#536](https://github.com/anolilab/lunora/issues/536)) ([dad6b74](https://github.com/anolilab/lunora/commit/dad6b74b79dd336b13f0b922a6ab32d3345c9657))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.144
* **@lunora/seed:** upgraded to 1.0.0-alpha.96
* **@lunora/studio:** upgraded to 1.0.0-alpha.141

## @lunora/config [1.0.0-alpha.177](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.176...@lunora/config@1.0.0-alpha.177) (2026-08-30)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.140

## @lunora/config [1.0.0-alpha.176](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.175...@lunora/config@1.0.0-alpha.176) (2026-08-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.143
* **@lunora/seed:** upgraded to 1.0.0-alpha.95
* **@lunora/studio:** upgraded to 1.0.0-alpha.139

## @lunora/config [1.0.0-alpha.175](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.174...@lunora/config@1.0.0-alpha.175) (2026-08-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.142
* **@lunora/seed:** upgraded to 1.0.0-alpha.94

## @lunora/config [1.0.0-alpha.174](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.173...@lunora/config@1.0.0-alpha.174) (2026-08-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.141
* **@lunora/studio:** upgraded to 1.0.0-alpha.138

## @lunora/config [1.0.0-alpha.173](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.172...@lunora/config@1.0.0-alpha.173) (2026-08-29)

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

### Features

* **cli:** let dev be a participant — readiness signal + binding manifest ([#523](https://github.com/anolilab/lunora/issues/523)) ([5d2c2ab](https://github.com/anolilab/lunora/commit/5d2c2abc56878f9c884115c41731144f6a41fcca))

### Build System

* ship .mjs everywhere and make packem warnings fatal ([#526](https://github.com/anolilab/lunora/issues/526)) ([b3eaacc](https://github.com/anolilab/lunora/commit/b3eaacc5a31fe4634a5f4a6c59fda6fbbc8315e1))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.140
* **@lunora/container:** upgraded to 1.0.0-alpha.37
* **@lunora/errors:** upgraded to 1.0.0-alpha.26
* **@lunora/seed:** upgraded to 1.0.0-alpha.93
* **@lunora/studio:** upgraded to 1.0.0-alpha.137

## @lunora/config [1.0.0-alpha.172](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.171...@lunora/config@1.0.0-alpha.172) (2026-08-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.139
* **@lunora/studio:** upgraded to 1.0.0-alpha.136

## @lunora/config [1.0.0-alpha.171](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.170...@lunora/config@1.0.0-alpha.171) (2026-08-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.138
* **@lunora/container:** upgraded to 1.0.0-alpha.36
* **@lunora/errors:** upgraded to 1.0.0-alpha.25
* **@lunora/seed:** upgraded to 1.0.0-alpha.92
* **@lunora/studio:** upgraded to 1.0.0-alpha.135

## @lunora/config [1.0.0-alpha.170](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.169...@lunora/config@1.0.0-alpha.170) (2026-08-28)

### Bug Fixes

* **cli,docs:** close three gaps in codegen's contract with the build ([#521](https://github.com/anolilab/lunora/issues/521)) ([b38067a](https://github.com/anolilab/lunora/commit/b38067a82f1931a2e1d9fecd399ad091d25a161c))

## @lunora/config [1.0.0-alpha.169](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.168...@lunora/config@1.0.0-alpha.169) (2026-08-28)

### Bug Fixes

* **codegen:** close eight silent-drop gaps in procedure discovery ([#513](https://github.com/anolilab/lunora/issues/513)) ([e393e49](https://github.com/anolilab/lunora/commit/e393e494c0145ad78e0f2b1e27798ed96e7039a3))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.137
* **@lunora/seed:** upgraded to 1.0.0-alpha.91
* **@lunora/studio:** upgraded to 1.0.0-alpha.134

## @lunora/config [1.0.0-alpha.168](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.167...@lunora/config@1.0.0-alpha.168) (2026-08-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.136

## @lunora/config [1.0.0-alpha.167](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.166...@lunora/config@1.0.0-alpha.167) (2026-08-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.135

## @lunora/config [1.0.0-alpha.166](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.165...@lunora/config@1.0.0-alpha.166) (2026-08-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.134
* **@lunora/seed:** upgraded to 1.0.0-alpha.90
* **@lunora/studio:** upgraded to 1.0.0-alpha.133

## @lunora/config [1.0.0-alpha.165](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.164...@lunora/config@1.0.0-alpha.165) (2026-08-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.133
* **@lunora/seed:** upgraded to 1.0.0-alpha.89
* **@lunora/studio:** upgraded to 1.0.0-alpha.132

## @lunora/config [1.0.0-alpha.164](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.163...@lunora/config@1.0.0-alpha.164) (2026-08-27)

### Bug Fixes

* **codegen,cli:** generated output that compiles, refinements that don't abort the run, and a --no-codegen that takes effect ([#500](https://github.com/anolilab/lunora/issues/500)) ([8500289](https://github.com/anolilab/lunora/commit/85002899c3de93d87e0741869115d89199dfca97))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.132

## @lunora/config [1.0.0-alpha.163](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.162...@lunora/config@1.0.0-alpha.163) (2026-08-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.131
* **@lunora/seed:** upgraded to 1.0.0-alpha.88
* **@lunora/studio:** upgraded to 1.0.0-alpha.131

## @lunora/config [1.0.0-alpha.162](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.161...@lunora/config@1.0.0-alpha.162) (2026-08-26)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.130

## @lunora/config [1.0.0-alpha.161](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.160...@lunora/config@1.0.0-alpha.161) (2026-08-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.130
* **@lunora/studio:** upgraded to 1.0.0-alpha.129

## @lunora/config [1.0.0-alpha.160](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.159...@lunora/config@1.0.0-alpha.160) (2026-08-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.129
* **@lunora/seed:** upgraded to 1.0.0-alpha.87
* **@lunora/studio:** upgraded to 1.0.0-alpha.128

## @lunora/config [1.0.0-alpha.159](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.158...@lunora/config@1.0.0-alpha.159) (2026-08-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.128
* **@lunora/seed:** upgraded to 1.0.0-alpha.86
* **@lunora/studio:** upgraded to 1.0.0-alpha.127

## @lunora/config [1.0.0-alpha.158](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.157...@lunora/config@1.0.0-alpha.158) (2026-08-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.127
* **@lunora/seed:** upgraded to 1.0.0-alpha.85
* **@lunora/studio:** upgraded to 1.0.0-alpha.126

## @lunora/config [1.0.0-alpha.157](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.156...@lunora/config@1.0.0-alpha.157) (2026-08-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.126
* **@lunora/container:** upgraded to 1.0.0-alpha.35
* **@lunora/errors:** upgraded to 1.0.0-alpha.24
* **@lunora/seed:** upgraded to 1.0.0-alpha.84
* **@lunora/studio:** upgraded to 1.0.0-alpha.125

## @lunora/config [1.0.0-alpha.156](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.155...@lunora/config@1.0.0-alpha.156) (2026-08-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.125
* **@lunora/container:** upgraded to 1.0.0-alpha.34
* **@lunora/errors:** upgraded to 1.0.0-alpha.23
* **@lunora/seed:** upgraded to 1.0.0-alpha.83
* **@lunora/studio:** upgraded to 1.0.0-alpha.124

## @lunora/config [1.0.0-alpha.155](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.154...@lunora/config@1.0.0-alpha.155) (2026-08-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.124
* **@lunora/seed:** upgraded to 1.0.0-alpha.82
* **@lunora/studio:** upgraded to 1.0.0-alpha.123

## @lunora/config [1.0.0-alpha.154](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.153...@lunora/config@1.0.0-alpha.154) (2026-08-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.123

## @lunora/config [1.0.0-alpha.153](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.152...@lunora/config@1.0.0-alpha.153) (2026-08-25)

### ⚠ BREAKING CHANGES

* **server:** previously-accepted `contains` on non-string filter
columns is no longer honoured. Consistent with the module's allow-list
mechanism (v.object strips undeclared keys), the key is stripped/dropped
rather than rejected with a validation error — the predicate never
reaches the SQL compiler. Alpha branch, no back-compat shim.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01P2mHUwAGcpzDrv4ZNd8MLG

* fix(server): redact camelCase and lowercase secret keys

redactSecrets' keyed-value pass matched any identifier key but tested it
against an uppercase-only suffix regex, so exactly the spellings that
appear in request bodies and thrown errors (password, apiToken,
authSecret) fell through unredacted unless the value happened to hit a
prefix or entropy heuristic.

The suffix regex now matches key/password/secret/token as a real word in
SCREAMING_SNAKE, lower snake/bare, or camelCase form, with a boundary so
MONKEY/monkey/donkey (suffix mid-word) no longer match — the old regex
redacted MONKEY=..., a false positive the boundary removes rather than
extends. Camel-hump keys like sortKey are deliberate over-redaction.

The duplicated regex in @lunora/config's .dev.vars scaffolder (and its
test mirror) is kept byte-identical per the existing cross-reference
comment.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01P2mHUwAGcpzDrv4ZNd8MLG

* docs(server): pin storageRules getUrl sync contract

getUrl is the only synchronous member of the storageRules guarded
surface; the wrapping loop's untyped (unknown) return would let a future
async/await refactor silently turn ctx.storage.getUrl into a Promise for
guarded procedures only. Document the invariant at the declaration and
pin it with a test asserting the wrapped call returns a plain string,
not a thenable. No behaviour change.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01P2mHUwAGcpzDrv4ZNd8MLG

* perf(server): bound presence reads and self-reap

listPresent collected every row a room had ever accumulated (the TTL is
a read-time filter that hides stale rows but never deletes them) and the
sweep is an internal mutation nothing schedules by default, so an app
that skipped wiring a cron degraded as O(live-set x historical-rows) per
TTL window — on the hottest query in the module, re-run for every
subscriber on every heartbeat.

Two local fixes:
- a (roomId, lastSeen) index and a maxMembers option (default 512):
  listPresent now reads newest-first with a hard cap, so cost scales
  with the cap, not with rows ever written; the in-memory sort is gone
  since index order already delivers newest-first.
- the heartbeat opportunistically reaps up to 8 of its room's oldest
  rows per beat, using a cutoff a full max(grace, ttl) window behind the
  visibility cutoff so a row the read filter could still show — or a
  grace-window reconnect could revive — is never deleted. Active rooms
  self-clean; sweep remains as optional bulk hardening.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01P2mHUwAGcpzDrv4ZNd8MLG

* fix(server): unify the secret-key rule in shared/

Four copies of the "does this key name imply a secret" regex existed —
the runtime redactor, the .dev.vars scaffolder, `lunora deploy`'s
required-secret resolver and `lunora doctor` — kept in step only by a
comment. Two had just been updated for camelCase keys and two had not,
so `apiToken` in a .dev.vars was a secret to the runtime and ordinary
config to the CLI.

They are now one definition in shared/secret-key.ts (zero-dep,
bundler-inlined, so no dependency edge between the app runtime and the
CLI/config layer).

The rule also fixes a regression the boundary-based regex introduced:
requiring `^`/`_`/`-` immediately before the suffix silently stopped
matching no-separator compounds the original caught — OPENAI_APIKEY,
APITOKEN, MYPASSWORD, AUTHSECRET — leaving a short or low-entropy secret
under one of those names unredacted in logs and unminted by the
scaffolder. Matching is now a plain case-insensitive suffix, which also
picks up the Title-case and kebab spellings (Api_Key, Auth-Token) the
previous doc claimed to cover.

MONKEY/monkey/donkey stay excluded by an explicit word list rather than
a boundary rule: MONKEY and APIKEY are structurally identical, so no
positional rule can separate them, and the word list is the only honest
way to keep both properties.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01P2mHUwAGcpzDrv4ZNd8MLG

* fix(server): treat enum columns as string filter columns

Gating `contains` on `validator.kind` alone judged an enum column —
`v.union(v.literal("open"), v.literal("closed"))`, kind "union" — and a
bare `v.literal("x")` as non-string, so the operator was omitted from
the generated validator. Because `v.object` strips an undeclared key and
an emptied predicate is dropped, `?where[status][contains]=ope` against
an enum column silently returned the UNFILTERED set rather than failing
— a silent widening wherever a list filter is doing the scoping.

A union now counts as string-typed when every member is (v.null()
members are transparent, so a nullable string union qualifies); a mixed
union still refuses, since `contains` would otherwise reach non-string
values.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01P2mHUwAGcpzDrv4ZNd8MLG

* fix(server): name the presence cap for sessions, not members

The bounded `listPresent` read caps SESSION ROWS — one per (roomId,
sessionId), so one per open tab — but the option was called maxMembers
and documented as a member cap, and the multi-tab dedup runs after the
read. A 300-person room at two tabs each is 600 rows, so the 512 default
silently truncated ~90 live, currently-heartbeating users out of "who's
here" where the previous unbounded read was complete.

Renamed to `maxSessions`, documented as a session cap to be sized
against expected tabs, and the default raised to 1024. A non-finite
value now falls back to the default instead of reaching the reader as
`LIMIT NaN` (Math.max(1, Math.floor(NaN)) is NaN).

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01P2mHUwAGcpzDrv4ZNd8MLG

* fix(server): redact any key ending in a secret suffix

The word list excluding ordinary "-key" words (MONKEY, DONKEY, …) is
gone. It never delivered the property it claimed — turnkey, hokey,
lowkey and smokey all end in "key" and were absent, so the list bought
the appearance of precision and none of it, while being unbounded and
unjustifiable to the next reader.

MONKEY and APIKEY are structurally identical, so the only question is
which way to fail. For a redactor over log and error text, over-
redaction is the safe direction: masking a variable named MONKEY costs
one confusing log line, missing APITOKEN costs the credential. The
JSDoc now states that as the deliberate trade, and the tests assert
MONKEY/monkey/sortKey ARE redacted.

The one consumer that writes rather than logs is safe under over-
matching too: the .dev.vars scaffolder mints a value only where the
example held a placeholder, so an over-match fills a placeholder the
user had to fill anyway and never overwrites a real value.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01P2mHUwAGcpzDrv4ZNd8MLG

* test(server): suppress the redaction fixture on the secret scanner

`MYPASSWORD=abc` is an input to a redaction assertion, not a credential, but
the scanner reads the assignment shape and fails the Secrets job. Marked with
`gitleaks:allow` the same way the other redaction and column-name fixtures in
this repo are.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_016xX4FTtqmhWH97TomT8uww

### Bug Fixes

* **config:** parse .dev.vars like wrangler ([#461](https://github.com/anolilab/lunora/issues/461)) ([258fbb7](https://github.com/anolilab/lunora/commit/258fbb70b3c39aec9d33a5254ef384258acc0cfa))
* **server:** harden validation, presence, filters ([#441](https://github.com/anolilab/lunora/issues/441)) ([ca46d51](https://github.com/anolilab/lunora/commit/ca46d510a3f865df6ed547b4b9521ac625e055a3))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.122
* **@lunora/seed:** upgraded to 1.0.0-alpha.81
* **@lunora/studio:** upgraded to 1.0.0-alpha.122

## @lunora/config [1.0.0-alpha.152](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.151...@lunora/config@1.0.0-alpha.152) (2026-08-24)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.121
* **@lunora/seed:** upgraded to 1.0.0-alpha.80
* **@lunora/studio:** upgraded to 1.0.0-alpha.120

## @lunora/config [1.0.0-alpha.151](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.150...@lunora/config@1.0.0-alpha.151) (2026-08-24)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.120
* **@lunora/container:** upgraded to 1.0.0-alpha.33
* **@lunora/seed:** upgraded to 1.0.0-alpha.79

## @lunora/config [1.0.0-alpha.150](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.149...@lunora/config@1.0.0-alpha.150) (2026-08-23)

### Bug Fixes

* **cli:** guard sdk vendoring and imports ([#443](https://github.com/anolilab/lunora/issues/443)) ([981a0fa](https://github.com/anolilab/lunora/commit/981a0fabfd9ffd2d6c1d14604694ea8881f15e78))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.119
* **@lunora/seed:** upgraded to 1.0.0-alpha.78
* **@lunora/studio:** upgraded to 1.0.0-alpha.119

## @lunora/config [1.0.0-alpha.149](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.148...@lunora/config@1.0.0-alpha.149) (2026-08-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.118
* **@lunora/studio:** upgraded to 1.0.0-alpha.118

## @lunora/config [1.0.0-alpha.148](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.147...@lunora/config@1.0.0-alpha.148) (2026-08-22)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.117

## @lunora/config [1.0.0-alpha.147](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.146...%40lunora%2Fconfig%401.0.0-alpha.147) (2026-08-19)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.117
* **@lunora/studio:** upgraded to 1.0.0-alpha.116

## @lunora/config [1.0.0-alpha.146](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.145...%40lunora%2Fconfig%401.0.0-alpha.146) (2026-08-18)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.116
* **@lunora/studio:** upgraded to 1.0.0-alpha.115

## @lunora/config [1.0.0-alpha.145](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.144...%40lunora%2Fconfig%401.0.0-alpha.145) (2026-08-18)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.115
* **@lunora/seed:** upgraded to 1.0.0-alpha.77
* **@lunora/studio:** upgraded to 1.0.0-alpha.114

## @lunora/config [1.0.0-alpha.144](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.143...%40lunora%2Fconfig%401.0.0-alpha.144) (2026-08-18)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.114
* **@lunora/container:** upgraded to 1.0.0-alpha.32
* **@lunora/seed:** upgraded to 1.0.0-alpha.76
* **@lunora/studio:** upgraded to 1.0.0-alpha.113

## @lunora/config [1.0.0-alpha.143](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.142...%40lunora%2Fconfig%401.0.0-alpha.143) (2026-08-18)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.113
* **@lunora/seed:** upgraded to 1.0.0-alpha.75
* **@lunora/studio:** upgraded to 1.0.0-alpha.112

## @lunora/config [1.0.0-alpha.142](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.141...%40lunora%2Fconfig%401.0.0-alpha.142) (2026-08-18)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.111

## @lunora/config [1.0.0-alpha.141](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.140...%40lunora%2Fconfig%401.0.0-alpha.141) (2026-08-15)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.112
* **@lunora/seed:** upgraded to 1.0.0-alpha.74
* **@lunora/studio:** upgraded to 1.0.0-alpha.110

## @lunora/config [1.0.0-alpha.140](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.139...%40lunora%2Fconfig%401.0.0-alpha.140) (2026-08-14)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.111

## @lunora/config [1.0.0-alpha.139](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.138...%40lunora%2Fconfig%401.0.0-alpha.139) (2026-08-14)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.110
* **@lunora/container:** upgraded to 1.0.0-alpha.31
* **@lunora/errors:** upgraded to 1.0.0-alpha.22
* **@lunora/seed:** upgraded to 1.0.0-alpha.73
* **@lunora/studio:** upgraded to 1.0.0-alpha.109

## @lunora/config [1.0.0-alpha.138](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.137...%40lunora%2Fconfig%401.0.0-alpha.138) (2026-08-12)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.109
* **@lunora/seed:** upgraded to 1.0.0-alpha.72
* **@lunora/studio:** upgraded to 1.0.0-alpha.108

## @lunora/config [1.0.0-alpha.137](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.136...%40lunora%2Fconfig%401.0.0-alpha.137) (2026-08-11)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.108
* **@lunora/seed:** upgraded to 1.0.0-alpha.71
* **@lunora/studio:** upgraded to 1.0.0-alpha.107

## @lunora/config [1.0.0-alpha.136](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.135...%40lunora%2Fconfig%401.0.0-alpha.136) (2026-08-11)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.107
* **@lunora/studio:** upgraded to 1.0.0-alpha.106

## @lunora/config [1.0.0-alpha.135](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.134...%40lunora%2Fconfig%401.0.0-alpha.135) (2026-08-11)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.106
* **@lunora/container:** upgraded to 1.0.0-alpha.30
* **@lunora/errors:** upgraded to 1.0.0-alpha.21
* **@lunora/seed:** upgraded to 1.0.0-alpha.70
* **@lunora/studio:** upgraded to 1.0.0-alpha.105

## @lunora/config [1.0.0-alpha.134](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.133...%40lunora%2Fconfig%401.0.0-alpha.134) (2026-08-11)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.105

## @lunora/config [1.0.0-alpha.133](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.132...%40lunora%2Fconfig%401.0.0-alpha.133) (2026-08-11)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.104

## @lunora/config [1.0.0-alpha.132](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.131...%40lunora%2Fconfig%401.0.0-alpha.132) (2026-08-10)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.103
* **@lunora/studio:** upgraded to 1.0.0-alpha.104

## @lunora/config [1.0.0-alpha.131](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.130...%40lunora%2Fconfig%401.0.0-alpha.131) (2026-08-10)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.102
* **@lunora/seed:** upgraded to 1.0.0-alpha.69
* **@lunora/studio:** upgraded to 1.0.0-alpha.103

## @lunora/config [1.0.0-alpha.130](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.129...%40lunora%2Fconfig%401.0.0-alpha.130) (2026-08-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.101
* **@lunora/container:** upgraded to 1.0.0-alpha.27
* **@lunora/errors:** upgraded to 1.0.0-alpha.18
* **@lunora/seed:** upgraded to 1.0.0-alpha.68
* **@lunora/studio:** upgraded to 1.0.0-alpha.102

## @lunora/config [1.0.0-alpha.129](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.128...%40lunora%2Fconfig%401.0.0-alpha.129) (2026-08-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.100
* **@lunora/studio:** upgraded to 1.0.0-alpha.101

## @lunora/config [1.0.0-alpha.128](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.127...%40lunora%2Fconfig%401.0.0-alpha.128) (2026-08-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.99
* **@lunora/container:** upgraded to 1.0.0-alpha.26
* **@lunora/errors:** upgraded to 1.0.0-alpha.17
* **@lunora/seed:** upgraded to 1.0.0-alpha.67
* **@lunora/studio:** upgraded to 1.0.0-alpha.100

## @lunora/config [1.0.0-alpha.127](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.126...%40lunora%2Fconfig%401.0.0-alpha.127) (2026-08-08)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.98

## @lunora/config [1.0.0-alpha.126](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.125...%40lunora%2Fconfig%401.0.0-alpha.126) (2026-08-08)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.97

## @lunora/config [1.0.0-alpha.125](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.124...%40lunora%2Fconfig%401.0.0-alpha.125) (2026-08-07)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.96
* **@lunora/seed:** upgraded to 1.0.0-alpha.66
* **@lunora/studio:** upgraded to 1.0.0-alpha.99

## @lunora/config [1.0.0-alpha.124](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.123...%40lunora%2Fconfig%401.0.0-alpha.124) (2026-08-07)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.95
* **@lunora/seed:** upgraded to 1.0.0-alpha.65
* **@lunora/studio:** upgraded to 1.0.0-alpha.98

## @lunora/config [1.0.0-alpha.123](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.122...%40lunora%2Fconfig%401.0.0-alpha.123) (2026-08-07)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.94
* **@lunora/container:** upgraded to 1.0.0-alpha.25
* **@lunora/errors:** upgraded to 1.0.0-alpha.16
* **@lunora/seed:** upgraded to 1.0.0-alpha.64
* **@lunora/studio:** upgraded to 1.0.0-alpha.97

## @lunora/config [1.0.0-alpha.122](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.121...%40lunora%2Fconfig%401.0.0-alpha.122) (2026-08-07)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.93
* **@lunora/container:** upgraded to 1.0.0-alpha.24
* **@lunora/errors:** upgraded to 1.0.0-alpha.15
* **@lunora/seed:** upgraded to 1.0.0-alpha.63
* **@lunora/studio:** upgraded to 1.0.0-alpha.96

## @lunora/config [1.0.0-alpha.121](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.120...%40lunora%2Fconfig%401.0.0-alpha.121) (2026-08-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.92

## @lunora/config [1.0.0-alpha.120](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.119...%40lunora%2Fconfig%401.0.0-alpha.120) (2026-08-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.91

## @lunora/config [1.0.0-alpha.119](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.118...%40lunora%2Fconfig%401.0.0-alpha.119) (2026-08-04)

## @lunora/config [1.0.0-alpha.118](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.117...%40lunora%2Fconfig%401.0.0-alpha.118) (2026-08-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.90
* **@lunora/container:** upgraded to 1.0.0-alpha.23
* **@lunora/errors:** upgraded to 1.0.0-alpha.14
* **@lunora/seed:** upgraded to 1.0.0-alpha.62
* **@lunora/studio:** upgraded to 1.0.0-alpha.95

## @lunora/config [1.0.0-alpha.117](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.116...%40lunora%2Fconfig%401.0.0-alpha.117) (2026-08-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.89
* **@lunora/seed:** upgraded to 1.0.0-alpha.61
* **@lunora/studio:** upgraded to 1.0.0-alpha.94

## @lunora/config [1.0.0-alpha.116](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.115...%40lunora%2Fconfig%401.0.0-alpha.116) (2026-08-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.88
* **@lunora/container:** upgraded to 1.0.0-alpha.22
* **@lunora/studio:** upgraded to 1.0.0-alpha.93

## @lunora/config [1.0.0-alpha.115](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.114...%40lunora%2Fconfig%401.0.0-alpha.115) (2026-08-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.87
* **@lunora/container:** upgraded to 1.0.0-alpha.21
* **@lunora/errors:** upgraded to 1.0.0-alpha.13
* **@lunora/seed:** upgraded to 1.0.0-alpha.60
* **@lunora/studio:** upgraded to 1.0.0-alpha.92

## @lunora/config [1.0.0-alpha.114](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.113...%40lunora%2Fconfig%401.0.0-alpha.114) (2026-08-04)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.91

## @lunora/config [1.0.0-alpha.113](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.112...%40lunora%2Fconfig%401.0.0-alpha.113) (2026-08-03)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.90

## @lunora/config [1.0.0-alpha.112](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.111...%40lunora%2Fconfig%401.0.0-alpha.112) (2026-08-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.86
* **@lunora/seed:** upgraded to 1.0.0-alpha.59
* **@lunora/studio:** upgraded to 1.0.0-alpha.89

## @lunora/config [1.0.0-alpha.111](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.110...%40lunora%2Fconfig%401.0.0-alpha.111) (2026-08-03)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.88

## @lunora/config [1.0.0-alpha.110](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.109...%40lunora%2Fconfig%401.0.0-alpha.110) (2026-08-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.85
* **@lunora/seed:** upgraded to 1.0.0-alpha.58
* **@lunora/studio:** upgraded to 1.0.0-alpha.87

## @lunora/config [1.0.0-alpha.109](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.108...%40lunora%2Fconfig%401.0.0-alpha.109) (2026-08-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.84

## @lunora/config [1.0.0-alpha.108](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.107...%40lunora%2Fconfig%401.0.0-alpha.108) (2026-08-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.83
* **@lunora/seed:** upgraded to 1.0.0-alpha.57
* **@lunora/studio:** upgraded to 1.0.0-alpha.86

## @lunora/config [1.0.0-alpha.107](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.106...%40lunora%2Fconfig%401.0.0-alpha.107) (2026-07-31)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.82
* **@lunora/seed:** upgraded to 1.0.0-alpha.56
* **@lunora/studio:** upgraded to 1.0.0-alpha.85

## @lunora/config [1.0.0-alpha.106](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.105...%40lunora%2Fconfig%401.0.0-alpha.106) (2026-07-31)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.81
* **@lunora/container:** upgraded to 1.0.0-alpha.18
* **@lunora/errors:** upgraded to 1.0.0-alpha.10
* **@lunora/seed:** upgraded to 1.0.0-alpha.55
* **@lunora/studio:** upgraded to 1.0.0-alpha.84

## @lunora/config [1.0.0-alpha.105](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.104...%40lunora%2Fconfig%401.0.0-alpha.105) (2026-07-31)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.80
* **@lunora/seed:** upgraded to 1.0.0-alpha.54
* **@lunora/studio:** upgraded to 1.0.0-alpha.83

## @lunora/config [1.0.0-alpha.104](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.103...%40lunora%2Fconfig%401.0.0-alpha.104) (2026-07-30)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.82

## @lunora/config [1.0.0-alpha.103](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.102...%40lunora%2Fconfig%401.0.0-alpha.103) (2026-07-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.77
* **@lunora/seed:** upgraded to 1.0.0-alpha.52
* **@lunora/studio:** upgraded to 1.0.0-alpha.81

## @lunora/config [1.0.0-alpha.102](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.101...%40lunora%2Fconfig%401.0.0-alpha.102) (2026-07-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.76
* **@lunora/seed:** upgraded to 1.0.0-alpha.51
* **@lunora/studio:** upgraded to 1.0.0-alpha.80

## @lunora/config [1.0.0-alpha.101](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.100...%40lunora%2Fconfig%401.0.0-alpha.101) (2026-07-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.75
* **@lunora/container:** upgraded to 1.0.0-alpha.17
* **@lunora/errors:** upgraded to 1.0.0-alpha.9
* **@lunora/seed:** upgraded to 1.0.0-alpha.50
* **@lunora/studio:** upgraded to 1.0.0-alpha.79

## @lunora/config [1.0.0-alpha.100](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.99...%40lunora%2Fconfig%401.0.0-alpha.100) (2026-07-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.74
* **@lunora/seed:** upgraded to 1.0.0-alpha.49
* **@lunora/studio:** upgraded to 1.0.0-alpha.78

## @lunora/config [1.0.0-alpha.99](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.98...%40lunora%2Fconfig%401.0.0-alpha.99) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.73
* **@lunora/seed:** upgraded to 1.0.0-alpha.48
* **@lunora/studio:** upgraded to 1.0.0-alpha.77

## @lunora/config [1.0.0-alpha.98](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.97...%40lunora%2Fconfig%401.0.0-alpha.98) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.72
* **@lunora/seed:** upgraded to 1.0.0-alpha.47
* **@lunora/studio:** upgraded to 1.0.0-alpha.76

## @lunora/config [1.0.0-alpha.97](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.96...%40lunora%2Fconfig%401.0.0-alpha.97) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.71
* **@lunora/seed:** upgraded to 1.0.0-alpha.46
* **@lunora/studio:** upgraded to 1.0.0-alpha.75

## @lunora/config [1.0.0-alpha.96](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.95...%40lunora%2Fconfig%401.0.0-alpha.96) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.70
* **@lunora/seed:** upgraded to 1.0.0-alpha.45
* **@lunora/studio:** upgraded to 1.0.0-alpha.74

## @lunora/config [1.0.0-alpha.95](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.94...%40lunora%2Fconfig%401.0.0-alpha.95) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.69
* **@lunora/seed:** upgraded to 1.0.0-alpha.44
* **@lunora/studio:** upgraded to 1.0.0-alpha.73

## @lunora/config [1.0.0-alpha.94](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.93...%40lunora%2Fconfig%401.0.0-alpha.94) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.68
* **@lunora/seed:** upgraded to 1.0.0-alpha.43
* **@lunora/studio:** upgraded to 1.0.0-alpha.72

## @lunora/config [1.0.0-alpha.93](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.92...%40lunora%2Fconfig%401.0.0-alpha.93) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.67
* **@lunora/seed:** upgraded to 1.0.0-alpha.42
* **@lunora/studio:** upgraded to 1.0.0-alpha.71

## @lunora/config [1.0.0-alpha.92](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.91...%40lunora%2Fconfig%401.0.0-alpha.92) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.66
* **@lunora/seed:** upgraded to 1.0.0-alpha.41
* **@lunora/studio:** upgraded to 1.0.0-alpha.70

## @lunora/config [1.0.0-alpha.91](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.90...%40lunora%2Fconfig%401.0.0-alpha.91) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.65
* **@lunora/seed:** upgraded to 1.0.0-alpha.40
* **@lunora/studio:** upgraded to 1.0.0-alpha.69

## @lunora/config [1.0.0-alpha.90](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.89...%40lunora%2Fconfig%401.0.0-alpha.90) (2026-07-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.64
* **@lunora/seed:** upgraded to 1.0.0-alpha.39
* **@lunora/studio:** upgraded to 1.0.0-alpha.68

## @lunora/config [1.0.0-alpha.89](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.88...%40lunora%2Fconfig%401.0.0-alpha.89) (2026-07-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.63
* **@lunora/seed:** upgraded to 1.0.0-alpha.38
* **@lunora/studio:** upgraded to 1.0.0-alpha.67

## @lunora/config [1.0.0-alpha.88](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.87...%40lunora%2Fconfig%401.0.0-alpha.88) (2026-07-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.62
* **@lunora/seed:** upgraded to 1.0.0-alpha.37
* **@lunora/studio:** upgraded to 1.0.0-alpha.66

## @lunora/config [1.0.0-alpha.87](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.86...%40lunora%2Fconfig%401.0.0-alpha.87) (2026-07-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.61
* **@lunora/seed:** upgraded to 1.0.0-alpha.36
* **@lunora/studio:** upgraded to 1.0.0-alpha.65

## @lunora/config [1.0.0-alpha.86](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.85...%40lunora%2Fconfig%401.0.0-alpha.86) (2026-07-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.60
* **@lunora/seed:** upgraded to 1.0.0-alpha.35
* **@lunora/studio:** upgraded to 1.0.0-alpha.64

## @lunora/config [1.0.0-alpha.85](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.84...%40lunora%2Fconfig%401.0.0-alpha.85) (2026-07-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.59
* **@lunora/seed:** upgraded to 1.0.0-alpha.34
* **@lunora/studio:** upgraded to 1.0.0-alpha.63

## @lunora/config [1.0.0-alpha.84](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.83...%40lunora%2Fconfig%401.0.0-alpha.84) (2026-07-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.58
* **@lunora/seed:** upgraded to 1.0.0-alpha.33
* **@lunora/studio:** upgraded to 1.0.0-alpha.62

## @lunora/config [1.0.0-alpha.83](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.82...%40lunora%2Fconfig%401.0.0-alpha.83) (2026-07-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.57
* **@lunora/seed:** upgraded to 1.0.0-alpha.32
* **@lunora/studio:** upgraded to 1.0.0-alpha.61

## @lunora/config [1.0.0-alpha.82](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.81...%40lunora%2Fconfig%401.0.0-alpha.82) (2026-07-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.56
* **@lunora/seed:** upgraded to 1.0.0-alpha.31
* **@lunora/studio:** upgraded to 1.0.0-alpha.60

## @lunora/config [1.0.0-alpha.81](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.80...%40lunora%2Fconfig%401.0.0-alpha.81) (2026-07-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.55

## @lunora/config [1.0.0-alpha.80](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.79...%40lunora%2Fconfig%401.0.0-alpha.80) (2026-07-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.54
* **@lunora/container:** upgraded to 1.0.0-alpha.16
* **@lunora/errors:** upgraded to 1.0.0-alpha.8
* **@lunora/seed:** upgraded to 1.0.0-alpha.30
* **@lunora/studio:** upgraded to 1.0.0-alpha.59

## @lunora/config [1.0.0-alpha.79](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.78...%40lunora%2Fconfig%401.0.0-alpha.79) (2026-07-24)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.53
* **@lunora/container:** upgraded to 1.0.0-alpha.15

## @lunora/config [1.0.0-alpha.78](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.77...%40lunora%2Fconfig%401.0.0-alpha.78) (2026-07-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.52
* **@lunora/seed:** upgraded to 1.0.0-alpha.29
* **@lunora/studio:** upgraded to 1.0.0-alpha.58

## @lunora/config [1.0.0-alpha.77](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.76...%40lunora%2Fconfig%401.0.0-alpha.77) (2026-07-22)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.51

## @lunora/config [1.0.0-alpha.76](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.75...%40lunora%2Fconfig%401.0.0-alpha.76) (2026-07-22)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.50

## @lunora/config [1.0.0-alpha.75](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.74...%40lunora%2Fconfig%401.0.0-alpha.75) (2026-07-21)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.49

## @lunora/config [1.0.0-alpha.74](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.73...%40lunora%2Fconfig%401.0.0-alpha.74) (2026-07-21)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.57

## @lunora/config [1.0.0-alpha.73](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.72...%40lunora%2Fconfig%401.0.0-alpha.73) (2026-07-21)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.56

## @lunora/config [1.0.0-alpha.72](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.71...%40lunora%2Fconfig%401.0.0-alpha.72) (2026-07-21)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.48
* **@lunora/seed:** upgraded to 1.0.0-alpha.28
* **@lunora/studio:** upgraded to 1.0.0-alpha.55

## @lunora/config [1.0.0-alpha.71](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.70...%40lunora%2Fconfig%401.0.0-alpha.71) (2026-07-20)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.47
* **@lunora/container:** upgraded to 1.0.0-alpha.13
* **@lunora/errors:** upgraded to 1.0.0-alpha.6
* **@lunora/seed:** upgraded to 1.0.0-alpha.27
* **@lunora/studio:** upgraded to 1.0.0-alpha.54

## @lunora/config [1.0.0-alpha.70](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.69...%40lunora%2Fconfig%401.0.0-alpha.70) (2026-07-19)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.46
* **@lunora/seed:** upgraded to 1.0.0-alpha.26
* **@lunora/studio:** upgraded to 1.0.0-alpha.53

## @lunora/config [1.0.0-alpha.69](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.68...%40lunora%2Fconfig%401.0.0-alpha.69) (2026-07-18)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.45
* **@lunora/seed:** upgraded to 1.0.0-alpha.25
* **@lunora/studio:** upgraded to 1.0.0-alpha.52

## @lunora/config [1.0.0-alpha.68](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.67...%40lunora%2Fconfig%401.0.0-alpha.68) (2026-07-17)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.44
* **@lunora/container:** upgraded to 1.0.0-alpha.12
* **@lunora/errors:** upgraded to 1.0.0-alpha.5
* **@lunora/seed:** upgraded to 1.0.0-alpha.24
* **@lunora/studio:** upgraded to 1.0.0-alpha.51

## @lunora/config [1.0.0-alpha.67](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.66...%40lunora%2Fconfig%401.0.0-alpha.67) (2026-07-13)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.50

## @lunora/config [1.0.0-alpha.66](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.65...%40lunora%2Fconfig%401.0.0-alpha.66) (2026-07-13)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.43
* **@lunora/seed:** upgraded to 1.0.0-alpha.23
* **@lunora/studio:** upgraded to 1.0.0-alpha.49

## @lunora/config [1.0.0-alpha.65](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.64...%40lunora%2Fconfig%401.0.0-alpha.65) (2026-07-12)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.42
* **@lunora/container:** upgraded to 1.0.0-alpha.11

## @lunora/config [1.0.0-alpha.64](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.63...%40lunora%2Fconfig%401.0.0-alpha.64) (2026-07-12)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.48

## @lunora/config [1.0.0-alpha.63](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.62...%40lunora%2Fconfig%401.0.0-alpha.63) (2026-07-11)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.41
* **@lunora/container:** upgraded to 1.0.0-alpha.10

## @lunora/config [1.0.0-alpha.62](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.61...%40lunora%2Fconfig%401.0.0-alpha.62) (2026-07-11)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.40
* **@lunora/container:** upgraded to 1.0.0-alpha.9
* **@lunora/errors:** upgraded to 1.0.0-alpha.4
* **@lunora/seed:** upgraded to 1.0.0-alpha.22
* **@lunora/studio:** upgraded to 1.0.0-alpha.47

## @lunora/config [1.0.0-alpha.61](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.60...%40lunora%2Fconfig%401.0.0-alpha.61) (2026-07-10)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.39
* **@lunora/seed:** upgraded to 1.0.0-alpha.21
* **@lunora/studio:** upgraded to 1.0.0-alpha.46

## @lunora/config [1.0.0-alpha.60](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.59...%40lunora%2Fconfig%401.0.0-alpha.60) (2026-07-08)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.38
* **@lunora/container:** upgraded to 1.0.0-alpha.8
* **@lunora/errors:** upgraded to 1.0.0-alpha.3
* **@lunora/seed:** upgraded to 1.0.0-alpha.20
* **@lunora/studio:** upgraded to 1.0.0-alpha.45

## @lunora/config [1.0.0-alpha.59](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.58...%40lunora%2Fconfig%401.0.0-alpha.59) (2026-07-08)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.37
* **@lunora/seed:** upgraded to 1.0.0-alpha.19
* **@lunora/studio:** upgraded to 1.0.0-alpha.44

## @lunora/config [1.0.0-alpha.58](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.57...%40lunora%2Fconfig%401.0.0-alpha.58) (2026-07-07)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.36
* **@lunora/seed:** upgraded to 1.0.0-alpha.18
* **@lunora/studio:** upgraded to 1.0.0-alpha.43

## @lunora/config [1.0.0-alpha.57](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.56...%40lunora%2Fconfig%401.0.0-alpha.57) (2026-07-06)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.35
* **@lunora/studio:** upgraded to 1.0.0-alpha.42

## @lunora/config [1.0.0-alpha.56](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.55...%40lunora%2Fconfig%401.0.0-alpha.56) (2026-07-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.34
* **@lunora/container:** upgraded to 1.0.0-alpha.7
* **@lunora/errors:** upgraded to 1.0.0-alpha.2
* **@lunora/seed:** upgraded to 1.0.0-alpha.17
* **@lunora/studio:** upgraded to 1.0.0-alpha.41

## @lunora/config [1.0.0-alpha.55](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.54...%40lunora%2Fconfig%401.0.0-alpha.55) (2026-07-04)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.40

## @lunora/config [1.0.0-alpha.54](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.53...%40lunora%2Fconfig%401.0.0-alpha.54) (2026-07-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.33
* **@lunora/studio:** upgraded to 1.0.0-alpha.39

## @lunora/config [1.0.0-alpha.53](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.52...%40lunora%2Fconfig%401.0.0-alpha.53) (2026-07-04)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.38

## @lunora/config [1.0.0-alpha.52](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.51...%40lunora%2Fconfig%401.0.0-alpha.52) (2026-07-04)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.37

## @lunora/config [1.0.0-alpha.51](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.50...%40lunora%2Fconfig%401.0.0-alpha.51) (2026-07-04)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.36

## @lunora/config [1.0.0-alpha.50](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.49...%40lunora%2Fconfig%401.0.0-alpha.50) (2026-07-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.32
* **@lunora/seed:** upgraded to 1.0.0-alpha.16
* **@lunora/studio:** upgraded to 1.0.0-alpha.35

## @lunora/config [1.0.0-alpha.49](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.48...%40lunora%2Fconfig%401.0.0-alpha.49) (2026-07-03)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.34

## @lunora/config [1.0.0-alpha.48](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.47...%40lunora%2Fconfig%401.0.0-alpha.48) (2026-07-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.30
* **@lunora/seed:** upgraded to 1.0.0-alpha.15
* **@lunora/studio:** upgraded to 1.0.0-alpha.33

## @lunora/config [1.0.0-alpha.47](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.46...%40lunora%2Fconfig%401.0.0-alpha.47) (2026-07-03)

## @lunora/config [1.0.0-alpha.46](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.45...%40lunora%2Fconfig%401.0.0-alpha.46) (2026-07-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.29
* **@lunora/container:** upgraded to 1.0.0-alpha.6
* **@lunora/errors:** upgraded to 1.0.0-alpha.1
* **@lunora/seed:** upgraded to 1.0.0-alpha.14
* **@lunora/studio:** upgraded to 1.0.0-alpha.32

## @lunora/config [1.0.0-alpha.45](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.44...%40lunora%2Fconfig%401.0.0-alpha.45) (2026-07-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.28
* **@lunora/studio:** upgraded to 1.0.0-alpha.31

## @lunora/config [1.0.0-alpha.44](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.43...%40lunora%2Fconfig%401.0.0-alpha.44) (2026-07-03)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.30

## @lunora/config [1.0.0-alpha.43](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.42...%40lunora%2Fconfig%401.0.0-alpha.43) (2026-07-03)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.29

## @lunora/config [1.0.0-alpha.42](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.41...%40lunora%2Fconfig%401.0.0-alpha.42) (2026-07-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.27
* **@lunora/seed:** upgraded to 1.0.0-alpha.13
* **@lunora/studio:** upgraded to 1.0.0-alpha.28

## @lunora/config [1.0.0-alpha.41](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.40...%40lunora%2Fconfig%401.0.0-alpha.41) (2026-07-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.26
* **@lunora/studio:** upgraded to 1.0.0-alpha.27

## @lunora/config [1.0.0-alpha.40](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.39...%40lunora%2Fconfig%401.0.0-alpha.40) (2026-07-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.25
* **@lunora/seed:** upgraded to 1.0.0-alpha.12
* **@lunora/studio:** upgraded to 1.0.0-alpha.26

## @lunora/config [1.0.0-alpha.39](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.38...%40lunora%2Fconfig%401.0.0-alpha.39) (2026-07-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.24
* **@lunora/studio:** upgraded to 1.0.0-alpha.25

## @lunora/config [1.0.0-alpha.38](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.37...%40lunora%2Fconfig%401.0.0-alpha.38) (2026-07-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.23
* **@lunora/seed:** upgraded to 1.0.0-alpha.11
* **@lunora/studio:** upgraded to 1.0.0-alpha.24

## @lunora/config [1.0.0-alpha.37](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.36...%40lunora%2Fconfig%401.0.0-alpha.37) (2026-07-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.22
* **@lunora/seed:** upgraded to 1.0.0-alpha.10
* **@lunora/studio:** upgraded to 1.0.0-alpha.23

## @lunora/config [1.0.0-alpha.36](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.35...%40lunora%2Fconfig%401.0.0-alpha.36) (2026-07-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.21
* **@lunora/seed:** upgraded to 1.0.0-alpha.9
* **@lunora/studio:** upgraded to 1.0.0-alpha.22

## @lunora/config [1.0.0-alpha.35](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.34...%40lunora%2Fconfig%401.0.0-alpha.35) (2026-07-01)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.21

## @lunora/config [1.0.0-alpha.34](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.33...%40lunora%2Fconfig%401.0.0-alpha.34) (2026-07-01)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.20
* **@lunora/seed:** upgraded to 1.0.0-alpha.8
* **@lunora/studio:** upgraded to 1.0.0-alpha.20

## @lunora/config [1.0.0-alpha.33](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.32...%40lunora%2Fconfig%401.0.0-alpha.33) (2026-06-30)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.19

## @lunora/config [1.0.0-alpha.32](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.31...%40lunora%2Fconfig%401.0.0-alpha.32) (2026-06-30)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.18

## @lunora/config [1.0.0-alpha.31](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.30...%40lunora%2Fconfig%401.0.0-alpha.31) (2026-06-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.19
* **@lunora/studio:** upgraded to 1.0.0-alpha.17

## @lunora/config [1.0.0-alpha.30](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.29...%40lunora%2Fconfig%401.0.0-alpha.30) (2026-06-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.18

## @lunora/config [1.0.0-alpha.29](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.28...%40lunora%2Fconfig%401.0.0-alpha.29) (2026-06-30)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.16

## @lunora/config [1.0.0-alpha.28](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.27...%40lunora%2Fconfig%401.0.0-alpha.28) (2026-06-30)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.15

## @lunora/config [1.0.0-alpha.27](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.26...%40lunora%2Fconfig%401.0.0-alpha.27) (2026-06-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.17
* **@lunora/seed:** upgraded to 1.0.0-alpha.7
* **@lunora/studio:** upgraded to 1.0.0-alpha.14

## @lunora/config [1.0.0-alpha.26](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.25...%40lunora%2Fconfig%401.0.0-alpha.26) (2026-06-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.16
* **@lunora/container:** upgraded to 1.0.0-alpha.5

## @lunora/config [1.0.0-alpha.25](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.24...%40lunora%2Fconfig%401.0.0-alpha.25) (2026-06-29)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.13

## @lunora/config [1.0.0-alpha.24](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.23...%40lunora%2Fconfig%401.0.0-alpha.24) (2026-06-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.15
* **@lunora/studio:** upgraded to 1.0.0-alpha.12

## @lunora/config [1.0.0-alpha.23](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.22...%40lunora%2Fconfig%401.0.0-alpha.23) (2026-06-29)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.11

## @lunora/config [1.0.0-alpha.22](https://github.com/anolilab/lunora/compare/%40lunora%2Fconfig%401.0.0-alpha.21...%40lunora%2Fconfig%401.0.0-alpha.22) (2026-06-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.14
* **@lunora/seed:** upgraded to 1.0.0-alpha.6
* **@lunora/studio:** upgraded to 1.0.0-alpha.10

## @lunora/config [1.0.0-alpha.21](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.20...@lunora/config@1.0.0-alpha.21) (2026-06-28)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.9

## @lunora/config [1.0.0-alpha.20](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.19...@lunora/config@1.0.0-alpha.20) (2026-06-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.13

## @lunora/config [1.0.0-alpha.19](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.18...@lunora/config@1.0.0-alpha.19) (2026-06-28)

### Features

* **config:** stream dev container logs to terminal ([#38](https://github.com/anolilab/lunora/issues/38)) ([c34dbc6](https://github.com/anolilab/lunora/commit/c34dbc6f40f9e31ce291dbd31c6c4d9e596b4127))

## @lunora/config [1.0.0-alpha.18](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.17...@lunora/config@1.0.0-alpha.18) (2026-06-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.12
* **@lunora/container:** upgraded to 1.0.0-alpha.4

## @lunora/config [1.0.0-alpha.17](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.16...@lunora/config@1.0.0-alpha.17) (2026-06-27)

### Features

* **queue:** add queues, pipelines, secrets bindings + studio queues page ([#30](https://github.com/anolilab/lunora/issues/30)) ([131460c](https://github.com/anolilab/lunora/commit/131460c5826f2ef600fa0ef81248ede91835dd0c)), closes [#29](https://github.com/anolilab/lunora/issues/29) [#31](https://github.com/anolilab/lunora/issues/31) [visulima#714](https://github.com/visulima/visulima/issues/714)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.11
* **@lunora/container:** upgraded to 1.0.0-alpha.3
* **@lunora/seed:** upgraded to 1.0.0-alpha.5
* **@lunora/studio:** upgraded to 1.0.0-alpha.8

## @lunora/config [1.0.0-alpha.16](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.15...@lunora/config@1.0.0-alpha.16) (2026-06-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.10
* **@lunora/container:** upgraded to 1.0.0-alpha.2
* **@lunora/seed:** upgraded to 1.0.0-alpha.4
* **@lunora/studio:** upgraded to 1.0.0-alpha.7

## @lunora/config [1.0.0-alpha.15](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.14...@lunora/config@1.0.0-alpha.15) (2026-06-27)

### Miscellaneous Chores

* update our og pacakge image ([63e6811](https://github.com/anolilab/lunora/commit/63e6811e2dfb94bc2cc38c05292b527e884660b5))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.9
* **@lunora/seed:** upgraded to 1.0.0-alpha.3
* **@lunora/studio:** upgraded to 1.0.0-alpha.6

## @lunora/config [1.0.0-alpha.14](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.13...@lunora/config@1.0.0-alpha.14) (2026-06-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.8

## @lunora/config [1.0.0-alpha.13](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.12...@lunora/config@1.0.0-alpha.13) (2026-06-25)

### Features

* **config:** export secret-generation primitives ([3b16361](https://github.com/anolilab/lunora/commit/3b1636139bf704c2b38440f509b5909b1e2e9ad7))

## @lunora/config [1.0.0-alpha.12](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.11...@lunora/config@1.0.0-alpha.12) (2026-06-25)

### Features

* **config:** generate empty dev secrets + admin token on dev ([c4f729f](https://github.com/anolilab/lunora/commit/c4f729f51bc0a68a356e2750ce49cc7a1edbf9a2))

### Tests

* **config:** guard dev .dev.vars admin token end-to-end ([badc524](https://github.com/anolilab/lunora/commit/badc5247fe9070e6be3e7aff0617b303e82bbd8d))

## @lunora/config [1.0.0-alpha.11](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.10...@lunora/config@1.0.0-alpha.11) (2026-06-25)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.5

## @lunora/config [1.0.0-alpha.10](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.9...@lunora/config@1.0.0-alpha.10) (2026-06-25)

### Bug Fixes

* **config:** scaffold LUNORA_ADMIN_TOKEN as a core secret ([6cd2567](https://github.com/anolilab/lunora/commit/6cd25676e4799e7383c52f5e7bbccce7b3b92068))

## @lunora/config [1.0.0-alpha.9](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.8...@lunora/config@1.0.0-alpha.9) (2026-06-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.7

## @lunora/config [1.0.0-alpha.8](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.7...@lunora/config@1.0.0-alpha.8) (2026-06-25)

### Bug Fixes

* **config:** see package schema extensions in schema-info ([9912f53](https://github.com/anolilab/lunora/commit/9912f53de444487cdc1cfd796b47e9c26fa0312e))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.6

## @lunora/config [1.0.0-alpha.7](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.6...@lunora/config@1.0.0-alpha.7) (2026-06-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.5

## @lunora/config [1.0.0-alpha.6](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.5...@lunora/config@1.0.0-alpha.6) (2026-06-25)

### Features

* **config:** export BADGE_COLUMN_WIDTH ([c8a6a1e](https://github.com/anolilab/lunora/commit/c8a6a1ed760b62f800e3e174883a620fba3d81bc))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.4
* **@lunora/seed:** upgraded to 1.0.0-alpha.2
* **@lunora/studio:** upgraded to 1.0.0-alpha.4

## @lunora/config [1.0.0-alpha.5](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.4...@lunora/config@1.0.0-alpha.5) (2026-06-25)

### Features

* **config:** add shared tui theme and LunoraReporter ([79a1895](https://github.com/anolilab/lunora/commit/79a1895ac8eac8c1be35776da268c1764d2956ef))

## @lunora/config [1.0.0-alpha.4](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.3...@lunora/config@1.0.0-alpha.4) (2026-06-24)

### Miscellaneous Chores

* **deps:** wire fallow into every package ([896a81d](https://github.com/anolilab/lunora/commit/896a81d39a064293234bba3b734cde1036e81a67))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.3
* **@lunora/studio:** upgraded to 1.0.0-alpha.3

## @lunora/config [1.0.0-alpha.3](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.2...@lunora/config@1.0.0-alpha.3) (2026-06-22)


### Dependencies

* **@lunora/studio:** upgraded to 1.0.0-alpha.2

## @lunora/config [1.0.0-alpha.2](https://github.com/anolilab/lunora/compare/@lunora/config@1.0.0-alpha.1...@lunora/config@1.0.0-alpha.2) (2026-06-22)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.2

## @lunora/config 1.0.0-alpha.1 (2026-06-21)

### Features

* publish all packages publicly for the initial alpha release ([91781b4](https://github.com/anolilab/lunora/commit/91781b485bf7a9891805c6851fe393de5f87ef40))

### Bug Fixes

* **ci:** green the core pipeline — build, typecheck, lint, docs, netlify, codspeed ([571957a](https://github.com/anolilab/lunora/commit/571957a65b3682160c32f804a16f7b64fd845085))

### Miscellaneous Chores

* lunora start ([786b573](https://github.com/anolilab/lunora/commit/786b5735d986bca4df64ccf642273a085bf7d574))
* normalize package.json key order ([d7a25f0](https://github.com/anolilab/lunora/commit/d7a25f00e0f665dd113ad17e98081b9bd69a1989))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.1
* **@lunora/container:** upgraded to 1.0.0-alpha.1
* **@lunora/seed:** upgraded to 1.0.0-alpha.1
* **@lunora/studio:** upgraded to 1.0.0-alpha.1
