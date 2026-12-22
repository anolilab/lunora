## @lunora/client [1.0.0-alpha.344](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.343...@lunora/client@1.0.0-alpha.344) (2026-12-22)

- build(deps)!: update dependencies and fix all audit findings (#2113)
- fix(client): show live data again after an error clears (#2100)

## @lunora/client [1.0.0-alpha.343](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.342...@lunora/client@1.0.0-alpha.343) (2026-12-22)

- perf(client): stop a full snapshot paying twice for row sharing (#2085)

## @lunora/client [1.0.0-alpha.342](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.341...@lunora/client@1.0.0-alpha.342) (2026-12-22)

- release every package

## @lunora/client [1.0.0-alpha.341](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.340...@lunora/client@1.0.0-alpha.341) (2026-12-22)

- feat(server): let a service call prove which app is calling (#2063)

## @lunora/client [1.0.0-alpha.340](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.339...@lunora/client@1.0.0-alpha.340) (2026-12-22)

- perf(client): share snapshot structure in place and rebase the size budget (#2064)

## @lunora/client [1.0.0-alpha.339](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.338...@lunora/client@1.0.0-alpha.339) (2026-12-21)

- perf: keep snapshot row identity and fold streamed agent text in linear time (#2057)

## @lunora/client [1.0.0-alpha.338](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.337...@lunora/client@1.0.0-alpha.338) (2026-12-21)

- fix(client): replay durable writes in issue order (#2052)

## @lunora/client [1.0.0-alpha.337](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.336...@lunora/client@1.0.0-alpha.337) (2026-12-21)

- fix(client): read a server error frame once and harden the offline queue (#2047)

## @lunora/client [1.0.0-alpha.336](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.335...@lunora/client@1.0.0-alpha.336) (2026-12-21)

- fix(do)!: give a refused socket frame its own TOO_MANY_FRAMES code (#2044)

## @lunora/client [1.0.0-alpha.335](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.334...@lunora/client@1.0.0-alpha.335) (2026-12-21)

- fix(react): read keepWarmMs at attach, add source to useSubscription, one args resolution per mirror (#2026)

## @lunora/client [1.0.0-alpha.334](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.333...@lunora/client@1.0.0-alpha.334) (2026-12-21)

- fix(client): give a handle added to a followed live topic its window (#2033)

## @lunora/client [1.0.0-alpha.333](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.332...@lunora/client@1.0.0-alpha.333) (2026-12-21)

- fix(client): retry frames the server rate-limits, and hand early hydrate drops to a listener (#2027)

## @lunora/client [1.0.0-alpha.332](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.331...@lunora/client@1.0.0-alpha.332) (2026-12-20)

- fix(client)!: stop warm queries and in-flight writes surviving a claims change or leadership regain (#2006)

## @lunora/client [1.0.0-alpha.331](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.330...@lunora/client@1.0.0-alpha.331) (2026-12-20)

- fix(live): stop a client choosing its replay window and fix the retained-topic replay path (#2007)

## @lunora/client [1.0.0-alpha.330](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.329...@lunora/client@1.0.0-alpha.330) (2026-12-20)

- fix(replica)!: stop a retired partition's rows surviving an erase, a failed open or a changed query (#2004)

## @lunora/client [1.0.0-alpha.329](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.328...@lunora/client@1.0.0-alpha.329) (2026-12-20)

- feat(client)!: read a persisted local replica through localQuery (#1984)

## @lunora/client [1.0.0-alpha.328](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.327...@lunora/client@1.0.0-alpha.328) (2026-12-20)

- feat(client): report read-cache rows dropped under encryption (#2002)

## @lunora/client [1.0.0-alpha.327](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.326...@lunora/client@1.0.0-alpha.327) (2026-12-20)

- feat(client): encrypt the persisted offline outbox and read cache at rest (#1991)

## @lunora/client [1.0.0-alpha.326](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.325...@lunora/client@1.0.0-alpha.326) (2026-12-20)

- feat(live): keep recent messages on opt-in topics (#1988)

## @lunora/client [1.0.0-alpha.325](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.324...@lunora/client@1.0.0-alpha.325) (2026-12-20)

- feat(client): keep a live query warm after its last consumer leaves (#1995)

## @lunora/client [1.0.0-alpha.324](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.323...@lunora/client@1.0.0-alpha.324) (2026-12-20)

- feat(client): let a live query report loading, cached or complete (#1990)
- fix(client): tell the app when offline writes are dropped for a stale version (#1987)

## @lunora/client [1.0.0-alpha.323](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.322...@lunora/client@1.0.0-alpha.323) (2026-12-20)

- fix(client)!: fail a half-dead route stream with a retryable STREAM_IDLE (#1981)

## @lunora/client [1.0.0-alpha.322](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.321...@lunora/client@1.0.0-alpha.322) (2026-12-19)

- feat(live)!: add ctx.live.revoke to end a user's open subscriptions (#1968)

## @lunora/client [1.0.0-alpha.321](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.320...@lunora/client@1.0.0-alpha.321) (2026-12-19)

- fix(client): retry waiting sockets and live streams on online and tab-visible (#1966)

## @lunora/client [1.0.0-alpha.320](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.319...@lunora/client@1.0.0-alpha.320) (2026-12-18)

- feat(cloudflare-access): sign Access visitors in across the browser and server (#1940)

## @lunora/client [1.0.0-alpha.319](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.318...@lunora/client@1.0.0-alpha.319) (2026-12-18)

- feat(client): let a hidden tab give its sockets back with releaseHiddenAfterMs (#1943)

## @lunora/client [1.0.0-alpha.318](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.317...@lunora/client@1.0.0-alpha.318) (2026-12-18)

- fix(errors): warn on a custom code with no status (#1947)

## @lunora/client [1.0.0-alpha.317](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.316...@lunora/client@1.0.0-alpha.317) (2026-12-17)

- fix(do): run a client's mutations on a shard in the order it sent them (#1923)

## @lunora/client [1.0.0-alpha.316](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.315...@lunora/client@1.0.0-alpha.316) (2026-12-17)

- feat(cli): follow deployed shard data live under lunora dev --remote-data (#1927)

## @lunora/client [1.0.0-alpha.315](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.314...@lunora/client@1.0.0-alpha.315) (2026-12-16)

- feat(studio)!: switch between named deployments and host the Studio safely (#1921)

## @lunora/client [1.0.0-alpha.314](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.313...@lunora/client@1.0.0-alpha.314) (2026-12-16)

- feat(server): add typed application events (#1898)

## @lunora/client [1.0.0-alpha.313](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.312...@lunora/client@1.0.0-alpha.313) (2026-12-14)

- fix!: close the remaining whisper refusal and join gaps (#1880)

## @lunora/client [1.0.0-alpha.312](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.311...@lunora/client@1.0.0-alpha.312) (2026-12-11)

- fix!: count only files as skills, report whisper refusals (#1874)

## @lunora/client [1.0.0-alpha.311](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.310...@lunora/client@1.0.0-alpha.311) (2026-12-10)

- feat!: add migrate and report-bug skills, default error docsUrl (#1869)

## @lunora/client [1.0.0-alpha.310](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.309...@lunora/client@1.0.0-alpha.310) (2026-12-05)

- fix: make silent failures loud across packages (#1846)

## @lunora/client [1.0.0-alpha.309](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.308...@lunora/client@1.0.0-alpha.309) (2026-12-05)

- fix(errors)!: use TOO_MANY_REQUESTS as the only 429 code (#1847)

## @lunora/client [1.0.0-alpha.308](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.307...@lunora/client@1.0.0-alpha.308) (2026-12-02)

- feat(auth): idempotent ensureUser on the admin plane and lunora auth seed (#1786)

## @lunora/client [1.0.0-alpha.307](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.306...@lunora/client@1.0.0-alpha.307) (2026-12-01)

- deps(test)!: update vitest to 5 and CodSpeed to 6 (#1804)

## @lunora/client [1.0.0-alpha.306](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.305...@lunora/client@1.0.0-alpha.306) (2026-11-27)

- fix(scheduler)!: scope a fixed dedupKey by user and function (#1722)

## @lunora/client [1.0.0-alpha.305](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.304...@lunora/client@1.0.0-alpha.305) (2026-11-27)

- fix(client)!: report per-shard connection status (#1721)

## @lunora/client [1.0.0-alpha.304](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.303...@lunora/client@1.0.0-alpha.304) (2026-11-24)

- fix(client): keep writes composed before the session resolves (#1689)

## @lunora/client [1.0.0-alpha.303](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.302...@lunora/client@1.0.0-alpha.303) (2026-11-23)

- fix: keep migrate generate from overwriting, make presence follow room changes (#1643)

## @lunora/client [1.0.0-alpha.302](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.301...@lunora/client@1.0.0-alpha.302) (2026-11-23)

- fix(scheduler): run a job scheduled under an id that already fired (#1652)

## @lunora/client [1.0.0-alpha.301](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.300...@lunora/client@1.0.0-alpha.301) (2026-11-23)

- fix(db): stop the offline outbox losing or repeating writes (#1654)

## @lunora/client [1.0.0-alpha.300](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.299...@lunora/client@1.0.0-alpha.300) (2026-11-16)

- fix(client): drop pending optimistic layers on a user switch (#1608)

## @lunora/client [1.0.0-alpha.299](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.298...@lunora/client@1.0.0-alpha.299) (2026-11-16)

- fix(do): keep broadcast deltas off subscriptions served by re-execution (#1597)

## @lunora/client [1.0.0-alpha.298](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.297...@lunora/client@1.0.0-alpha.298) (2026-11-16)

- fix(do): let a backed-off live query retry on a server hint (#1550)

## @lunora/client [1.0.0-alpha.297](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.296...@lunora/client@1.0.0-alpha.297) (2026-11-14)

- fix(client): replay a subscription refusal to late subscribers (#1530)

## @lunora/client [1.0.0-alpha.296](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.295...@lunora/client@1.0.0-alpha.296) (2026-11-14)

- fix(client): restamp offline writes that are mid-replay (#1534)

## @lunora/client [1.0.0-alpha.295](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.294...@lunora/client@1.0.0-alpha.295) (2026-11-13)

- feat(codegen): emit a watch stream form for every query (#1598)

## @lunora/client [1.0.0-alpha.294](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.293...@lunora/client@1.0.0-alpha.294) (2026-11-13)

- fix(client): record baseIncomplete in the api snapshot (#1600)

## @lunora/client [1.0.0-alpha.293](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.292...@lunora/client@1.0.0-alpha.293) (2026-11-13)

- fix(sdk): hold delta runs until their last frame in every port (#1596)

## @lunora/client [1.0.0-alpha.292](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.291...@lunora/client@1.0.0-alpha.292) (2026-11-13)

- fix(do): name a delta's table only for a single-table query (#1595)

## @lunora/client [1.0.0-alpha.291](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.290...@lunora/client@1.0.0-alpha.291) (2026-11-11)

- feat(client): move admin auth hook logic into @lunora/client (#1552)

## @lunora/client [1.0.0-alpha.290](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.289...@lunora/client@1.0.0-alpha.290) (2026-11-11)

- feat(auth): add API keys via the apiKey() plugin (#1526)

## @lunora/client [1.0.0-alpha.289](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.288...@lunora/client@1.0.0-alpha.289) (2026-11-09)

- feat(cli): apply generated SQL migrations per stage (#1516)

## @lunora/client [1.0.0-alpha.288](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.287...@lunora/client@1.0.0-alpha.288) (2026-11-05)

- fix(client): restart a paginated feed when the server refuses its cursor (#1496)

## @lunora/client [1.0.0-alpha.287](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.286...@lunora/client@1.0.0-alpha.287) (2026-11-05)

- feat(shard-engine): accept endCursor on findMany for reactive pages (#1485)

## @lunora/client [1.0.0-alpha.286](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.285...@lunora/client@1.0.0-alpha.286) (2026-11-03)

- fix: resolve open review defects across agent, client, codegen and SDKs (#1460)

## @lunora/client 1.0.0-alpha.286 (2026-11-03)

- fix: resolve open review defects across agent, client, codegen and SDKs (#1460)

## @lunora/client [1.0.0-alpha.285](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.284...@lunora/client@1.0.0-alpha.285) (2026-11-03)

### Build System

* **typecheck:** check lint:types with tsrs instead of tsc ([#1450](https://github.com/anolilab/lunora/issues/1450)) ([34dab36](https://github.com/anolilab/lunora/commit/34dab36db2d19fdfa95dcedf470994fa660002b4))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.280
* **@lunora/runtime:** upgraded to 1.0.0-alpha.275
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.186

## @lunora/client [1.0.0-alpha.284](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.283...@lunora/client@1.0.0-alpha.284) (2026-11-03)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.279
* **@lunora/runtime:** upgraded to 1.0.0-alpha.274
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.185

## @lunora/client [1.0.0-alpha.283](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.282...@lunora/client@1.0.0-alpha.283) (2026-11-02)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.273

## @lunora/client [1.0.0-alpha.282](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.281...@lunora/client@1.0.0-alpha.282) (2026-11-02)

### Features

* **runtime:** named, revocable admin tokens ([#1402](https://github.com/anolilab/lunora/issues/1402)) ([6efd702](https://github.com/anolilab/lunora/commit/6efd70285fcfe0dd5525b298494bca771c3f6a8c))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.278

## @lunora/client [1.0.0-alpha.282](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.281...@lunora/client@1.0.0-alpha.282) (2026-11-02)

### Features

* **runtime:** named, revocable admin tokens ([#1402](https://github.com/anolilab/lunora/issues/1402)) ([6efd702](https://github.com/anolilab/lunora/commit/6efd70285fcfe0dd5525b298494bca771c3f6a8c))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.85
* **@lunora/do:** upgraded to 1.0.0-alpha.277
* **@lunora/runtime:** upgraded to 1.0.0-alpha.272
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.184

## @lunora/client [1.0.0-alpha.281](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.280...@lunora/client@1.0.0-alpha.281) (2026-11-02)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.84
* **@lunora/do:** upgraded to 1.0.0-alpha.276
* **@lunora/runtime:** upgraded to 1.0.0-alpha.271
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.183

## @lunora/client [1.0.0-alpha.280](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.279...@lunora/client@1.0.0-alpha.280) (2026-11-02)

### Features

* **scheduler:** add retry.forever and an outbox admin surface ([#1378](https://github.com/anolilab/lunora/issues/1378)) ([b83a9ea](https://github.com/anolilab/lunora/commit/b83a9eacccb29b90981f4b55c30066ef4636e2a2))
* **shard-engine,do:** read-byte cap, near-limit and unawaited-work warnings, scheduler lag ([#1398](https://github.com/anolilab/lunora/issues/1398)) ([19a42b8](https://github.com/anolilab/lunora/commit/19a42b8c9adf9ecf99b85eab27ceb954a2310687))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.83
* **@lunora/do:** upgraded to 1.0.0-alpha.275
* **@lunora/runtime:** upgraded to 1.0.0-alpha.270
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.182

## @lunora/client [1.0.0-alpha.279](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.278...@lunora/client@1.0.0-alpha.279) (2026-11-02)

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


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.82
* **@lunora/do:** upgraded to 1.0.0-alpha.274
* **@lunora/runtime:** upgraded to 1.0.0-alpha.269
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.181

## @lunora/client [1.0.0-alpha.278](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.277...@lunora/client@1.0.0-alpha.278) (2026-11-01)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.268

## @lunora/client [1.0.0-alpha.277](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.276...@lunora/client@1.0.0-alpha.277) (2026-10-31)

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


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.81
* **@lunora/do:** upgraded to 1.0.0-alpha.273
* **@lunora/runtime:** upgraded to 1.0.0-alpha.267
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.180

## @lunora/client [1.0.0-alpha.276](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.275...@lunora/client@1.0.0-alpha.276) (2026-10-31)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.272
* **@lunora/runtime:** upgraded to 1.0.0-alpha.266
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.179

## @lunora/client [1.0.0-alpha.275](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.274...@lunora/client@1.0.0-alpha.275) (2026-10-31)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.265

## @lunora/client [1.0.0-alpha.274](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.273...@lunora/client@1.0.0-alpha.274) (2026-10-31)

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


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.80
* **@lunora/do:** upgraded to 1.0.0-alpha.271
* **@lunora/runtime:** upgraded to 1.0.0-alpha.264
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.178

## @lunora/client [1.0.0-alpha.273](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.272...@lunora/client@1.0.0-alpha.273) (2026-10-31)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.270
* **@lunora/runtime:** upgraded to 1.0.0-alpha.263

## @lunora/client [1.0.0-alpha.272](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.271...@lunora/client@1.0.0-alpha.272) (2026-10-30)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.262

## @lunora/client [1.0.0-alpha.271](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.270...@lunora/client@1.0.0-alpha.271) (2026-10-30)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.79
* **@lunora/do:** upgraded to 1.0.0-alpha.269
* **@lunora/runtime:** upgraded to 1.0.0-alpha.261
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.177

## @lunora/client [1.0.0-alpha.270](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.269...@lunora/client@1.0.0-alpha.270) (2026-10-30)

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


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.78
* **@lunora/wire:** upgraded to 1.0.0-alpha.6
* **@lunora/do:** upgraded to 1.0.0-alpha.268
* **@lunora/runtime:** upgraded to 1.0.0-alpha.260
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.176

## @lunora/client [1.0.0-alpha.269](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.268...@lunora/client@1.0.0-alpha.269) (2026-10-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.267
* **@lunora/runtime:** upgraded to 1.0.0-alpha.259
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.175

## @lunora/client [1.0.0-alpha.268](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.267...@lunora/client@1.0.0-alpha.268) (2026-10-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.266
* **@lunora/runtime:** upgraded to 1.0.0-alpha.258

## @lunora/client [1.0.0-alpha.267](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.266...@lunora/client@1.0.0-alpha.267) (2026-10-30)

### Performance Improvements

* **wire:** skip decodeWire on tagless json text ([#1384](https://github.com/anolilab/lunora/issues/1384)) ([ec9dd3d](https://github.com/anolilab/lunora/commit/ec9dd3de697df597b24cbea981ea25a1a2c8fcea))


### Dependencies

* **@lunora/wire:** upgraded to 1.0.0-alpha.5
* **@lunora/do:** upgraded to 1.0.0-alpha.265
* **@lunora/runtime:** upgraded to 1.0.0-alpha.257
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.174

## @lunora/client [1.0.0-alpha.265](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.264...@lunora/client@1.0.0-alpha.265) (2026-10-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.263
* **@lunora/runtime:** upgraded to 1.0.0-alpha.255
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.172

## @lunora/client [1.0.0-alpha.264](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.263...@lunora/client@1.0.0-alpha.264) (2026-10-29)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.262
* **@lunora/runtime:** upgraded to 1.0.0-alpha.254
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.171

## @lunora/client [1.0.0-alpha.263](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.262...@lunora/client@1.0.0-alpha.263) (2026-10-29)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.261
* **@lunora/runtime:** upgraded to 1.0.0-alpha.253
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.170

## @lunora/client [1.0.0-alpha.262](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.261...@lunora/client@1.0.0-alpha.262) (2026-10-29)

### Features

* **do,client,runtime:** batch a write's frames and re-auth open sockets ([#1396](https://github.com/anolilab/lunora/issues/1396)) ([dd260ba](https://github.com/anolilab/lunora/commit/dd260baa8cfa1aba3c86ef98206d156f1e49976b))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.260
* **@lunora/runtime:** upgraded to 1.0.0-alpha.252
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.169

## @lunora/client [1.0.0-alpha.261](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.260...@lunora/client@1.0.0-alpha.261) (2026-10-29)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.259
* **@lunora/runtime:** upgraded to 1.0.0-alpha.251
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.168

## @lunora/client [1.0.0-alpha.260](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.259...@lunora/client@1.0.0-alpha.260) (2026-10-28)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.258
* **@lunora/runtime:** upgraded to 1.0.0-alpha.250

## @lunora/client [1.0.0-alpha.259](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.258...@lunora/client@1.0.0-alpha.259) (2026-10-28)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.257
* **@lunora/runtime:** upgraded to 1.0.0-alpha.249

## @lunora/client [1.0.0-alpha.258](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.257...@lunora/client@1.0.0-alpha.258) (2026-10-28)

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


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.256
* **@lunora/runtime:** upgraded to 1.0.0-alpha.248
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.167

## @lunora/client [1.0.0-alpha.257](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.256...@lunora/client@1.0.0-alpha.257) (2026-10-27)

### ⚠ BREAKING CHANGES

* **client:** the admin methods (`listFunctions`, `listKvKeys`,
`listScheduledJobs`, `listAuthUsers`, `getAuthConfig`, ... ) are no longer
on `LunoraClient`; construct `new LunoraAdminClient(...)` from
`@lunora/client/admin` to call them. `@lunora/react`'s admin-auth hooks
throw unless the provider's client is a LunoraAdminClient. `@lunora/studio`'s
`client` prop and `@lunora/mcp`'s `client` option and `callTool` now take a
LunoraAdminClient.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* ci: note that the client size job builds its workspace deps

The step lists only the adapters; vis expands it to their whole
dependency closure (26 build tasks, including server, shard-engine and
values, which the reference apps resolve through ratelimit).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* ci: count TanStack Query in the React size budget and require baselines

- `@tanstack/*` was external to the reference apps, but the React adapter
  ships TanStack Query, so adapter-driven growth there passed the gate. It is
  now bundled; the React baseline moves from 47.3 to 56.7 KiB gzip (the other
  adapters do not use it and are unchanged).
- An app with no committed baseline got an unlimited ceiling. Check mode now
  fails it with the instruction to run `client-size:update`.
- The reference apps are written out literally instead of built from
  JSON.stringify templates, which code scanning flagged as code built from
  improperly sanitized values (the inputs were constants, so nothing was
  injectable, but the literal source is also simpler to read).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(studio): embed Studio with a LunoraAdminClient

The README still built a plain `LunoraClient` for `<Studio>`, which now
requires the admin client, so following it crashed on first render. Also
points the data browser's transport note at `useStudioClient` and fixes a
`{@link}` to `readGlobalTablePage`, which moved to `LunoraAdminClient`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(mcp): reject an injected client without the admin surface

A JS caller or a cast that passes a plain LunoraClient as `client` used to
fail on the first tool call with `listFunctions is not a function`. Fail at
construction instead, with the same LunoraAdminClient message Studio and the
React admin-auth hooks give.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* ci: run the client size gate on lockfile and catalog bumps

The gate bundles TanStack Query and each adapter's framework runtime, so a
dependency bump changes the shipped size without touching `packages/**`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* test: type the mcp client stubs and sort an admin-list import

The Lint (eslint) job failed on `vitest/require-mock-type-parameters` for the
`listFunctions` stubs added with the MCP client guard, and on import order in
the admin-auth-lists test after it switched to LunoraAdminClient.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(client): drop admin doc comments that restate the method

Eight auth-admin methods carried a one-line comment that only repeated the
method name; the signature already says it. The rest name a plugin
requirement, a cascade or a caveat and stay.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* refactor(studio): split five panels past the complexity budget

VectorBrowser, MetricsPanel, HealthPanel, QueuesPanel and
PermissionsPlayground each exceeded react-doctor's cyclomatic/cognitive
limit of 15. Their independent render branches move into components
(index table, matches, metrics tabs/toolbar/overview, status banner,
shards card, DLQ warning, probe outcome and run controls), and the send
form's validation into a pure parseSendInput.

The metrics sparkline series is now tagged with its shard and reads as
empty under another, instead of being reset by a setState in the effect,
which react-doctor flagged as adjusting state on a prop change. A test
covers the shard switch.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(studio): reset shard metrics series when the shard changes

The sparkline series stayed in state after a shard switch until the new shard recorded its first
delta, so returning to a previously viewed shard restored its stale history and appended new
deltas to it. A shard switch now starts an empty series.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(deps): pin @lunora/client to the version that ships ./admin

react, mcp, studio and lunorash import the @lunora/client/admin subpath but pinned older
exact versions that do not export it. Pin them to the current in-repo version.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

### Performance Improvements

* **client:** smaller browser bundle, one-pass delta merge, client size gate ([#1353](https://github.com/anolilab/lunora/issues/1353)) ([b940830](https://github.com/anolilab/lunora/commit/b9408305ff0fa5d6328a63078bf40e66e70893eb))

### Miscellaneous Chores

* **deps:** link @lunora/wire from the workspace again ([#1379](https://github.com/anolilab/lunora/issues/1379)) ([2de853f](https://github.com/anolilab/lunora/commit/2de853f620e92153da77c2fda4419c7355b92c42))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.254
* **@lunora/runtime:** upgraded to 1.0.0-alpha.246
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.165

## @lunora/client [1.0.0-alpha.256](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.255...@lunora/client@1.0.0-alpha.256) (2026-10-27)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.73
* **@lunora/do:** upgraded to 1.0.0-alpha.253
* **@lunora/runtime:** upgraded to 1.0.0-alpha.245
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.164

## @lunora/client [1.0.0-alpha.255](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.254...@lunora/client@1.0.0-alpha.255) (2026-10-27)

### Features

* first-class external auth (Clerk, WorkOS, any OIDC JWT) ([#1356](https://github.com/anolilab/lunora/issues/1356)) ([8833879](https://github.com/anolilab/lunora/commit/883387960f8352f70d07edfa3e0c0c5d560ef7bc))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.252
* **@lunora/runtime:** upgraded to 1.0.0-alpha.244

## @lunora/client [1.0.0-alpha.254](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.253...@lunora/client@1.0.0-alpha.254) (2026-10-26)

### Code Refactoring

* **client:** host the framework-neutral auth and query-options cores ([#1358](https://github.com/anolilab/lunora/issues/1358)) ([861397a](https://github.com/anolilab/lunora/commit/861397afe2b363999bbcd1400d6a0190715c6fee))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.251
* **@lunora/runtime:** upgraded to 1.0.0-alpha.243
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.163

## @lunora/client [1.0.0-alpha.253](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.252...@lunora/client@1.0.0-alpha.253) (2026-10-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.72
* **@lunora/do:** upgraded to 1.0.0-alpha.250
* **@lunora/runtime:** upgraded to 1.0.0-alpha.242
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.162

## @lunora/client [1.0.0-alpha.252](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.251...@lunora/client@1.0.0-alpha.252) (2026-10-26)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.249
* **@lunora/runtime:** upgraded to 1.0.0-alpha.241
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.161

## @lunora/client [1.0.0-alpha.251](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.250...@lunora/client@1.0.0-alpha.251) (2026-10-26)

### Features

* **studio:** filter a table by a cell value, including NULL ([#1318](https://github.com/anolilab/lunora/issues/1318)) ([e5c3f4b](https://github.com/anolilab/lunora/commit/e5c3f4bff3d4335ba33de46952c0039e9d057f4c))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.248
* **@lunora/runtime:** upgraded to 1.0.0-alpha.240
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.160

## @lunora/client [1.0.0-alpha.250](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.249...@lunora/client@1.0.0-alpha.250) (2026-10-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.71
* **@lunora/do:** upgraded to 1.0.0-alpha.247
* **@lunora/runtime:** upgraded to 1.0.0-alpha.239
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.159

## @lunora/client [1.0.0-alpha.249](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.248...@lunora/client@1.0.0-alpha.249) (2026-10-25)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.246
* **@lunora/runtime:** upgraded to 1.0.0-alpha.238
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.158

## @lunora/client [1.0.0-alpha.248](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.247...@lunora/client@1.0.0-alpha.248) (2026-10-25)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.245
* **@lunora/runtime:** upgraded to 1.0.0-alpha.237

## @lunora/client [1.0.0-alpha.247](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.246...@lunora/client@1.0.0-alpha.247) (2026-10-25)

### Bug Fixes

* bug, security and perf fixes from the 2026-10-19 audit ([#1272](https://github.com/anolilab/lunora/issues/1272)) ([7f9d455](https://github.com/anolilab/lunora/commit/7f9d455405fc23686ee253a404b7e231dc5bb702))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.70
* **@lunora/do:** upgraded to 1.0.0-alpha.244
* **@lunora/runtime:** upgraded to 1.0.0-alpha.236
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.157

## @lunora/client [1.0.0-alpha.246](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.245...@lunora/client@1.0.0-alpha.246) (2026-10-24)

### Features

* **mcp:** serve each app function as an MCP tool, with progress for streams ([#1315](https://github.com/anolilab/lunora/issues/1315)) ([5202bfb](https://github.com/anolilab/lunora/commit/5202bfb2f4508d7e03f64cd96e0edd20aa58dab5))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.69
* **@lunora/do:** upgraded to 1.0.0-alpha.243
* **@lunora/runtime:** upgraded to 1.0.0-alpha.235
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.156

## @lunora/client [1.0.0-alpha.245](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.244...@lunora/client@1.0.0-alpha.245) (2026-10-23)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.242
* **@lunora/runtime:** upgraded to 1.0.0-alpha.234
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.155

## @lunora/client [1.0.0-alpha.244](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.243...@lunora/client@1.0.0-alpha.244) (2026-10-23)

### Bug Fixes

* **client:** pace the SSE resubscribe burst ([#1311](https://github.com/anolilab/lunora/issues/1311)) ([547c97e](https://github.com/anolilab/lunora/commit/547c97eb7ee830cba216d5a3a149b9c7a619e945))


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.233

## @lunora/client [1.0.0-alpha.243](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.242...@lunora/client@1.0.0-alpha.243) (2026-10-22)

### Performance Improvements

* hot-path fixes from the performance sweep ([#1305](https://github.com/anolilab/lunora/issues/1305)) ([4e4ec66](https://github.com/anolilab/lunora/commit/4e4ec66a0040990581ad6bdc22e44c58b36714af))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.241
* **@lunora/runtime:** upgraded to 1.0.0-alpha.232
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.154

## @lunora/client [1.0.0-alpha.242](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.241...@lunora/client@1.0.0-alpha.242) (2026-10-22)

### Bug Fixes

* **client:** keep the session WebSocket credential out of the URL ([#1282](https://github.com/anolilab/lunora/issues/1282)) ([be89863](https://github.com/anolilab/lunora/commit/be89863726b49c0f5d8e8bb7e479b793f93197d9))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.240
* **@lunora/runtime:** upgraded to 1.0.0-alpha.231
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.153

## @lunora/client [1.0.0-alpha.241](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.240...@lunora/client@1.0.0-alpha.241) (2026-10-22)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.239
* **@lunora/runtime:** upgraded to 1.0.0-alpha.230
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.152

## @lunora/client [1.0.0-alpha.240](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.239...@lunora/client@1.0.0-alpha.240) (2026-10-22)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.238
* **@lunora/runtime:** upgraded to 1.0.0-alpha.229
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.151

## @lunora/client [1.0.0-alpha.239](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.238...@lunora/client@1.0.0-alpha.239) (2026-10-20)

### Bug Fixes

* **client:** read body-less SSE stream responses via text() ([#1285](https://github.com/anolilab/lunora/issues/1285)) ([dc4979b](https://github.com/anolilab/lunora/commit/dc4979b52d3ea0290618955b2562b88ec81a5609))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.68
* **@lunora/do:** upgraded to 1.0.0-alpha.237
* **@lunora/runtime:** upgraded to 1.0.0-alpha.228
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.150

## @lunora/client [1.0.0-alpha.238](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.237...@lunora/client@1.0.0-alpha.238) (2026-10-20)

### Bug Fixes

* **auth-ui,templates,cli:** captcha reset, resend cooldown, single app definition, open-shard deploy gate ([#1278](https://github.com/anolilab/lunora/issues/1278)) ([8718fe1](https://github.com/anolilab/lunora/commit/8718fe12223aa635a7d332210e8fb344014b19f9))

## @lunora/client [1.0.0-alpha.237](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.236...@lunora/client@1.0.0-alpha.237) (2026-10-20)

### Bug Fixes

* **sdk:** harden the Python read loop, add reconnect and redirect guidance ([#1275](https://github.com/anolilab/lunora/issues/1275)) ([ad29202](https://github.com/anolilab/lunora/commit/ad2920205392cdc45ebb4138c8934f209178ded8))

## @lunora/client [1.0.0-alpha.236](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.235...@lunora/client@1.0.0-alpha.236) (2026-10-20)

### Bug Fixes

* review findings on alpha: tool-error disclosure, Python transport TypeError, dev-port collisions, harness run instance ([#1280](https://github.com/anolilab/lunora/issues/1280)) ([58842c8](https://github.com/anolilab/lunora/commit/58842c85f2bcdc0e9586e7bf928de01ee6ed85a0))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.236
* **@lunora/runtime:** upgraded to 1.0.0-alpha.227
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.149

## @lunora/client [1.0.0-alpha.235](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.234...@lunora/client@1.0.0-alpha.235) (2026-10-20)


### Dependencies

* **@lunora/wire:** upgraded to 1.0.0-alpha.2
* **@lunora/do:** upgraded to 1.0.0-alpha.235
* **@lunora/runtime:** upgraded to 1.0.0-alpha.226
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.148

## @lunora/client [1.0.0-alpha.234](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.233...@lunora/client@1.0.0-alpha.234) (2026-10-20)

### Features

* **agent:** human-supplied secrets, sensitive-argument masking and usage metering ([#1251](https://github.com/anolilab/lunora/issues/1251)) ([85cb84b](https://github.com/anolilab/lunora/commit/85cb84b8afb23d7c3654d640eb2a5cd2492074df))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.67
* **@lunora/do:** upgraded to 1.0.0-alpha.234
* **@lunora/runtime:** upgraded to 1.0.0-alpha.225
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.147

## @lunora/client [1.0.0-alpha.233](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.232...@lunora/client@1.0.0-alpha.233) (2026-10-20)

### Bug Fixes

* **client:** bound transport waits and keep offline writes durable ([#1263](https://github.com/anolilab/lunora/issues/1263)) ([5d96e85](https://github.com/anolilab/lunora/commit/5d96e85219342f400a6c11b3d3195f418588278d))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.66
* **@lunora/do:** upgraded to 1.0.0-alpha.233
* **@lunora/runtime:** upgraded to 1.0.0-alpha.224
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.146

## @lunora/client [1.0.0-alpha.232](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.231...@lunora/client@1.0.0-alpha.232) (2026-10-20)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.223

## @lunora/client [1.0.0-alpha.231](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.230...@lunora/client@1.0.0-alpha.231) (2026-10-19)

### Features

* **errors:** add operator-only internal context and client-visible why ([#1260](https://github.com/anolilab/lunora/issues/1260)) ([0b5a07b](https://github.com/anolilab/lunora/commit/0b5a07b31729b5063ccabdc1e81efbbbab13be13))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.65
* **@lunora/do:** upgraded to 1.0.0-alpha.232
* **@lunora/runtime:** upgraded to 1.0.0-alpha.222
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.145

## @lunora/client [1.0.0-alpha.230](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.229...@lunora/client@1.0.0-alpha.230) (2026-10-19)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.64
* **@lunora/do:** upgraded to 1.0.0-alpha.231
* **@lunora/runtime:** upgraded to 1.0.0-alpha.221
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.144

## @lunora/client [1.0.0-alpha.229](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.228...@lunora/client@1.0.0-alpha.229) (2026-10-19)

### Features

* **live:** typed live topics with declared names, keys and payloads ([#1267](https://github.com/anolilab/lunora/issues/1267)) ([507658e](https://github.com/anolilab/lunora/commit/507658e10fe346d9f213c61e01450e6ca75b92ef))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.63
* **@lunora/do:** upgraded to 1.0.0-alpha.230
* **@lunora/runtime:** upgraded to 1.0.0-alpha.220
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.143

## @lunora/client [1.0.0-alpha.228](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.227...@lunora/client@1.0.0-alpha.228) (2026-10-18)

### Features

* **client:** share one live stream connection and add live topic bindings ([#1252](https://github.com/anolilab/lunora/issues/1252)) ([d108d5a](https://github.com/anolilab/lunora/commit/d108d5af5fa7f8dc099d7a30c42deeeb956fdebe))

## @lunora/client [1.0.0-alpha.227](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.226...@lunora/client@1.0.0-alpha.227) (2026-10-18)

### Features

* **workflow:** add restart action and rollingBack status ([#1249](https://github.com/anolilab/lunora/issues/1249)) ([01ec235](https://github.com/anolilab/lunora/commit/01ec2353b2d3cad8d26e32aff70fd42dd5590c96))


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.219

## @lunora/client [1.0.0-alpha.226](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.225...@lunora/client@1.0.0-alpha.226) (2026-10-18)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.228
* **@lunora/runtime:** upgraded to 1.0.0-alpha.218
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.141

## @lunora/client [1.0.0-alpha.225](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.224...@lunora/client@1.0.0-alpha.225) (2026-10-18)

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


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.62
* **@lunora/do:** upgraded to 1.0.0-alpha.227
* **@lunora/runtime:** upgraded to 1.0.0-alpha.217
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.140

## @lunora/client [1.0.0-alpha.224](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.223...@lunora/client@1.0.0-alpha.224) (2026-10-18)

### Bug Fixes

* harden live stream delivery on the server and node host ([#1247](https://github.com/anolilab/lunora/issues/1247)) ([0074c55](https://github.com/anolilab/lunora/commit/0074c55e1a7910f89b6d4b2b4275b4dbe8113edf))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.61
* **@lunora/do:** upgraded to 1.0.0-alpha.226
* **@lunora/runtime:** upgraded to 1.0.0-alpha.216
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.139

## @lunora/client [1.0.0-alpha.223](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.222...@lunora/client@1.0.0-alpha.223) (2026-10-18)

### Bug Fixes

* **client:** harden live stream subscriptions ([#1246](https://github.com/anolilab/lunora/issues/1246)) ([92f7427](https://github.com/anolilab/lunora/commit/92f74276040193aab4389eb007ae48777d854c98))

## @lunora/client [1.0.0-alpha.222](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.221...@lunora/client@1.0.0-alpha.222) (2026-10-18)

### ⚠ BREAKING CHANGES

* **server:** createNodeHttpServer rejects a non-loopback host without an
origin option, and no longer caps request bodies at 1 MiB.

Co-authored-by: Claude Opus 5.5 <noreply@anthropic.com>

### Features

* **server:** live topic streams over one SSE connection ([#1218](https://github.com/anolilab/lunora/issues/1218)) ([59056ea](https://github.com/anolilab/lunora/commit/59056ea6c5d23de1bd5633a7da3ac680eb622344))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.60
* **@lunora/do:** upgraded to 1.0.0-alpha.225
* **@lunora/runtime:** upgraded to 1.0.0-alpha.215
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.138

## @lunora/client [1.0.0-alpha.221](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.220...@lunora/client@1.0.0-alpha.221) (2026-10-18)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.224
* **@lunora/runtime:** upgraded to 1.0.0-alpha.214
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.137

## @lunora/client [1.0.0-alpha.220](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.219...@lunora/client@1.0.0-alpha.220) (2026-10-18)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.223
* **@lunora/runtime:** upgraded to 1.0.0-alpha.213
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.136

## @lunora/client [1.0.0-alpha.219](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.218...@lunora/client@1.0.0-alpha.219) (2026-10-18)

### Features

* **codegen:** load procedure modules on demand ([#1236](https://github.com/anolilab/lunora/issues/1236)) ([655247d](https://github.com/anolilab/lunora/commit/655247d2c806433e656aec35ec69e2fa5133071c))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.222
* **@lunora/runtime:** upgraded to 1.0.0-alpha.212

## @lunora/client [1.0.0-alpha.218](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.217...@lunora/client@1.0.0-alpha.218) (2026-10-18)

### Features

* **do:** authorize RPC and subscription delivery with durable fences ([#1235](https://github.com/anolilab/lunora/issues/1235)) ([c1e354b](https://github.com/anolilab/lunora/commit/c1e354b7f392399da898bb19c444051412c9ac05))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.59
* **@lunora/do:** upgraded to 1.0.0-alpha.221
* **@lunora/runtime:** upgraded to 1.0.0-alpha.211
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.135

## @lunora/client [1.0.0-alpha.217](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.216...@lunora/client@1.0.0-alpha.217) (2026-10-17)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.58
* **@lunora/do:** upgraded to 1.0.0-alpha.220
* **@lunora/runtime:** upgraded to 1.0.0-alpha.210
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.134

## @lunora/client [1.0.0-alpha.216](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.215...@lunora/client@1.0.0-alpha.216) (2026-10-17)

### Features

* **server:** typed rooms (defineRoom) over the whisper transport ([#1217](https://github.com/anolilab/lunora/issues/1217)) ([51f66b8](https://github.com/anolilab/lunora/commit/51f66b8d940ea4f876ff2380225d172a95265922))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.219
* **@lunora/runtime:** upgraded to 1.0.0-alpha.209
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.133

## @lunora/client [1.0.0-alpha.215](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.214...@lunora/client@1.0.0-alpha.215) (2026-10-16)

### Features

* **server:** SSE event ids and Last-Event-ID resume ([#1216](https://github.com/anolilab/lunora/issues/1216)) ([4cd7000](https://github.com/anolilab/lunora/commit/4cd70004f4094d7c1ead9a9f7963b14eee5a7b11))


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.208

## @lunora/client [1.0.0-alpha.214](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.213...@lunora/client@1.0.0-alpha.214) (2026-10-16)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.206

## @lunora/client [1.0.0-alpha.213](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.212...@lunora/client@1.0.0-alpha.213) (2026-10-15)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.217
* **@lunora/runtime:** upgraded to 1.0.0-alpha.205
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.131

## @lunora/client [1.0.0-alpha.212](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.211...@lunora/client@1.0.0-alpha.212) (2026-10-15)

### Performance Improvements

* **wire:** publish the wire codec once instead of inlining it into every package ([#1198](https://github.com/anolilab/lunora/issues/1198)) ([7020e2c](https://github.com/anolilab/lunora/commit/7020e2cec53c3e5c0f28ab8e569b33ee0ae3a55b))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.56
* **@lunora/wire:** upgraded to 1.0.0-alpha.1
* **@lunora/do:** upgraded to 1.0.0-alpha.216
* **@lunora/runtime:** upgraded to 1.0.0-alpha.204
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.130

## @lunora/client [1.0.0-alpha.211](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.210...@lunora/client@1.0.0-alpha.211) (2026-10-15)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.203

## @lunora/client [1.0.0-alpha.210](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.209...@lunora/client@1.0.0-alpha.210) (2026-10-15)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.202

## @lunora/client [1.0.0-alpha.209](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.208...@lunora/client@1.0.0-alpha.209) (2026-10-15)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.215
* **@lunora/runtime:** upgraded to 1.0.0-alpha.201
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.129

## @lunora/client [1.0.0-alpha.208](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.207...@lunora/client@1.0.0-alpha.208) (2026-10-15)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.214
* **@lunora/runtime:** upgraded to 1.0.0-alpha.200

## @lunora/client [1.0.0-alpha.207](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.206...@lunora/client@1.0.0-alpha.207) (2026-10-15)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.55
* **@lunora/do:** upgraded to 1.0.0-alpha.213
* **@lunora/runtime:** upgraded to 1.0.0-alpha.199
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.128

## @lunora/client [1.0.0-alpha.206](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.205...@lunora/client@1.0.0-alpha.206) (2026-10-14)

### Performance Improvements

* **react:** hash useQuery args once per render ([#1171](https://github.com/anolilab/lunora/issues/1171)) ([9e37807](https://github.com/anolilab/lunora/commit/9e37807dfe8d72471ab11b9ec6e197d491027571))

## @lunora/client [1.0.0-alpha.205](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.204...@lunora/client@1.0.0-alpha.205) (2026-10-14)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.211
* **@lunora/runtime:** upgraded to 1.0.0-alpha.198
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.127

## @lunora/client [1.0.0-alpha.204](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.203...@lunora/client@1.0.0-alpha.204) (2026-10-14)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.210
* **@lunora/runtime:** upgraded to 1.0.0-alpha.197
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.126

## @lunora/client [1.0.0-alpha.203](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.202...@lunora/client@1.0.0-alpha.203) (2026-10-14)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.209
* **@lunora/runtime:** upgraded to 1.0.0-alpha.196
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.125

## @lunora/client [1.0.0-alpha.202](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.201...@lunora/client@1.0.0-alpha.202) (2026-10-14)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.208
* **@lunora/runtime:** upgraded to 1.0.0-alpha.195

## @lunora/client [1.0.0-alpha.201](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.200...@lunora/client@1.0.0-alpha.201) (2026-10-14)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.54
* **@lunora/do:** upgraded to 1.0.0-alpha.207
* **@lunora/runtime:** upgraded to 1.0.0-alpha.194
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.124

## @lunora/client [1.0.0-alpha.200](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.199...@lunora/client@1.0.0-alpha.200) (2026-10-13)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.206
* **@lunora/runtime:** upgraded to 1.0.0-alpha.193
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.123

## @lunora/client [1.0.0-alpha.199](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.198...@lunora/client@1.0.0-alpha.199) (2026-10-12)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.53
* **@lunora/do:** upgraded to 1.0.0-alpha.205
* **@lunora/runtime:** upgraded to 1.0.0-alpha.192
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.122

## @lunora/client [1.0.0-alpha.198](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.197...@lunora/client@1.0.0-alpha.198) (2026-10-12)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.204
* **@lunora/runtime:** upgraded to 1.0.0-alpha.191
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.121

## @lunora/client [1.0.0-alpha.197](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.196...@lunora/client@1.0.0-alpha.197) (2026-10-12)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.203
* **@lunora/runtime:** upgraded to 1.0.0-alpha.190
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.120

## @lunora/client [1.0.0-alpha.196](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.195...@lunora/client@1.0.0-alpha.196) (2026-10-11)

### Bug Fixes

* **client:** reject auth admin calls on a closed client ([#1118](https://github.com/anolilab/lunora/issues/1118)) ([9c7312e](https://github.com/anolilab/lunora/commit/9c7312ea889ffb33793d99a1faa37cb4b7dbfea7))

### Code Refactoring

* **client:** extract follower subscription frames ([#1115](https://github.com/anolilab/lunora/issues/1115)) ([db384f9](https://github.com/anolilab/lunora/commit/db384f9affea7dba93bbfaa564e84a5176ecc245)), closes [#1112](https://github.com/anolilab/lunora/issues/1112)
* **client:** extract tab leadership hooks ([#1114](https://github.com/anolilab/lunora/issues/1114)) ([0bd035b](https://github.com/anolilab/lunora/commit/0bd035b0d3ac38c6c5624c8bfb600045f47d4d51))
* **client:** move poke buffering and commit out of the class ([#1106](https://github.com/anolilab/lunora/issues/1106)) ([0029b52](https://github.com/anolilab/lunora/commit/0029b521b34ddeae95a9672203bcac93b86fbe8a)), closes [#1107](https://github.com/anolilab/lunora/issues/1107) [#1108](https://github.com/anolilab/lunora/issues/1108) [#1109](https://github.com/anolilab/lunora/issues/1109) [#1110](https://github.com/anolilab/lunora/issues/1110)
* **client:** move the admin methods into per-area modules ([#1117](https://github.com/anolilab/lunora/issues/1117)) ([c08ee31](https://github.com/anolilab/lunora/commit/c08ee31bb22eee76fa2488093c50f58ca7987b25))
* **client:** move the shape row fan-out out of the class ([#1116](https://github.com/anolilab/lunora/issues/1116)) ([dea0bb0](https://github.com/anolilab/lunora/commit/dea0bb0228d1a28526281a51ee573ab1d4b51c9c))
* **client:** remove the error router and cover the epoch-without-cursor rule ([#1112](https://github.com/anolilab/lunora/issues/1112)) ([3e529a1](https://github.com/anolilab/lunora/commit/3e529a1341d4bf56f46b0bee596d28e091ba5f41))
* **client:** service error reuse, wire-helper tests, and plan trail ([#1105](https://github.com/anolilab/lunora/issues/1105)) ([8597a6b](https://github.com/anolilab/lunora/commit/8597a6b7277ee25286de4bb9223c5de6d4445430))

## @lunora/client [1.0.0-alpha.195](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.194...@lunora/client@1.0.0-alpha.195) (2026-10-10)

### Bug Fixes

* **client:** fail batch slots with an unreadable body instead of throwing ([#1102](https://github.com/anolilab/lunora/issues/1102)) ([0169483](https://github.com/anolilab/lunora/commit/01694835bf164c5f02d0a14eea34849e5a283bfe))
* **client:** keep the server code when a service error's data will not decode ([#1103](https://github.com/anolilab/lunora/issues/1103)) ([00af913](https://github.com/anolilab/lunora/commit/00af9130c287114307dc8972bd5c96b73736ef87))

### Code Refactoring

* **client:** move module-level helpers out of lunora-client ([#1100](https://github.com/anolilab/lunora/issues/1100)) ([c61354b](https://github.com/anolilab/lunora/commit/c61354b58a8ae03c3ffe9f52eabbe9548cf2aa95)), closes [#1104](https://github.com/anolilab/lunora/issues/1104)

## @lunora/client [1.0.0-alpha.194](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.193...@lunora/client@1.0.0-alpha.194) (2026-10-10)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.202
* **@lunora/runtime:** upgraded to 1.0.0-alpha.189

## @lunora/client [1.0.0-alpha.193](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.192...@lunora/client@1.0.0-alpha.193) (2026-10-09)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.188

## @lunora/client [1.0.0-alpha.192](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.191...@lunora/client@1.0.0-alpha.192) (2026-10-09)


### Dependencies

* **@visulima/storage-client:** 1.0.8 → 1.0.9

## @lunora/client [1.0.0-alpha.191](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.190...@lunora/client@1.0.0-alpha.191) (2026-10-08)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.201
* **@lunora/runtime:** upgraded to 1.0.0-alpha.187
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.119

## @lunora/client [1.0.0-alpha.190](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.189...@lunora/client@1.0.0-alpha.190) (2026-10-08)

### Bug Fixes

* **notify:** errors range, per-message urgency, channel secrets, SW hang ([#1043](https://github.com/anolilab/lunora/issues/1043)) ([f0e6b1c](https://github.com/anolilab/lunora/commit/f0e6b1cea73d9f5f05b793a1ebf79306e159c148))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.52
* **@lunora/do:** upgraded to 1.0.0-alpha.200
* **@lunora/runtime:** upgraded to 1.0.0-alpha.186
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.118

## @lunora/client [1.0.0-alpha.189](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.188...@lunora/client@1.0.0-alpha.189) (2026-10-07)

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

* **@lunora/runtime:** upgraded to 1.0.0-alpha.185

## @lunora/client [1.0.0-alpha.188](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.187...@lunora/client@1.0.0-alpha.188) (2026-10-07)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.184

## @lunora/client [1.0.0-alpha.187](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.186...@lunora/client@1.0.0-alpha.187) (2026-10-06)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.199
* **@lunora/runtime:** upgraded to 1.0.0-alpha.183
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.116

## @lunora/client [1.0.0-alpha.186](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.185...@lunora/client@1.0.0-alpha.186) (2026-10-06)

### Bug Fixes

* **client:** encode the offline outbox through wire ([#1007](https://github.com/anolilab/lunora/issues/1007)) ([beafc21](https://github.com/anolilab/lunora/commit/beafc217a39c9515933ae9e3ea4cd35610123c48))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.198
* **@lunora/runtime:** upgraded to 1.0.0-alpha.182
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.115

## @lunora/client [1.0.0-alpha.185](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.184...@lunora/client@1.0.0-alpha.185) (2026-10-06)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.197
* **@lunora/runtime:** upgraded to 1.0.0-alpha.181
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.114

## @lunora/client [1.0.0-alpha.184](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.183...@lunora/client@1.0.0-alpha.184) (2026-10-06)

### Features

* stabilize the experimental exports of core and stable packages ([#1002](https://github.com/anolilab/lunora/issues/1002)) ([4938687](https://github.com/anolilab/lunora/commit/4938687662d8be5af5a1e138ce7c6a007dc078b4))


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.180

## @lunora/client [1.0.0-alpha.183](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.182...@lunora/client@1.0.0-alpha.183) (2026-10-06)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.196
* **@lunora/runtime:** upgraded to 1.0.0-alpha.179

## @lunora/client [1.0.0-alpha.182](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.181...@lunora/client@1.0.0-alpha.182) (2026-10-06)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.195
* **@lunora/runtime:** upgraded to 1.0.0-alpha.178
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.113

## @lunora/client [1.0.0-alpha.181](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.180...@lunora/client@1.0.0-alpha.181) (2026-10-05)


### Dependencies

* **@visulima/storage-client:** 1.0.5 → 1.0.8

## @lunora/client [1.0.0-alpha.180](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.179...@lunora/client@1.0.0-alpha.180) (2026-10-05)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.194
* **@lunora/runtime:** upgraded to 1.0.0-alpha.177
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.112

## @lunora/client [1.0.0-alpha.179](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.178...@lunora/client@1.0.0-alpha.179) (2026-10-05)

## @lunora/client [1.0.0-alpha.178](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.177...@lunora/client@1.0.0-alpha.178) (2026-10-04)

## @lunora/client [1.0.0-alpha.177](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.176...@lunora/client@1.0.0-alpha.177) (2026-10-04)

## @lunora/client [1.0.0-alpha.176](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.175...@lunora/client@1.0.0-alpha.176) (2026-10-04)

## @lunora/client [1.0.0-alpha.175](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.174...@lunora/client@1.0.0-alpha.175) (2026-10-03)

## @lunora/client [1.0.0-alpha.174](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.173...@lunora/client@1.0.0-alpha.174) (2026-10-03)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.193
* **@lunora/runtime:** upgraded to 1.0.0-alpha.176
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.111

## @lunora/client [1.0.0-alpha.173](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.172...@lunora/client@1.0.0-alpha.173) (2026-10-03)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.192
* **@lunora/runtime:** upgraded to 1.0.0-alpha.175
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.110

## @lunora/client [1.0.0-alpha.172](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.171...@lunora/client@1.0.0-alpha.172) (2026-10-03)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.191
* **@lunora/runtime:** upgraded to 1.0.0-alpha.174

## @lunora/client [1.0.0-alpha.171](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.170...@lunora/client@1.0.0-alpha.171) (2026-10-03)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.50
* **@lunora/do:** upgraded to 1.0.0-alpha.190
* **@lunora/runtime:** upgraded to 1.0.0-alpha.173
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.108

## @lunora/client [1.0.0-alpha.170](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.169...@lunora/client@1.0.0-alpha.170) (2026-10-03)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.189
* **@lunora/runtime:** upgraded to 1.0.0-alpha.172
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.107

## @lunora/client [1.0.0-alpha.169](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.168...@lunora/client@1.0.0-alpha.169) (2026-10-02)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.49
* **@lunora/do:** upgraded to 1.0.0-alpha.188
* **@lunora/runtime:** upgraded to 1.0.0-alpha.171
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.106

## @lunora/client [1.0.0-alpha.168](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.167...@lunora/client@1.0.0-alpha.168) (2026-10-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.187
* **@lunora/runtime:** upgraded to 1.0.0-alpha.170
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.105

## @lunora/client [1.0.0-alpha.167](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.166...@lunora/client@1.0.0-alpha.167) (2026-10-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.186
* **@lunora/runtime:** upgraded to 1.0.0-alpha.169
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.104

## @lunora/client [1.0.0-alpha.166](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.165...@lunora/client@1.0.0-alpha.166) (2026-10-01)

### Features

* **codegen:** modules, a call-graph manifest and an architecture view ([#917](https://github.com/anolilab/lunora/issues/917)) ([522a779](https://github.com/anolilab/lunora/commit/522a7799d183c20d1edeb8cbd8b72939eb847fb2))


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.168

## @lunora/client [1.0.0-alpha.165](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.164...@lunora/client@1.0.0-alpha.165) (2026-10-01)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.185
* **@lunora/runtime:** upgraded to 1.0.0-alpha.167
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.103

## @lunora/client [1.0.0-alpha.164](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.163...@lunora/client@1.0.0-alpha.164) (2026-09-30)

### Features

* cloudflare parity 1/3 — workflows, containers, browser run, tracing, ai, bindings ([#914](https://github.com/anolilab/lunora/issues/914)) ([e5297a9](https://github.com/anolilab/lunora/commit/e5297a97527f0863457e234e739a554b466750d1))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.48
* **@lunora/do:** upgraded to 1.0.0-alpha.184
* **@lunora/runtime:** upgraded to 1.0.0-alpha.166
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.102

## @lunora/client [1.0.0-alpha.163](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.162...@lunora/client@1.0.0-alpha.163) (2026-09-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.183
* **@lunora/runtime:** upgraded to 1.0.0-alpha.165
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.101

## @lunora/client [1.0.0-alpha.162](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.161...@lunora/client@1.0.0-alpha.162) (2026-09-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.182
* **@lunora/runtime:** upgraded to 1.0.0-alpha.164
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.100

## @lunora/client [1.0.0-alpha.161](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.160...@lunora/client@1.0.0-alpha.161) (2026-09-29)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.181
* **@lunora/runtime:** upgraded to 1.0.0-alpha.163
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.99

## @lunora/client [1.0.0-alpha.160](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.159...@lunora/client@1.0.0-alpha.160) (2026-09-29)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.180
* **@lunora/runtime:** upgraded to 1.0.0-alpha.162
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.98

## @lunora/client [1.0.0-alpha.159](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.158...@lunora/client@1.0.0-alpha.159) (2026-09-28)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.178
* **@lunora/runtime:** upgraded to 1.0.0-alpha.161
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.97

## @lunora/client [1.0.0-alpha.158](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.157...@lunora/client@1.0.0-alpha.158) (2026-09-28)

### Bug Fixes

* **db:** re-send writes refused under an expired cookie session ([#895](https://github.com/anolilab/lunora/issues/895)) ([f63c57a](https://github.com/anolilab/lunora/commit/f63c57a7a7f1462cfbd9b04d33ba056055f83597))

## @lunora/client [1.0.0-alpha.157](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.156...@lunora/client@1.0.0-alpha.157) (2026-09-27)

### ⚠ BREAKING CHANGES

* **client:** @lunora/client (and lunorash) no longer export
`ClientServiceWorker`, `ClientSwOptions`, `ServiceWorkerStatus`, `sendToSw`,
`createReply`, `ClientToSwMessage` or `SwToClientMessage`. Cross-tab sync is
unaffected; an app-shell service worker (see the offline-first guide) is the
app's own and needs none of these.


Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

Co-authored-by: Claude Opus 5.5 <noreply@anthropic.com>

### Code Refactoring

* **client:** remove the unused service-worker relay ([#890](https://github.com/anolilab/lunora/issues/890)) ([4b12ca2](https://github.com/anolilab/lunora/commit/4b12ca2f1bc843844c252d009496e06a59e7877c))
* **client:** remove unused barrel and exports ([#885](https://github.com/anolilab/lunora/issues/885)) ([bc4e1ac](https://github.com/anolilab/lunora/commit/bc4e1ac731cb315f84626602615ee859ff8aceb9))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.177
* **@lunora/runtime:** upgraded to 1.0.0-alpha.160
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.96

## @lunora/client [1.0.0-alpha.156](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.155...@lunora/client@1.0.0-alpha.156) (2026-09-27)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.46
* **@lunora/do:** upgraded to 1.0.0-alpha.176
* **@lunora/runtime:** upgraded to 1.0.0-alpha.159
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.95

## @lunora/client [1.0.0-alpha.155](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.154...@lunora/client@1.0.0-alpha.155) (2026-09-27)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.158

## @lunora/client [1.0.0-alpha.154](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.153...@lunora/client@1.0.0-alpha.154) (2026-09-27)

### Bug Fixes

* **client:** stop retaining durable-stream cancels across sockets ([#870](https://github.com/anolilab/lunora/issues/870)) ([8ea34ea](https://github.com/anolilab/lunora/commit/8ea34ea22a0975ed57cd66774271e8742983dee8))

## @lunora/client [1.0.0-alpha.153](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.152...@lunora/client@1.0.0-alpha.153) (2026-09-27)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.157

## @lunora/client [1.0.0-alpha.152](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.151...@lunora/client@1.0.0-alpha.152) (2026-09-27)

### ⚠ BREAKING CHANGES

* **db:** a `scopeBy` collection without `shardKey` now subscribes and
writes to the shard named by its scoped value instead of `__root__`; data
previously written through it sits in `__root__`. `scope()` and inserts on
such a collection throw when the scoped field is missing. The
`checkpoints` returned by `lunoraCollectionOptions` is now the current
shard's registry (read through a getter), and a shape subscription falls
back to the top-level `shardKey` when the shape carries none.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* test(e2e): assert sharded rows live in their channel's shard

The sharding spec called `messages:send` / `messages:list` without a
`shardKey`, so every call went to the default `__root__` shard and the spec
passed just as well with every shard collapsed into the root DO.

Every call now names the channel's shard, and each spec asserts the rows are
present in that shard and absent from `__root__` (and from the other
channel's shard). A new browser test checks that a message sent from the
playground UI lands in the channel's shard, and that a row written straight
into that shard renders in the UI.

With `resolveShard` rewritten to always return `__root__`, the three
shard-isolation tests now fail; the previous spec passed in full.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(client): close a shard socket once nothing uses it

Every shard a client subscribed to kept its own WebSocket open for the life
of the client: unsubscribing only sent an `unsubscribe` frame. A UI that
re-points a subscription per channel therefore accumulated one socket per
channel visited.

A non-default shard's connection is now torn down (and its record dropped)
5s after the last user lets go, if by then it has no live or shape
subscription, stream, whisper topic, connection context (presence), queued
offline write, running flush, or durable-stream cancel waiting to be sent.
The delay lets a quick leave-and-return reuse the socket. The default
shard's socket is never closed. Every release path re-arms the check:
unsubscribes, finished or cancelled streams, a send-only `whisper()`, a
released context, a drained, evicted or rejected queued write, and the
delivery of queued unsubscribes on reconnect.

An idle-closed shard is remembered, so writes to it keep the gating of a
connected shard: they are sent over HTTP, and queued for replay if the
network turns out to be unreachable (`canQueueOffline` stays true). A
write queued for a shard with no socket now opens that shard's socket, so
it is flushed on connect — previously nothing ever connected a shard the
client had not subscribed to, and such a write waited forever.

`teardownConnection` now releases `conn.socket` before calling `close()`, so
a `close` event delivered synchronously trips the identity guard instead of
arming a reconnect for a connection being retired.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(db): let custom mutators follow a collection's scope

With a `scopeBy` shape collection now syncing the scoped channel's shard, the
documented pairing with `bindMutators` split reads from writes: mutators
pushed to their fixed `shardKey` (the default shard), and the `checkpoints`
destructured at creation pointed at the default shard's registry. Mutator
writes never reached the subscription, and each optimistic row showed, then
vanished when the checkpoint fallback fired.

- `lunoraCollectionOptions` on a scope-following collection returns a stable
  `checkpoints` object that forwards every call to the current scope's
  shard registry, so destructuring it before scoping stays correct. The
  scoped shard's registry is marked attached when its subscription opens,
  so a write made before the first frame is held for the echo.
- `bindMutators` accepts `scopeBy`: each call pushes to the shard its own
  args name, with a separate `clientSeq` line per shard, and is gated on
  that shard's registry. `shardKey` still takes precedence. Binding a
  scope-following `checkpoints` without `scopeBy` throws.
- A scoped write queued with no shard by an earlier build replays to the
  shard its row names, with no replay baseline (its stamped baseline was
  the default shard's cursor).
- Args or a row missing the scoped field throw synchronously, before any
  optimistic write, as other invalid arguments do; this is now documented.

Docs and the blog example use `bindMutators(client, { checkpoints,
collections, scopeBy: "channelId" }, mutators)`, and the db docs and README
gain an upgrade section.
* **db:** `scopeBy` collections (with no `shardKey`) subscribe and
write to the scoped value's shard instead of `__root__`.
- The worker must allow non-default shards: configure `authorizeShard`
  (or `allowUnauthenticatedShardAccess: true` when every table has
  row-level security), else scoped subscriptions and writes fail with
  403 FORBIDDEN_SHARD.
- Rows written before the upgrade stay in `__root__`; there is no read
  fallback. Move them: `lunora export --tables <table>` before any channel
  shard is registered (the export reaches the default shard only while the
  table has no registered shard keys), then `lunora import` the file, which
  buckets each row by `.shardBy`, keeps `_id` and skips an `_id` the target
  shard already holds. Import deletes nothing: remove the root copies with
  a one-off mutation via `lunora run <fn> --shard __root__`.
- `bindMutators` context gains `scopeBy`; `checkpoints` from a `scopeBy`
  collection requires it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(db): settle writes on a shard a scoped collection leaves

A scope-following collection kept its previous shard's checkpoint registry
marked attached after re-scoping. A custom-mutator write made on that shard
just before the re-scope then waited for an echo from a subscription that no
longer existed, and its optimistic row lingered for the full checkpoint
fallback window, with a warning.

Attachment is now counted per collection. When a scope-following collection
leaves a shard (or detaches) and was the last collection syncing it, the
shard's registry is detached and its waiting writes are settled at once,
through the same in-place rewind an identity switch uses. A re-scope to the
same shard keeps it attached, and so does any other collection on the shard.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(client): keep a durable cancel when its resend fails

The reconnect drain cleared a shard's queued unsubscribes before sending
them and ignored each send's result. A durable stream's cancel whose send
failed (the socket closing again mid-drain) was dropped, and that run kept
producing on the server. A failed durable cancel now goes back on the queue
for the next reconnect; a plain unsubscribe still needs no retry.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(db): detach checkpoints when a collection's sync stops

- A collection whose sync is torn down (its last subscriber left) now
  detaches from its shard's checkpoint registry, as a scope change already
  did. When it was the last source, writes waiting on an echo that can no
  longer arrive settle at once instead of after the fallback window; a
  restarted sync attaches again. A caller-supplied registry is never
  settled from here.
- `bindMutators` accepts scope-following `checkpoints` with a pinned
  `shardKey` and no `scopeBy`: each push goes to that shard and is gated on
  its registry. It still throws when neither names a shard.
- The upgrade notes explain how a write queued by an earlier build and
  committed but unacknowledged on the default shard converges after the
  replay to its row's shard.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* test(e2e): read and write chat messages in the channel's shard

`chat-history` seeded its 50 messages and `offline-replay` read its replayed
rows with `messages:send` / `messages:list` RPCs that named no shard, so
they addressed the default shard. `messages` is `.shardBy("channelId")` and
the playground now reads and writes each channel's own shard, so the seeded
rows never rendered and the replayed rows were never found. Both specs now
pass `shardKey: channelId`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

### Bug Fixes

* **db:** route scopeBy collections to the scoped shard ([#863](https://github.com/anolilab/lunora/issues/863)) ([a0106b5](https://github.com/anolilab/lunora/commit/a0106b579b5a367e8ef285e36546b1b6bf1c4bbc))

## @lunora/client [1.0.0-alpha.151](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.150...@lunora/client@1.0.0-alpha.151) (2026-09-27)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.175
* **@lunora/runtime:** upgraded to 1.0.0-alpha.156

## @lunora/client [1.0.0-alpha.150](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.149...@lunora/client@1.0.0-alpha.150) (2026-09-27)

### ⚠ BREAKING CHANGES

* **runtime:** an HTTP call whose resolved identity carries a past exp or
expiresAtMs now fails with 401 TOKEN_EXPIRED instead of running as that user.
createAccessResolver returns an expired-but-genuine Access JWT's identity
(with its past exp) instead of null; mapClaims now also sees those claims.


Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

Co-authored-by: Claude Opus 5.5 <noreply@anthropic.com>

### Bug Fixes

* **runtime:** answer a lapsed credential with TOKEN_EXPIRED over HTTP ([#859](https://github.com/anolilab/lunora/issues/859)) ([5b50ddd](https://github.com/anolilab/lunora/commit/5b50dddc74f70f4a7ffe23bb29efe1090a41dd37))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.45
* **@lunora/do:** upgraded to 1.0.0-alpha.174
* **@lunora/runtime:** upgraded to 1.0.0-alpha.155
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.94

## @lunora/client [1.0.0-alpha.149](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.148...@lunora/client@1.0.0-alpha.149) (2026-09-27)

### ⚠ BREAKING CHANGES

* **db:** `LunoraClient.replayIdentityVerdict()` returns a
`ReplayIdentityVerdict` object (`{ verdict }`, plus `credential` on a match)
instead of a bare string, and `MutationCallOptions.replayIdentity` is replaced
by `replayCredential`, which takes the credential from that verdict.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(db): park a credential-refused outbox write until the token changes

A durable outbox write the worker refused for its credential was rethrown as a
plain retriable error. The offline executor has no retry limit and its drain
tick resets every backoff once a second, so the write was re-sent with the same
refused token about once a second forever, and the executor's FIFO scheduler
held every write queued behind it. Three things made that worse:

- `UNAUTHORIZED` counted as a credential refusal. It is the app's own verdict
  on the write ("Sign in to post", "you are not playing in this game"), so an
  app with no token at all looped the same way and was told to refresh one.
  Only `TOKEN_EXPIRED` and `UNAUTHENTICATED` are credential refusals now. That
  set is shared with the client's own offline queue, which therefore settles
  an `UNAUTHORIZED` replay as rejected instead of holding it for a refresh
  that cannot change the answer.
- A 401 with an unreadable body surfaces with "401" in its message, which the
  executor's own retry policy stops on without a `NonRetriableError`. The
  write was dropped with no `onWriteRejected` and no rollback. Every failure
  the executor gives up on now goes through the report-and-rollback path.
- A durable replay that fell back into the client's queue (socket down after
  the ordering barrier, or a polling request that never reached the origin)
  was re-stamped with whoever was signed in by then. It keeps the identity
  its verdict judged.

A credential-refused write in `defineCollections` is now parked on the token
it was refused with. While that token is current, each executor attempt defers
without sending. When the token changes, the write is judged and sent again.
A second refusal after the change, or no change within 60 seconds, rejects it:
`onWriteRejected` receives the refusal's code and the optimistic row rolls
back.

A write through `bindMutators` is direct and never retried, so a credential
refusal there is final: it now reaches `onWriteRejected` as a coded
`NonRetriableError`, the same shape as every other coded verdict, instead of
the raw client error.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

### Bug Fixes

* **db:** replay an outbox write with the token its verdict judged ([#854](https://github.com/anolilab/lunora/issues/854)) ([118b0fa](https://github.com/anolilab/lunora/commit/118b0fa281997d39906629271f4c48e9b7cc646d))

## @lunora/client [1.0.0-alpha.148](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.147...@lunora/client@1.0.0-alpha.148) (2026-09-27)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.173
* **@lunora/runtime:** upgraded to 1.0.0-alpha.154

## @lunora/client [1.0.0-alpha.147](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.146...@lunora/client@1.0.0-alpha.147) (2026-09-26)

### Bug Fixes

* **client:** send a flush's replays with the token it gated on ([#853](https://github.com/anolilab/lunora/issues/853)) ([3646bd0](https://github.com/anolilab/lunora/commit/3646bd0cdcdcacbde6d9723c738acde0c3580acf))

## @lunora/client [1.0.0-alpha.146](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.145...@lunora/client@1.0.0-alpha.146) (2026-09-26)

### ⚠ BREAKING CHANGES

* **sdk-python:** identity_allows_replay is replaced by
replay_identity_verdict(stamped, current, token), token_digest and token_stamp.
Without an identity, a token refresh rejects writes queued under the old token
(set identity to keep them) and evicts every subscription's resume state, and a
record persisted by an earlier build with a None stamp is rejected once a token
is held.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

### Bug Fixes

* **sdk-python:** stamp an unset identity with the token digest ([#852](https://github.com/anolilab/lunora/issues/852)) ([63706ff](https://github.com/anolilab/lunora/commit/63706ff9adb725b3b42d1dda97b22657c617ae7d))

## @lunora/client [1.0.0-alpha.145](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.144...@lunora/client@1.0.0-alpha.145) (2026-09-26)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.172
* **@lunora/runtime:** upgraded to 1.0.0-alpha.153
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.92

## @lunora/client [1.0.0-alpha.144](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.143...@lunora/client@1.0.0-alpha.144) (2026-09-26)

### ⚠ BREAKING CHANGES

* **sdks:** an object whose keys differ only by a lone surrogate decodes to
[WireKey: Any] instead of being refused, so a cast to [String: Any] yields nil
for it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* test(protocol): replay a held write after a token refresh in every port

Adds offlineQueue.credentialRefresh and the required case
offline_write_held_for_credential_replays_after_token_refresh: a write refused
TOKEN_EXPIRED is held (queued, persisted, unsettled), and once a fresh token is
set for the same identity it replays under that token. The authorization header
of every request is asserted, so a port that sent the token captured at queue
time fails.

The reference and dart flush on their own when the token changes, so their cases
set the token and nothing else. The other ports never flush on their own, so
their cases flush again after setting it, as an app does.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(sdk-dart): re-flush held writes when a new token is set

A write refused UNAUTHORIZED, TOKEN_EXPIRED or UNAUTHENTICATED is held, but only
setConnected(true) and hydrate() started a flush. A socket that stays up never
reconnects, so the held write waited for a disconnect that might not come. A
change to authToken or authSubject now flushes every connected shard with writes
queued, in a microtask, as the reference's setAuthToken does.

The replay gate now has the reference's three verdicts. A subject carried across
a token change is unconfirmed until authSubject is set again: the new token may
be the same user's refresh or another user's sign-in, so the write is held, not
sent under it. Setting the same subject replays it; another subject rejects it
unsent. A write stamped with the token's digest replays once a subject names
that same token, and a stamped write is held rather than rejected while nobody
is signed in. Without a subject a new token is a new identity, and the write is
rejected OFFLINE_IDENTITY_CHANGED, as the reference rejects it.
* **sdks:** with authSubject set, setting authToken alone now holds queued
writes until authSubject is set again for the new token.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(sdk-python): re-flush on a new token while connect_and_run is live

connect_and_run flushes the offline queue when its socket connects, and nothing
else does while it stays up. A write refused for its credential is held for a
fresh token, so setting one left it queued until the next reconnect. auth_token
is now a property: setting a different token while the loop is live schedules a
flush of its shard on the loop. Each write is still judged against identity when
the flush runs, so an account switch sets identity first.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* docs(sdks): record who replays a held write after a token refresh

protocol/README.md 4.3 states that a client which flushes on connect also
flushes when a new token is set while connected. The capability matrix gains a
row for it with the per-port mapping, and the lone-surrogate notes record that
swift now keeps object keys apart by code unit.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(sdk-python): run one flush per shard and gate the token re-flush

A token set while the refused request was still in flight started a second
flush beside the running one. The running flush still held the write it had
drained, so the second found an empty queue, and the first then put the write
back with nothing left to replay it until the next reconnect.
flush_offline_queue now runs one pass per shard at a time: a call made while one
runs returns an empty report and makes the running flush pass over the queue
again when it finishes.

With identity left None every write is stamped None and matches any token, so
the re-flush on a token change sent one user's held write with the next user's
credential. A token change now re-flushes only when an identity is set, and
never when the token is cleared to None.

The flush task a token change starts is held until it finishes, and a failure
in it is logged to the "lunora" logger instead of being dropped with the task.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* feat(sdk-dart): report writes a flush holds for an unconfirmed identity

A flush that holds writes because a new token's subject is not yet confirmed,
or because nobody is signed in, left them queued with nothing reported, so a
queue stalled that way was hard to find. OfflineQueue.onHeld is now called with
the writes each such flush held.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

### Bug Fixes

* **sdks:** keep lone-surrogate keys in swift, replay held writes on a new token ([#850](https://github.com/anolilab/lunora/issues/850)) ([ca75c8c](https://github.com/anolilab/lunora/commit/ca75c8cd0b60cafaa08ec7a41251fa962c454c71))

## @lunora/client [1.0.0-alpha.143](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.142...@lunora/client@1.0.0-alpha.143) (2026-09-26)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.152

## @lunora/client [1.0.0-alpha.142](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.141...@lunora/client@1.0.0-alpha.142) (2026-09-26)

### ⚠ BREAKING CHANGES

* **sdks:** `Client.identity` is no longer a public field; set it with
`Client::set_identity` and read it with `Client::identity`. `parse_rpc_response`
no longer marks a coded 5xx transient, and fails a 2xx non-object body.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(sdk-swift): settle replays alike and never raise out of frames

A coded envelope on a 5xx was marked transient on both replay paths, so a function's INTERNAL
or CONFLICT verdict re-queued forever. A coded envelope is now classified by its code alone,
on the single-call and batch paths alike; only an envelope-less reply is classified by status.

An envelope-less 413 (an edge's HTML refusal) re-queued a batch whole into the identical
refusal on every flush. Any 413 now splits a batch, and a lone write still refused settles
PAYLOAD_TOO_LARGE. An RPC body that is not JSON or not an object (a 502 page, a 200 null or
[]) raised the reader's error, or returned a nil result for a write that never committed; it
is now LunoraAPIError INTERNAL, transient for the replay.

A write the server committed whose result does not decode was retried forever on the lone
path and settled with a silent null in a batch. Both now settle committed, overlay confirmed
against the echoed cursor, with a WIRE_DECODE_FAILED error and no value; the result is decoded
before the durable record is removed, and a direct mutation() throws the same coded error.

With no HTTP poster a lone queued write was rejected while a batch was re-queued. A missing
poster is a configuration gap, so both are re-queued and the flush report says so.

handleFrame no longer throws. A poke carrying an undecodable row cleared a reset shape's view
and then threw out of the read loop; every row is now decoded before the view is touched, and
a refused shape keeps its view, checkpoint and epoch and hears INVALID_FRAME. A string cursor
on a resume or settled frame replaced the tracked one and was resent as sinceSeq "9"; only an
integer cursor is kept.

close() now finishes every live stream(), which otherwise hung its for-await loop. Changing
identity from one set value to another evicts the previous session: cursors and epochs are
dropped and shape views emptied, their onRows told []. dump(client) printed the bearer token;
a custom mirror now shows it as <redacted>.
* **sdks:** LunoraClient.handleFrame(_:) is no longer throwing.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(sdk-java): harden replay, frame handling and sessions

Replay:
- One predicate classifies a replay failure on both paths. A coded envelope is
  classified by its code alone, so a coded 5xx is now terminal on the single-call
  path as it already was on the batch path; an envelope-less reply is classified
  by its status.
- A 413 is PAYLOAD_TOO_LARGE whatever its body. A batch refused by an edge's HTML
  413 is halved and retried instead of re-queued whole forever, and a lone write
  still refused settles terminally with that code.
- A write the server committed whose result does not decode settles COMMITTED
  with an ApiException coded WIRE_DECODE_FAILED, its overlay confirmed against
  the echoed cursor. Batch slots are decoded inside a guard before the durable
  record is removed, so one bad slot no longer throws out of the loop after
  deleting its record and stranding every later slot. A direct call raises the
  same coded error instead of the codec's exception.
- A flush interrupted by an unexpected exception re-queues, in order, every
  drained write it had not yet settled.

Frames and RPC:
- handleFrame ignores JSON that is not an object; the frame `null` threw a
  NullPointerException onto the socket reader thread. A cursor that is not an
  integer (or an epoch that is not a string) no longer replaces the tracked one,
  and a pokeStart without a string id opens no buffer.
- A poke is applied to each shape whole or not at all: rows are decoded before
  the view is touched, and on a failure the view, checkpoint and epoch stay put
  and the shape's onError receives INVALID_FRAME. The bad row used to be skipped
  and the checkpoint advanced past it, so no resume would ever resend it.
- An RPC response whose body is not a JSON object raises ApiException coded
  INTERNAL rather than a parse, cast or null-pointer exception.

Session:
- identity is now set through identity(String) (read with identity()); the
  public field is gone. Changing it from a set value to a different one drops
  every subscription's resume cursor and epoch and empties every shape view,
  telling its onRows []. Callers assigning client.identity must call the setter.
- close() ends every open stream, so a consumer blocked in its loop returns.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(sdk-kotlin): settle replays alike and harden the frame path

Offline replay:
- One predicate for both paths. A coded error envelope is classified by its code
  alone; the single-call path also marked any coded 5xx transient from the HTTP
  status, so the same `INTERNAL` verdict re-queued a write flushed alone and
  rejected it in a batch. Only a reply with no envelope is classified by status.
- A 413 is PAYLOAD_TOO_LARGE whatever its body. The batch path read no status,
  so an edge's HTML 413 re-queued the chunk whole and every later flush sent the
  identical body into the identical refusal. It now splits on any 413, and a
  lone write still refused settles terminally with that code.
- A committed write whose result does not decode settles COMMITTED with a
  WIRE_DECODE_FAILED error and no value. The batch path removed the durable
  record and then decoded, so the codec exception escaped the demux: the
  committed write never settled and every later slot was lost with it. The
  single path rejected it. The outcome is now decided first, then the record
  removed, then the write settled; a bad slot never aborts the loop.
- A finally guard around the replay loop requeues, in order at the front, every
  drained write that was neither settled nor requeued when an unexpected
  exception (an Error from a consumer callback) left the loop.

RPC: a body that is not a JSON object (an HTML error page, a 200 `null` or `[]`)
threw the parser's IllegalArgumentException or a cast's exception out of
query/mutation/action. It now throws ApiException INTERNAL (PAYLOAD_TOO_LARGE for
a 413), transport-shaped for the replay. An undecodable success result throws
ApiException WIRE_DECODE_FAILED; the overlay of a committed submit is confirmed
first.

Frames:
- A poke decodes every row of a shape before touching its view. A bad row after
  a reset cleared the view, threw out of handleFrame and left it empty; the
  shape now keeps its view, checkpoint and epoch and its onError receives
  INVALID_FRAME, while other shapes in the poke still apply.
- A cursor that is not an integer no longer replaces the tracked one (a resume
  frame carrying "9" made the next resubscribe ask for sinceSeq "9"), and poke
  frames need a string pokeId/shapeId instead of keying by "null" or "7.0".

Session:
- Client.close() ends every open stream; a loop over one blocked forever.
- Changing `identity` from a set value to a different one evicts the previous
  session: query and shape resume cursors and epochs are dropped and every shape
  view is emptied, its callback told `[]`. `identity` is no longer a constructor
  `var`; it is a constructor parameter feeding a property with a setter.

Ten conformance cases cover these plus the empty-shard-key replay and the
printed auth token, which already held for this port.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(sdk-dart): settle replays whole and never crash a flush

A batch slot whose committed result the codec refused threw out of the slot
loop after its record was un-persisted. flush() runs unawaited from
setConnected and hydrate, so the throw was an unhandled async error that
terminated the process, and every later slot stayed drained and unsettled. On
the single-call path the same result was re-queued and retried forever. A
committed write with an undecodable result now settles committed (overlay
confirmed on its commit cursor, record removed after the decode decides the
outcome) carrying WIRE_DECODE_FAILED, which a direct call throws too. The
replay pass is guarded: an unexpected failure puts every drained write not yet
settled back on the queue, in order, and nothing escapes the flush.

One reply predicate serves the direct call, the lone replay, the whole-batch
reply and each slot. A coded envelope is judged by its code whatever the HTTP
status, so a coded 5xx is terminal on both paths instead of re-queued; a 413
without an envelope is PAYLOAD_TOO_LARGE, so a batch splits on a proxy's HTML
413 and a lone write refused that way settles terminally instead of re-queueing
forever. A body that is not a JSON object raises LunoraApiException coded
INTERNAL instead of a FormatException or a silent null result. An envelope's
data that does not decode no longer throws away the verdict.

Batch entries no longer send "shardKey": "" for an empty shard key, which routed
a write to a different Durable Object than the single-call path did.

A poke decodes every row of a shape before touching its view: a refused row
leaves the view, checkpoint and epoch as they were and reaches the shape's error
callback as INVALID_FRAME instead of escaping handleFrame with the view cleared.
A non-integer cursor or non-string epoch no longer replaces the resume
watermark. close() ends every open watch() stream. Changing the identity from a
set one drops every resume cursor and epoch and empties every shape view,
telling its callbacks [].

LunoraTransport.parseRpcResponse and LunoraClient.parseRpcResponse now take the
parsed body as Object? (null for a body that is not JSON).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* docs(sdks): record the replay, frame and session rules all ports share

protocol/README.md now states that a coded envelope is classified by its code
whatever the status, that any 413 splits a batch, that a committed result which
does not decode settles committed, that a 2xx body which is not an object is a
transport error, that a malformed frame never raises out of the handler, that a
poke with an undecodable row is refused whole, and that a server frame can be as
large as the platform's 32 MiB message limit. The sdks README updates the
replay-classification row it contradicted and records the identity eviction,
callback isolation, the python socket limits and the new conformance rows.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(client): keep a committed write's effects when its result is unreadable

A write whose result did not decode had still committed, but three paths treated
the decode error like any failure. The direct `mutation()` rolled its optimistic
layers back, and so did a queued write's awaiter after the replay had already
confirmed them, so the predicted value reverted to the pre-write one until the
next frame. `callMutator` threw before recording the watermark the shard had
just acknowledged, so the next mutator could derive a stale seq and have its
write swallowed as a replay. All three now keep what the commit established and
then report the decode error.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* test(protocol): pin auth holds, undecodable error data and poke gaps

replayClassification gains three refused credentials (held, not settled), an
envelope whose `data` does not decode (classified by its code), and a coded
WIRE_DECODE_FAILED from the server (a refusal, unlike a result the client failed
to decode). rpc.json gains the same undecodable `data` on the direct path. The
undecodable-row poke now reports WIRE_DECODE_FAILED, the reference's code, and is
followed by a poke whose baseCheckpoint no longer matches the view, which must
re-seed the shape; a contiguous poke must still apply.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(client): drop an error's undecodable data instead of throwing

reconstructError wire-decoded an envelope's `data` unguarded, so a coded error
whose `data` the codec refused surfaced as the codec's own codeless exception.
A replay read that as a transport failure and re-sent the write on every
reconnect, and inside a batch demux it abandoned every later slot. The data is
now dropped and the error keeps its code. The message of an undecodable result
also no longer claims every call committed: queries and actions raise it too.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* docs(sdks): record credential holds, poke gaps and undecodable error data

protocol/README.md now states that a refused credential holds a replayed write,
that an undecodable error `data` is dropped and the code still classifies, that
a server-sent WIRE_DECODE_FAILED is a refusal, and that every port re-seeds a
shape whose poke base no longer matches its view (the outstanding note saying
none did is gone). The sdks README row no longer implies the ports already had
the reference's whole rule.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(sdk-dart): hold refused credentials and re-seed gapped pokes

A replay refused with UNAUTHORIZED, TOKEN_EXPIRED or UNAUTHENTICATED settled the
write terminally. A write queued offline replays with the bearer the client held
when it went offline, which has often expired by reconnect, so the user's own
durable write was destroyed over a problem one token refresh fixes. These codes
now hold the write on the single-call path, batch slots and whole-batch replies
alike.

A poke was spliced onto a shape's view whatever checkpoint its diff was computed
against. After a refused reseed the server believes it delivered those rows, so
its next part was based on a later checkpoint and its row landed on the stale
view while the checkpoint advanced past rows the view never held. A part that is
not a reset and whose base checkpoint differs from the view's, or whose poke
epoch differs from the view's, now empties the view, clears its checkpoint and
epoch, tells its callbacks [], skips the ops and re-subscribes the shape cold on
the attached socket. A row the codec refuses in a poke is reported as
WIRE_DECODE_FAILED.

The README notes that batch replays by an earlier version sent "shardKey": ""
and landed in a Durable Object named "", which is not migrated.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(sdk-python): re-seed diverged pokes and hold refused credentials

A poke refused for an undecodable row left the view at its old checkpoint,
and the server's next poke, computed against the checkpoint it believed it had
delivered, was spliced on anyway: rows the refused reseed removed survived and
its new rows were lost for good. pokeEnd now compares each shape part's base
checkpoint (the part's, else its pokeStart's) and epoch with the view's; on a
mismatch that is not a reset it empties the view, clears checkpoint and epoch,
tells the callbacks [], skips the ops and sends a cold shape_subscribe. A
refused row now reports WIRE_DECODE_FAILED to the shape's error callbacks.

A replay refused with UNAUTHORIZED, TOKEN_EXPIRED or UNAUTHENTICATED settled
the write rejected, destroying a durable write over an expired bearer. These
codes now hold the write in the queue on the single-call and batch paths.

A stream() generator that was never iterated left its close hook registered
for the life of the client; the hook is now registered on first iteration. An
object key holding a lone surrogate raised UnicodeEncodeError while sorting
the stable key; it now sorts by its UTF-16 code unit.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(sdk-ruby): hold auth refusals and re-seed gapped pokes

Replay:
- UNAUTHORIZED, TOKEN_EXPIRED and UNAUTHENTICATED now re-queue on the single-call path, batch
  slots and whole-batch replies. A write queued offline replays with the bearer held when it went
  offline, which has often expired by reconnect; settling it destroyed the user's durable write
  over a problem one token refresh fixes.
- An error envelope whose data the codec refuses is still that coded error, raised with data nil.
  The codec error escaped instead: the single path re-queued the write at the head of the queue
  forever and the batch path raised out of the flush.
- A committed write whose result the client cannot decode is recognised by where the failure
  arose (Lunora::ResultDecodeError from the client's own result decode), not by the code string.
  A server answering WIRE_DECODE_FAILED in an envelope was settled committed; it is a refusal.

Shapes:
- A poke part whose base checkpoint (its own or the pokeStart's) differs from the view's
  checkpoint, or whose epoch differs from the view's, and that is not a reset, now drops the view,
  clears its checkpoint and epoch, tells the callback [], skips the ops and sends a cold
  shape_subscribe. The ops were spliced onto the stale view, so rows from a refused poke were
  lost for good.
- A poke refused for an undecodable row reports WIRE_DECODE_FAILED instead of INVALID_FRAME.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(sdk-go): re-seed gapped shapes and hold refused credentials

A refused poke left the view at its old checkpoint while the server believed the rows were
delivered, and the next poke's diff was spliced onto that stale view. applyPoke now compares each
part's baseCheckpoint (else its pokeStart's) and the pokeStart's epoch with the view's own; on a
mismatch that is not a reset it empties the view, clears its checkpoint and epoch, tells its
callback [], skips the ops and sends a cold shape_subscribe. The refused-row error code is now
WIRE_DECODE_FAILED.

UNAUTHORIZED, TOKEN_EXPIRED and UNAUTHENTICATED now hold a replayed write (re-queued) on the
single-call path, batch slots and whole-batch replies: a write queued offline replays with the
bearer it was queued under, and settling it over an expired token destroyed it.

An error envelope whose data does not decode escaped as a bare codec error, which a replay then
treated as a transport failure and re-sent forever. The data is now dropped and the envelope
classified by its code.

A committed-but-undecodable result was recognised by comparing the WIRE_DECODE_FAILED code, so
the same code sent by a server (a refusal) settled the write committed. APIError now carries an
unexported marker set only by the client's own result decode.

A flush recorded a settled write in its report only after the settle callbacks ran, so a panic in
OnCommit let the flush guard re-queue a write that had committed and been un-persisted. Every
settle now records the write first.

Behaviour changes: the refused-poke error code changes from INVALID_FRAME to WIRE_DECODE_FAILED,
and the three credential codes no longer settle a replayed write rejected.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(sdk-java): re-seed gapped pokes and hold auth-refused replays

- A poke part whose base checkpoint (its own, else its pokeStart's) is not the checkpoint the
  shape view is at, or whose epoch differs from the view's, is no longer spliced on. Unless it is
  a reset, the view is emptied and its onRows told [], its checkpoint and epoch are cleared, and
  a cold shape_subscribe goes out at once. Without it the poke after a refused one applied on top
  of a view that never held the refused rows, losing them for good.
- A shape poke refused for an undecodable row now reports WIRE_DECODE_FAILED; data-frame decode
  errors keep INVALID_FRAME.
- UNAUTHORIZED, TOKEN_EXPIRED and UNAUTHENTICATED re-queue a replayed write on the single-call
  path, batch slots and whole-batch replies alike: they refuse the credential, not the write,
  and a token refresh fixes them.
- An error envelope whose data the codec refuses is still that coded error with the data dropped,
  on the direct call and on every replay path; the codec exception no longer escapes.

A server-sent WIRE_DECODE_FAILED envelope stays a refusal: only the client's own result decode
raises the committed-but-undecodable error, which is a distinct exception type.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(sdk-rust): re-seed a shape on a poke gap and hold auth refusals

A poke refused for an undecodable row left the view at its old checkpoint, but
the server believes it delivered those rows: the next poke, based on the newer
checkpoint, was spliced onto the stale view, losing the refused rows for good.
Each shape's part now carries its base checkpoint (its own, else the
pokeStart's), and a non-reset part whose base or epoch no longer matches the
view empties the view, clears its checkpoint and epoch, tells on_rows [], skips
the ops and sends a cold shape_subscribe at once. The refused-row poke now
reports WIRE_DECODE_FAILED on the shape's error callback.

A replay refused with UNAUTHORIZED, TOKEN_EXPIRED or UNAUTHENTICATED settled the
write terminally, destroying a durable write over an expired token; those codes
now hold the write on the single-call path, batch slots and whole-batch replies.

An error envelope whose `data` the codec refused became an uncoded codec error:
a direct call raised it instead of the coded error, and a replay classified the
write by it rather than by its code. The undecodable data is now dropped and the
envelope keeps its code.

An online submit whose committed write returned an undecodable result failed
with a codec error after confirming the overlay. It now returns the committed
outcome with a Null value and the coded WIRE_DECODE_FAILED on the new
MutationOutcome::error, as the replay's settled event reports it.
* **sdks:** MutationOutcome gains a public `error` field, and the shape
error code for a refused poke row is WIRE_DECODE_FAILED instead of INVALID_FRAME.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(sdk-swift): re-seed diverged pokes and hold refused credentials

A shape poke whose part was computed against a checkpoint the view is not at was spliced onto
the stale view. After a refused poke the server believes it delivered those rows, so the next
part lost them for good. Each shape's base (the part's baseCheckpoint, else the pokeStart's) and
the poke's epoch are now compared with the shape's: on a mismatch that is not a reset the view
is emptied, its checkpoint and epoch cleared, onRows told [], and a cold shape_subscribe sent.
A refused poke now reports WIRE_DECODE_FAILED to the shape.

UNAUTHORIZED, TOKEN_EXPIRED and UNAUTHENTICATED settled a queued write terminally, destroying it
over a credential one refresh fixes. They now hold the write on the single-call and batch paths.

A WireMap key or WireSet member was compared by its interpolated String, which repairs a lone
surrogate to U+FFFD, so "\ud800", "\ud801" and "�" collapsed into one. They are compared
by UTF-16 unit now. A [String: Any] cannot hold object keys that differ only that way, so the
reader refuses such an object instead of silently merging its members.

The README tells hosts to serialize outbound frames with Wire.stableStringify.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(sdk-kotlin): re-seed a gapped shape and hold refused credentials

A poke part is now checked against the checkpoint the view is actually at. Its
base is the part's `baseCheckpoint`, else the pokeStart's; when the view has a
checkpoint that differs from it, or the poke's epoch differs from the view's, and
the part is not a reset, the shape drops its rows, checkpoint and epoch, tells
onRows `[]`, skips the ops and sends a cold shape_subscribe through the attached
socket. Without it a poke refused for an undecodable row was silently overtaken:
the next poke, based on a checkpoint the view never reached, spliced its rows onto
the stale view and the refused rows never came again. A view with no checkpoint
yet is not a gap.

A shape refusing a poke for an undecodable row now reports WIRE_DECODE_FAILED,
the code a frame that cannot be decoded carries elsewhere; data-frame decode
errors are unchanged.

A replay refused with UNAUTHORIZED, TOKEN_EXPIRED or UNAUTHENTICATED holds the
write, on the single-call path, batch slots and whole-batch replies alike. A write
queued offline replays with the bearer held when it went offline, which has often
expired by reconnect; settling it destroyed the user's durable write over a
problem one token refresh fixes.

An error envelope whose `data` the codec refuses is still that coded error, with
the data dropped. The single-call parser let the codec exception escape instead,
so a coded verdict read as a codec failure and a coded SHARD_UNAVAILABLE was
rejected rather than re-queued. One helper now builds the error for every
envelope a call, a batch slot or a whole batch carries.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(sdk-java): print a client as its deployment only

Client inherited Object.toString(), so keeping the bearer token out of a printed
client held only by accident: a field-dumping override added later would leak
it with nothing failing. toString() now names the deployment URL and nothing
else, and the redaction case pins the exact output.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* style(sdk-python): import unittest.mock one way in the replay tests

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

### Bug Fixes

* **sdks:** one replay predicate, safe frames and session eviction ([#847](https://github.com/anolilab/lunora/issues/847)) ([e7f22ee](https://github.com/anolilab/lunora/commit/e7f22eef938926a644cd69bacab8820beb27a7d3)), closes [Float#to_s](https://github.com/anolilab/Float/issues/to_s) [#v](https://github.com/anolilab/lunora/issues/v)

## @lunora/client [1.0.0-alpha.141](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.140...@lunora/client@1.0.0-alpha.141) (2026-09-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.44
* **@lunora/do:** upgraded to 1.0.0-alpha.171
* **@lunora/runtime:** upgraded to 1.0.0-alpha.151
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.91

## @lunora/client [1.0.0-alpha.140](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.139...@lunora/client@1.0.0-alpha.140) (2026-09-26)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.170
* **@lunora/runtime:** upgraded to 1.0.0-alpha.150
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.90

## @lunora/client [1.0.0-alpha.139](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.138...@lunora/client@1.0.0-alpha.139) (2026-09-26)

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


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.43
* **@lunora/do:** upgraded to 1.0.0-alpha.169
* **@lunora/runtime:** upgraded to 1.0.0-alpha.149
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.89

## @lunora/client [1.0.0-alpha.138](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.137...@lunora/client@1.0.0-alpha.138) (2026-09-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.42
* **@lunora/do:** upgraded to 1.0.0-alpha.168
* **@lunora/runtime:** upgraded to 1.0.0-alpha.148
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.88

## @lunora/client [1.0.0-alpha.137](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.136...@lunora/client@1.0.0-alpha.137) (2026-09-26)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.147

## @lunora/client [1.0.0-alpha.136](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.135...@lunora/client@1.0.0-alpha.136) (2026-09-25)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.166
* **@lunora/runtime:** upgraded to 1.0.0-alpha.146
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.87

## @lunora/client [1.0.0-alpha.135](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.134...@lunora/client@1.0.0-alpha.135) (2026-09-25)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.165
* **@lunora/runtime:** upgraded to 1.0.0-alpha.145
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.86

## @lunora/client [1.0.0-alpha.134](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.133...@lunora/client@1.0.0-alpha.134) (2026-09-25)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.164
* **@lunora/runtime:** upgraded to 1.0.0-alpha.144
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.85

## @lunora/client [1.0.0-alpha.133](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.132...@lunora/client@1.0.0-alpha.133) (2026-09-25)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.163
* **@lunora/runtime:** upgraded to 1.0.0-alpha.143
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.84

## @lunora/client [1.0.0-alpha.132](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.131...@lunora/client@1.0.0-alpha.132) (2026-09-25)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.162
* **@lunora/runtime:** upgraded to 1.0.0-alpha.142
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.83

## @lunora/client [1.0.0-alpha.131](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.130...@lunora/client@1.0.0-alpha.131) (2026-09-25)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.161
* **@lunora/runtime:** upgraded to 1.0.0-alpha.141
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.82

## @lunora/client [1.0.0-alpha.130](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.129...@lunora/client@1.0.0-alpha.130) (2026-09-25)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.160
* **@lunora/runtime:** upgraded to 1.0.0-alpha.140
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.81

## @lunora/client [1.0.0-alpha.129](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.128...@lunora/client@1.0.0-alpha.129) (2026-09-25)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.159
* **@lunora/runtime:** upgraded to 1.0.0-alpha.139
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.80

## @lunora/client [1.0.0-alpha.128](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.127...@lunora/client@1.0.0-alpha.128) (2026-09-24)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.41
* **@lunora/do:** upgraded to 1.0.0-alpha.158
* **@lunora/runtime:** upgraded to 1.0.0-alpha.138
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.79

## @lunora/client [1.0.0-alpha.127](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.126...@lunora/client@1.0.0-alpha.127) (2026-09-24)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.137

## @lunora/client [1.0.0-alpha.126](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.125...@lunora/client@1.0.0-alpha.126) (2026-09-24)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.40
* **@lunora/do:** upgraded to 1.0.0-alpha.157
* **@lunora/runtime:** upgraded to 1.0.0-alpha.136
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.78

## @lunora/client [1.0.0-alpha.125](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.124...@lunora/client@1.0.0-alpha.125) (2026-09-23)

### Bug Fixes

* **client:** pace the reconnect resubscribe burst ([#802](https://github.com/anolilab/lunora/issues/802)) ([e99aa76](https://github.com/anolilab/lunora/commit/e99aa76f191c03ac5b8c23abaeab8e32fb3079ff)), closes [#796](https://github.com/anolilab/lunora/issues/796)

## @lunora/client [1.0.0-alpha.124](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.123...@lunora/client@1.0.0-alpha.124) (2026-09-23)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.156
* **@lunora/runtime:** upgraded to 1.0.0-alpha.135
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.77

## @lunora/client [1.0.0-alpha.123](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.122...@lunora/client@1.0.0-alpha.123) (2026-09-23)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.155
* **@lunora/runtime:** upgraded to 1.0.0-alpha.134

## @lunora/client [1.0.0-alpha.122](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.121...@lunora/client@1.0.0-alpha.122) (2026-09-23)

### ⚠ BREAKING CHANGES

* **client:** `LunoraClient` gains `expectIdentityResolution()`, and a client
that resolves an identity caches no reads and replays no queued writes until a
`/get-session` actually answers — previously only while one was in flight.


Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

Co-authored-by: Claude Opus 5 <noreply@anthropic.com>

### security

* **client:** close the identity gates outside the session probe ([#787](https://github.com/anolilab/lunora/issues/787)) ([e176653](https://github.com/anolilab/lunora/commit/e1766531497eeb9d097259ff3c315f924ebd0cca))

## @lunora/client [1.0.0-alpha.121](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.120...@lunora/client@1.0.0-alpha.121) (2026-09-23)

### Bug Fixes

* **runtime:** restore the documented admin exemption on the WS upgrade, and 404 an unknown storage bucket ([#779](https://github.com/anolilab/lunora/issues/779)) ([b354595](https://github.com/anolilab/lunora/commit/b35459560b5606db18571fc9e9c822cbbdfe1eb8))
* **sdks:** keep a cancelled subscription, and retry an unreadable batch slot ([#783](https://github.com/anolilab/lunora/issues/783)) ([4253052](https://github.com/anolilab/lunora/commit/42530522ca4e0437d488ce31b11778089226a81d))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.154
* **@lunora/runtime:** upgraded to 1.0.0-alpha.133

## @lunora/client [1.0.0-alpha.120](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.119...@lunora/client@1.0.0-alpha.120) (2026-09-23)

### Bug Fixes

* **client:** classify a non-object error slot as transport ([#780](https://github.com/anolilab/lunora/issues/780)) ([f48c841](https://github.com/anolilab/lunora/commit/f48c841493e9b1773303ffb20b1181e1adf39f03))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.153

## @lunora/client [1.0.0-alpha.119](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.118...@lunora/client@1.0.0-alpha.119) (2026-09-22)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.152
* **@lunora/runtime:** upgraded to 1.0.0-alpha.132
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.76

## @lunora/client [1.0.0-alpha.118](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.117...@lunora/client@1.0.0-alpha.118) (2026-09-22)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.151
* **@lunora/runtime:** upgraded to 1.0.0-alpha.131

## @lunora/client [1.0.0-alpha.117](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.116...@lunora/client@1.0.0-alpha.117) (2026-09-22)

### Bug Fixes

* **client:** drop the phantom subscription table override, and gate the auth docs on status ([#773](https://github.com/anolilab/lunora/issues/773)) ([d720130](https://github.com/anolilab/lunora/commit/d720130b33db4fbe31c5161c546fb291dcd952f4))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.150
* **@lunora/runtime:** upgraded to 1.0.0-alpha.130
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.75

## @lunora/client [1.0.0-alpha.116](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.115...@lunora/client@1.0.0-alpha.116) (2026-09-22)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.129

## @lunora/client [1.0.0-alpha.115](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.114...@lunora/client@1.0.0-alpha.115) (2026-09-22)

### ⚠ BREAKING CHANGES

* **client:** `AuthStatus` starts at `"loading"` rather than
`"unauthenticated"` and the first resolve always performs one `/get-session`
round trip; a client with no identity resolved caches no reads while that
request is outstanding.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* fix(client): break the probe-drain re-flush loop

`releaseSessionProbe` re-flushed every offline queue whenever a `/get-session`
round trip settled and anything was still queued. `drainOfflineQueue` answers a
hold caused by a sticky subject awaiting re-confirmation by probing
`getCurrentUser()` itself, so the two fed each other: drain probes, the probe's
`finally` re-flushes, the flush drains, the drain probes again. Hundreds of
round trips with not a millisecond of clock passing, until the heap gave out —
`__tests__/offline-queue-liveness.test.ts` and
`__tests__/offline-queue-ordering.test.ts` both ran out of memory, and the
backoff the first of those pins (at most 15 probes across five minutes) was gone
with them.

The re-flush exists for one hold only: a write the unresolved-identity gate is
holding because the fingerprint is `null` and a resolve may be about to name a
subject. That hold has no other exit — nothing else fires when a probe answers
"no session" or fails to answer at all. The sticky-subject hold is a different
case with a retry policy of its own (`noteHeldRetryDelay`, 1s doubling to a 60s
ceiling), and it requires an established subject, so its fingerprint is always
`subj:<id>`.

Testing the fingerprint for `null` therefore selects exactly the hold the probe
owns, and makes the cycle unreachable rather than merely unlikely: the drain
branch that starts a probe cannot be entered by a flush this guard admits.

Both liveness files pass again, including under a 400 MB heap cap, and the
identity gates are untouched — the held-then-flushed case still drains with no
reconnect, and the cross-user replay, read-cache and socket gates still refuse a
`null` fingerprint while a resolve is in flight.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* test(react): pin the auth gates to the resolved contract

Three cases still asserted that a client holding no bearer token is signed out
without asking the server — `Unauthenticated` on the first synchronous render,
and `getCurrentUser` never called at all. That is the behaviour the identity
store no longer has, and deliberately: a cookie session carries no token here,
so "no token" answers nothing about who is signed in, and treating it as an
answer is what left the identity fingerprint null for every user of every cookie
app.

Rewritten against what the gates actually promise now:

- With no token the loading gate holds until the server answers, then settles to
  `Unauthenticated` — reached by asking rather than by assuming.
- `useAuth` issues exactly one identity resolve with no token held, and settles
  the user anon on a "no session" answer.
- The sign-in transition seeds its user after that first resolve has settled, so
  it still exercises unauthenticated → loading → authenticated instead of being
  answered by the initial probe.

Each of the first two fails if the store's first resolve short-circuits on a null
token again, which is the regression they exist to catch.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* test(client): pin the remaining adapter gates to the resolved contract

The same stale assertion the React gates carried — that holding no bearer token
is itself the answer "signed out" — also sat in the Svelte, Angular, Solid and
Solid 2 suites. All five adapters read one identity store, so all five changed
together when its first resolve stopped short-circuiting on a null token.

- Svelte and Angular asserted `isLoading === false` synchronously with no token
  held. They now assert the gate loads first and settles signed out only once
  the server has answered.
- Both Solid suites seeded a user and then expected the signed-out gate, which
  only held while the resolve was skipped. They now seed nothing, so the "no
  session" answer is what puts the gate there.

Vue needed no change; its equivalent case already awaited the resolve.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

### security

* **client:** resolve cookie sessions so identity gates arm ([#767](https://github.com/anolilab/lunora/issues/767)) ([2c39a0c](https://github.com/anolilab/lunora/commit/2c39a0c2b507dee721474b72ad3ca4d88ff48f6e))

## @lunora/client [1.0.0-alpha.114](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.113...@lunora/client@1.0.0-alpha.114) (2026-09-21)

### Bug Fixes

* **client:** carry the composing baseline through every replay path ([#764](https://github.com/anolilab/lunora/issues/764)) ([279c577](https://github.com/anolilab/lunora/commit/279c577067dc1debe9c8a5d7455588200758734d))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.149
* **@lunora/runtime:** upgraded to 1.0.0-alpha.128

## @lunora/client [1.0.0-alpha.113](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.112...@lunora/client@1.0.0-alpha.113) (2026-09-21)

### Features

* **client:** poll live queries over HTTP when the socket will not open ([#760](https://github.com/anolilab/lunora/issues/760)) ([69c1469](https://github.com/anolilab/lunora/commit/69c1469e2e0aee906556f7743e84b42057d628d0))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.148
* **@lunora/runtime:** upgraded to 1.0.0-alpha.127
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.74

## @lunora/client [1.0.0-alpha.112](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.111...@lunora/client@1.0.0-alpha.112) (2026-09-19)

### Features

* **server:** authorize whisper topics with an onWhisper hook ([#755](https://github.com/anolilab/lunora/issues/755)) ([e72c1b6](https://github.com/anolilab/lunora/commit/e72c1b60d6cc82f14c8c0b892c6f92a0e3aba93c))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.147

## @lunora/client [1.0.0-alpha.111](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.110...@lunora/client@1.0.0-alpha.111) (2026-09-19)

### Features

* **server:** drop a stale patch instead of clobbering a newer edit ([#762](https://github.com/anolilab/lunora/issues/762)) ([7641eea](https://github.com/anolilab/lunora/commit/7641eea6a4e3e4ea7588baa0ba4479f03778599f))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.146
* **@lunora/runtime:** upgraded to 1.0.0-alpha.126
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.73

## @lunora/client [1.0.0-alpha.110](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.109...@lunora/client@1.0.0-alpha.110) (2026-09-13)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.145
* **@lunora/runtime:** upgraded to 1.0.0-alpha.125

## @lunora/client [1.0.0-alpha.109](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.108...@lunora/client@1.0.0-alpha.109) (2026-09-13)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.39
* **@lunora/do:** upgraded to 1.0.0-alpha.144
* **@lunora/runtime:** upgraded to 1.0.0-alpha.124
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.72

## @lunora/client [1.0.0-alpha.108](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.107...@lunora/client@1.0.0-alpha.108) (2026-09-13)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.38
* **@lunora/do:** upgraded to 1.0.0-alpha.143
* **@lunora/runtime:** upgraded to 1.0.0-alpha.123
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.71

## @lunora/client [1.0.0-alpha.107](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.106...@lunora/client@1.0.0-alpha.107) (2026-09-13)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.37
* **@lunora/do:** upgraded to 1.0.0-alpha.142
* **@lunora/runtime:** upgraded to 1.0.0-alpha.122
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.70

## @lunora/client [1.0.0-alpha.106](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.105...@lunora/client@1.0.0-alpha.106) (2026-09-12)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.141
* **@lunora/runtime:** upgraded to 1.0.0-alpha.121
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.69

## @lunora/client [1.0.0-alpha.105](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.104...@lunora/client@1.0.0-alpha.105) (2026-09-12)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.140
* **@lunora/runtime:** upgraded to 1.0.0-alpha.120
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.68

## @lunora/client [1.0.0-alpha.104](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.103...@lunora/client@1.0.0-alpha.104) (2026-09-12)

### Bug Fixes

* **client:** queue a live write behind a held one ([#722](https://github.com/anolilab/lunora/issues/722)) ([e65db87](https://github.com/anolilab/lunora/commit/e65db8761c61e582fd3d271e4232c9fb5ce83776))
* **client:** retry an offline queue held for identity ([#731](https://github.com/anolilab/lunora/issues/731)) ([2d3bb2a](https://github.com/anolilab/lunora/commit/2d3bb2acd3c9caa378087332411bb97f3318d375))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.138
* **@lunora/runtime:** upgraded to 1.0.0-alpha.119
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.66

## @lunora/client [1.0.0-alpha.103](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.102...@lunora/client@1.0.0-alpha.103) (2026-09-12)

### Tests

* fail suites that can register zero cases ([#712](https://github.com/anolilab/lunora/issues/712)) ([eca1eaa](https://github.com/anolilab/lunora/commit/eca1eaad82fb9bb9c3aead43af135a9a488bb268))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.137
* **@lunora/runtime:** upgraded to 1.0.0-alpha.118
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.65

## @lunora/client [1.0.0-alpha.102](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.101...@lunora/client@1.0.0-alpha.102) (2026-09-12)

### Bug Fixes

* **client:** align the cookie-seed case with the identity contract ([#737](https://github.com/anolilab/lunora/issues/737)) ([021baa8](https://github.com/anolilab/lunora/commit/021baa80816790ae921e5cc4b23f77639585df1b))
* **client:** separate an unreachable session from no session ([#723](https://github.com/anolilab/lunora/issues/723)) ([c4a540b](https://github.com/anolilab/lunora/commit/c4a540b5aab79d58f3c4863651f729a0a1564856))

### Documentation

* correct stale symbol names in comments ([#701](https://github.com/anolilab/lunora/issues/701)) ([64536f9](https://github.com/anolilab/lunora/commit/64536f9f8f89c4286ae95635a8c5fe20ef5816db))


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.117

## @lunora/client [1.0.0-alpha.101](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.100...@lunora/client@1.0.0-alpha.101) (2026-09-12)

### ⚠ BREAKING CHANGES

* **client:** `OutboxMutation` gains an optional `onRejected`. A sink that
ignores it behaves exactly as before; one that owns replay should invoke it on a
permanent rejection or optimistic values outlive rejected writes.


Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

Co-authored-by: Claude Opus 5 <noreply@anthropic.com>

### Bug Fixes

* **client:** re-seed the read cache after a remount ([#720](https://github.com/anolilab/lunora/issues/720)) ([a7a0a53](https://github.com/anolilab/lunora/commit/a7a0a53945bc787d175b7ca627d9542698bfa78c))
* **client:** roll back an outbox write's optimistic patch ([#717](https://github.com/anolilab/lunora/issues/717)) ([c8c2fe5](https://github.com/anolilab/lunora/commit/c8c2fe55f9833f15532b9f843c6f47d9549606ce))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.36
* **@lunora/do:** upgraded to 1.0.0-alpha.136
* **@lunora/runtime:** upgraded to 1.0.0-alpha.116
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.64

## @lunora/client [1.0.0-alpha.100](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.99...@lunora/client@1.0.0-alpha.100) (2026-09-12)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.135
* **@lunora/runtime:** upgraded to 1.0.0-alpha.115

## @lunora/client [1.0.0-alpha.99](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.98...@lunora/client@1.0.0-alpha.99) (2026-09-11)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.134
* **@lunora/runtime:** upgraded to 1.0.0-alpha.114

## @lunora/client [1.0.0-alpha.98](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.97...@lunora/client@1.0.0-alpha.98) (2026-09-11)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.133
* **@lunora/runtime:** upgraded to 1.0.0-alpha.113

## @lunora/client [1.0.0-alpha.97](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.96...@lunora/client@1.0.0-alpha.97) (2026-09-10)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.132
* **@lunora/runtime:** upgraded to 1.0.0-alpha.112
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.63

## @lunora/client [1.0.0-alpha.96](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.95...@lunora/client@1.0.0-alpha.96) (2026-09-10)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.131
* **@lunora/runtime:** upgraded to 1.0.0-alpha.111

## @lunora/client [1.0.0-alpha.95](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.94...@lunora/client@1.0.0-alpha.95) (2026-09-08)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.130
* **@lunora/runtime:** upgraded to 1.0.0-alpha.110

## @lunora/client [1.0.0-alpha.94](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.93...@lunora/client@1.0.0-alpha.94) (2026-09-08)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.129
* **@lunora/runtime:** upgraded to 1.0.0-alpha.109

## @lunora/client [1.0.0-alpha.93](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.92...@lunora/client@1.0.0-alpha.93) (2026-09-08)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.128
* **@lunora/runtime:** upgraded to 1.0.0-alpha.108

## @lunora/client [1.0.0-alpha.92](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.91...@lunora/client@1.0.0-alpha.92) (2026-09-08)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.127
* **@lunora/runtime:** upgraded to 1.0.0-alpha.107
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.62

## @lunora/client [1.0.0-alpha.91](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.90...@lunora/client@1.0.0-alpha.91) (2026-09-08)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.126
* **@lunora/runtime:** upgraded to 1.0.0-alpha.106

## @lunora/client [1.0.0-alpha.90](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.89...@lunora/client@1.0.0-alpha.90) (2026-09-08)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.125
* **@lunora/runtime:** upgraded to 1.0.0-alpha.105

## @lunora/client [1.0.0-alpha.89](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.88...@lunora/client@1.0.0-alpha.89) (2026-09-07)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.124
* **@lunora/runtime:** upgraded to 1.0.0-alpha.104

## @lunora/client [1.0.0-alpha.88](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.87...@lunora/client@1.0.0-alpha.88) (2026-09-07)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.123
* **@lunora/runtime:** upgraded to 1.0.0-alpha.103
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.61

## @lunora/client [1.0.0-alpha.87](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.86...@lunora/client@1.0.0-alpha.87) (2026-09-07)

### Bug Fixes

* **do,shard-engine,runtime,client:** repair four core-path defects ([#649](https://github.com/anolilab/lunora/issues/649)) ([6fb9990](https://github.com/anolilab/lunora/commit/6fb99906617ed2811020d5d2ddeda16b312f8e03))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.35
* **@lunora/do:** upgraded to 1.0.0-alpha.122
* **@lunora/runtime:** upgraded to 1.0.0-alpha.102
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.60

## @lunora/client [1.0.0-alpha.86](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.85...@lunora/client@1.0.0-alpha.86) (2026-09-07)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.101

## @lunora/client [1.0.0-alpha.85](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.84...@lunora/client@1.0.0-alpha.85) (2026-09-06)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.100

## @lunora/client [1.0.0-alpha.84](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.83...@lunora/client@1.0.0-alpha.84) (2026-09-06)

### Bug Fixes

* **client,workflow,testing:** stop losing wire-decode failures ([#644](https://github.com/anolilab/lunora/issues/644)) ([9be24dd](https://github.com/anolilab/lunora/commit/9be24dd665af62e524375eda6ecdcb9d6f1a3572))


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.99

## @lunora/client [1.0.0-alpha.83](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.82...@lunora/client@1.0.0-alpha.83) (2026-09-06)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.98

## @lunora/client [1.0.0-alpha.82](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.81...@lunora/client@1.0.0-alpha.82) (2026-09-06)

### ⚠ BREAKING CHANGES

* **dispatch,scheduler:** `ctx.run(...)` now resolves the function's return value instead of the raw
`{ result }` envelope. A caller that compensated by reading `.result` must drop that unwrap.

The existing mocks all answered a bare `{ ok: 1 }`, which is exactly why this shipped green; they
now answer a realistic `{ result: encodeWire(value) }` envelope, plus a bigint/bytes/Date/NaN
round-trip in both directions.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(runtime): decode a scheduled workflow's args before create({ params })

Review of the wire-bracketing change caught a regression the change itself
introduced. `ctx.scheduler.runAt` now stores `encodeWire(args)` in one envelope
that both dispatch targets share, but only one of them decoded it: a function
target's args are decoded by the shard, while a workflow target never reaches the
shard — `handleSchedulerDispatch` hands them straight to `create({ params })`.

So `runAt(when, workflows.foo, { total: 5n })` started an instance whose
`event.payload.total` was `["$lunora.wire$", "bigint", "5"]`. Before the encode
landed it threw on `JSON.stringify` instead, which is wrong but loud; this turned
it into a silent corruption, which is worse.

The workflow branch now decodes, so the two targets are symmetric. The docblock on
the encode named only the shard's decode and now names both, because a reader
checking whether the round trip closes would have concluded from it that it did.

The regression test drives the workflow branch with a `Date` and a bigint past
float range and asserts what `create()` receives; it fails against the un-decoded
version and passes with it.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(runtime): bracket the httpAction scheduler on the same wire as the shard

`ctx.scheduler` on an httpAction context and `@lunora/scheduler`'s
`createScheduler` write to and read from the SAME SchedulerDO records, but only
the shard-side one encoded on write and decoded on `list()`/`get()`. So
`ctx.scheduler.runAt(t, internal.billing.settle, { amount: 1234n })` from a
webhook threw outright (`JSON.stringify` refuses a bigint), and a record
scheduled from a shard read back through the httpAction's `get()` as the tagged
`["$lunora.wire$","bigint","1234"]` tuple while `ctx.db.system.query
("_scheduled_functions")` on the same record answered `1234n`. Both surfaces now
encode on write and decode on read.

`get()` also returned the DO's `{ record }` envelope rather than the record, and
`{}` rather than `null` for an id that matched nothing — both breaking its
declared `Record<string, unknown> | null` and diverging from
`createScheduler.get()`. It unwraps now.

The admin proxy behind the studio's scheduled-jobs and dead-letter panels keeps
forwarding records verbatim, deliberately: it re-serializes with
`JSON.stringify`, which throws on the very bigint the encode exists to carry, so
decoding on the way through would turn any such job into a 500. `@lunora/client`
decodes at the consumer instead (`listScheduledJobs`, `listDeadJobs`, and the
`subscribeScheduledJobs` live push, which the proxy could never have covered).

Reject a dispatch response body that is not a `{ result }` envelope. `typeof []
=== "object"`, so a 200 body of `[1,2,3]` — or one with no `result` key — slipped
the object guard and resolved `decodeWire(undefined)`, i.e. `undefined`, as "the
function returned nothing". A genuine `undefined` return is emitted as
`{"result":["$lunora.wire$","undefined"]}` with the key always present, so
requiring it costs nothing.

Route all four call-envelope producers through one
`encodeArgsOrThrow(label, path, args)` in `shared/wire-codec.ts`. `encodeWire`
throws on any non-plain object; three of the four sites dropped the labelled
error the fourth had, so a bad argument left a bare unattributable `TypeError`
from `ctx.run` / `ctx.scheduler.runAt` / `pool.enqueue` — useless on a scheduled
job debugged from a log line.
* **dispatch,scheduler:** `encodeWire` rejects any non-plain object INCLUDING one with a
working `toJSON()`, which `JSON.stringify` honoured. So
`ctx.scheduler.runAfter(60_000, internal.billing.charge, { amount: new
Decimal("9.99") })` — which serialised before — now throws at schedule time.
Loud rather than silently wrong; pass a plain value instead.

The same wire-bracketing rationale had been restated five times across three
files (~25 comment lines against ~15 of code), which is how the scheduler
docblock came to be wrong without anyone noticing. One canonical note now lives
at the dispatch runner's encode; the rest point at it.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(workflow): decode a scheduled workflow's params where the handler reads them

Review caught that the earlier fix put the decode on the wrong side of the seam.
Workflow `params` are JSON-serialised by Cloudflare into durable storage, so
decoding before `create({ params })` fails creation outright on a `bigint` and
silently flattens a `Date` back to a string — the wire form was the only shape
that could survive that hop intact.

The dispatch branch now passes the encoded args through untouched, and
`createRunContext` decodes at `params`, which is the first point that can hand a
handler real `bigint`/`Date`/bytes values. `decodeWire` is identity on pure JSON,
so a directly created or spawned instance is unaffected.

Both sides are pinned. The runtime test asserts the boundary still carries the
wire form — decoding there is what breaks creation — and the workflow test
asserts the handler receives the decoded values; it fails against the raw payload.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ
* **protocol,sdks:** the codec refuses four decode inputs it used to accept — a non-canonical
base64 `bytes` payload, a non-string `error` name or message, and, in the ports, a
non-absolute `url` href.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* test(protocol): pin the absolute-href floor against a bare colon check

The three `url-href-*` rejections were `"not a url"`, `""` and `"//example.com/x"`,
and the one accepted case was `"https://example.com/"`. All four are satisfied by
`href.includes(":")`, so a port hand-rolling exactly that passed the suite while
accepting `":x"`, `"1http:x"` and `"é:x"` — the fixtures documented an
intention rather than pinning a floor.

Add those three as rejections, plus `a+b-c.1:x` as an accepted case so the
counterweight holds too: a port cannot satisfy the new rejections by narrowing to
an alphanumeric-only scheme, since `+`, `-` and `.` are legal per RFC 3986. The
reference agrees on all four via `new URL`.

Verified by poisoning: moving `":x"` into `cases[]` fails all eight suites, and
the corrected fixture passes all eight — so every port genuinely reads and
enforces these, rather than three of them generating a subtest per entry while
the rest quietly loop over a stale copy.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* refactor(sdks): drop the Rust decoder's unreachable whitespace strip

The canonicity compare added with the base64 rule tests the ORIGINAL `text`
against a re-encode, so the leading whitespace filter could not change any
outcome: a payload wrapped across lines decodes to bytes whose re-encode carries
no newline, and the compare rejects it. The reference rejects it too
(`bytes-base64-newline` is in `rejected[]`), which is what the rule decided.

The comment above it still claimed the opposite — "that leniency IS the
reference's" — a stale line inside a docblock whose surrounding text had already
been updated.

The padding loop next to it is NOT dead and now says so: an `=` reaching the
alphabet match returns `None`, so without that loop no correctly padded payload
decodes at all. Verified by deleting it — `conformance_manifest_is_covered`
fails immediately.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* test(sdks): assert the round trip on the wire bytes

The conformance suites compared `canonical(roundTripped) == canonical(expected)`, and
`canonical` routes through `stableStringify`, which spells every number the ECMAScript way. A
port that puts `1.0` on the wire where the reference puts `1` therefore compared EQUAL — the
comparison normalises away the very difference it exists to measure. One port shipped exactly
that: every date went out as `1700000000000.0` under a green suite.

Two suites had grown their own answer to this and six had none. All eight now spell one rule:
`wireText`, defined beside `canonical` as the serializer that port's own transport puts on the
socket, asserted immediately after it. Removing rust's integral narrowing turns rust red on 1
wire-text line with `round-trip` still green; removing dart's turns 17 red, all of them
wire-text. In go, java and kotlin the second line cannot currently fail independently — go
defines `canonical` in terms of `wireText`, and the JVM parsers map every JSON number to
`Double` so both sides of the comparison move together — but it is the shape a ninth port
copies, and a change to either parser makes it live. sdks/README.md records which serializer
each port uses and this measurement.

Adds `number-past-exact-integer-range` (`1e20`), the first fixture case in `(2^53, 1e21)` —
which is where every port's integer-narrowing bound sits, and where nothing reached before.
Raising dart's bound to the 1e21 its comment claimed corrupts the value outright:
`(1e20).toInt()` saturates at 9223372036854775807, and the new case catches it on both lines.
That comment stated the wrong bound (exponent form starts at 1e21, not 2^53); it now states the
real one, the residual trailing `.0` on `(2^53, 1e21)`, and why closing it would mean a ninth
number formatter. What a fixture cannot pin is recorded under "Deliberately unpinned, and why":
`wireText` compares a port against its own parse, never against the reference's bytes, which no
fixture can carry without also pinning whitespace and key order.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(protocol): coerce the error labels on encode

`decodeWire` now refuses a non-string in an error frame's `name` or `message` slot, type-checked
like every other slot. `encodeWire` kept writing both verbatim, so the codec could emit a frame
its own decoder rejects — and a decoder throw on a subscription frame kills the subscription
rather than surfacing the error. Both slots are writable and neither is type-checked by the
platform: `error.message = { a: 1 }` leaves `typeof` as `"object"`, and the old decoder tolerated
that only by accident, because `new Error(5)` ToString-coerces.

Coerced at encode in the three implementations whose labels can hold a non-string — the
reference, python and ruby. The other six declare them as `String` and cannot express the shape.

A fixture cannot pin this: `cases[]` and `rejected[]` carry wire VALUES, and the input here is a
language-native error object. Each of the three gets a test instead, asserting the frame's slots
are strings and that the frame this codec emits is one its own decoder accepts.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(client): cast at the assignment so the label-coercion test compiles

`Error["message"]` is `string`, so `Error & { message: unknown }` intersects
back to `string` and the non-string assignment the test exists to make would
not type-check. Cast at the assignment site instead.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

### Bug Fixes

* **dispatch,scheduler:** wire-bracket ctx.run so it returns the value, not the envelope ([#615](https://github.com/anolilab/lunora/issues/615)) ([404264a](https://github.com/anolilab/lunora/commit/404264a805812b080a8298ff33e10c70e224ca2f))
* **protocol,sdks:** pin the wire slots nine codecs answered differently ([#620](https://github.com/anolilab/lunora/issues/620)) ([e07cdd2](https://github.com/anolilab/lunora/commit/e07cdd2ed7895a7751aa9bf9a1b73a3040cb84f4))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.33
* **@lunora/do:** upgraded to 1.0.0-alpha.121
* **@lunora/runtime:** upgraded to 1.0.0-alpha.97
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.58

## @lunora/client [1.0.0-alpha.81](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.80...@lunora/client@1.0.0-alpha.81) (2026-09-05)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.120
* **@lunora/runtime:** upgraded to 1.0.0-alpha.96
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.57

## @lunora/client [1.0.0-alpha.80](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.79...@lunora/client@1.0.0-alpha.80) (2026-09-05)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.119
* **@lunora/runtime:** upgraded to 1.0.0-alpha.95

## @lunora/client [1.0.0-alpha.79](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.78...@lunora/client@1.0.0-alpha.79) (2026-09-05)

### Bug Fixes

* **client,react:** encode SSR payloads and stop three surfaces silently blanking ([#607](https://github.com/anolilab/lunora/issues/607)) ([a17366a](https://github.com/anolilab/lunora/commit/a17366a43ca0ea2a69f05912d68a678a0450c270))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.32
* **@lunora/do:** upgraded to 1.0.0-alpha.118
* **@lunora/runtime:** upgraded to 1.0.0-alpha.94
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.56

## @lunora/client [1.0.0-alpha.78](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.77...@lunora/client@1.0.0-alpha.78) (2026-09-05)

### Features

* **auth:** put sign-up invitations on the admin plane and in the studio ([#598](https://github.com/anolilab/lunora/issues/598)) ([4e5a38c](https://github.com/anolilab/lunora/commit/4e5a38cb48e5122c682c96dc1bc1c889d1604603)), closes [#602](https://github.com/anolilab/lunora/issues/602)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.93

## @lunora/client [1.0.0-alpha.77](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.76...@lunora/client@1.0.0-alpha.77) (2026-09-04)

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

## @lunora/client [1.0.0-alpha.76](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.75...@lunora/client@1.0.0-alpha.76) (2026-09-04)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.92

## @lunora/client [1.0.0-alpha.75](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.74...@lunora/client@1.0.0-alpha.75) (2026-09-04)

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
* **@lunora/do:** upgraded to 1.0.0-alpha.117
* **@lunora/runtime:** upgraded to 1.0.0-alpha.91
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.55

## @lunora/client [1.0.0-alpha.74](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.73...@lunora/client@1.0.0-alpha.74) (2026-09-03)

### ⚠ BREAKING CHANGES

* writes already sitting in a durable outbox carry no identity stamp and are
dropped on the next drain instead of replayed.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(db): report the reserved outbox handler's drop instead of swallowing it

The per-collection replay handler wraps its NonRetriableError and reports it on
`onWriteRejected`; the reserved `__lunora_outbox__` handler threw bare. A write
dropped there rolled the optimistic row back with no UI signal — the exact
failure that option was added to prevent, on the one path that already had the
identity guard. Reports the identity drop and a server-coded replay rejection
alike, because reporting only the first would leave the handler with the same
half-guarded shape it is being fixed for.

Also validates `rollout.gracePeriodSeconds` in `defineContainer`, which reached
wrangler's `rollout_active_grace_period` unchecked while its sibling
`stepPercentage` was validated; a fractional or negative value became a
deploy-time failure far from the line that caused it. Only the shape is
asserted — 0 is meaningful and no upper bound is sourced.

And corrects a `collection-options.ts` docblock that stated the inverse of the
code: it justified lazy resolution by an identity switch "retiring" the derived
registry, but a switch rewinds each registry in place precisely so captures stay
valid. The real replacement case is a client teardown.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* docs(container): cite the platform ceiling the readiness budget sits on

`READINESS_TIMEOUT_MS` is 30s, which is exactly Cloudflare's documented timeout
for a `blockConcurrencyWhile` callback — "if this timeout is exceeded, the
Durable Object will be reset" — and `armHardTimeout`'s three storage round-trips
run ahead of it. While that wait sat inside the gate the reset won the race, so
the `LunoraError` naming the failing check, port and budget was unreachable on
the one path it exists for. The same page calls blocking that gate on I/O an
anti-pattern, which a `readyOn` probe is.

Records the source at the constant so the number is not re-derived by assumption
and the wait is not moved back inside the gate.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(db): hold a replayed write when no identity is established yet

The identity gate compared the stamped identity against `currentIdentity()` with
a bare `!==`. That destroys the queuing user's own offline writes on every
reload: `startOfflineExecutor` replays from its own constructor, before the app
has resolved its session and called `setAuthToken`, so `currentIdentity()` is
still null while the replay runs. A `NonRetriableError` there is terminal — the
executor removes the entry from durable storage — so an offline write made
before a reload was deleted rather than sent.

The property being protected is "never replay as a DIFFERENT user". A null
current identity is no user at all, so there is nobody to impersonate and the
write must be held. The verdict now belongs to the client
(`replayIdentityVerdict`): a mismatch is terminal, an unknown identity throws a
retriable error and the write waits. It also routes through the existing
token-hash check, so a subject that resolves after the token no longer looks
like a different user. Both replay handlers share it, which closes the same bare
comparison in the reserved `__lunora_outbox__` handler.

Also gates request proxying on the `readyOn` probes. The base commits the
healthy state inside its start gate, before the probes run, so `containerFetch`
skipped startup entirely and proxied to a container that never reported ready;
`afterContainerStart` is now single-flight and `containerFetch` awaits it.

Reads the last-login cookie after mount in all six auth-ui ports, so the first
client render matches the server instead of producing markup the server could
not have produced, and gates the email and magic-link badges on
`plugins.lastLoginMethod` the way the social buttons already were. Hardens the
cookie read against a malformed percent-escape, which threw `URIError` during
render.
* `db.actions.*` transactions persist `{ identity, shardKey }`
metadata. A write queued by an older build carries no stamp and is held rather
than replayed under an unverified identity.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(container): clear the readiness gate when a run stops

The single-flight gate added for concurrent starts outlived the run it belonged
to. After `onStop` — including the `onActivityExpired` path, which stops the
container — a restart found the settled promise and returned early, so the new
run skipped both `armHardTimeout` and the `readyOn` probes: the restarted app
was proxied to before it reported ready, and its hard timeout was never re-armed.

Cleared when the run ends rather than at the top of a start, so single-flight
still holds within a run. Resetting per start would let two concurrent starters
each build a gate and each arm a schedule stamped with the same generation,
which is the race the single-flight was added to close.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

### Bug Fixes

* close 15 audit findings across the db outbox, container DO and adapters ([#589](https://github.com/anolilab/lunora/issues/589)) ([57080c6](https://github.com/anolilab/lunora/commit/57080c65698170d60403f1ca7731a9009661f1fc))

## @lunora/client [1.0.0-alpha.73](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.72...@lunora/client@1.0.0-alpha.73) (2026-09-03)

### Bug Fixes

* audit rounds 14-16 ([#586](https://github.com/anolilab/lunora/issues/586)) ([6a09b74](https://github.com/anolilab/lunora/commit/6a09b746cfc9fb36f451c208b7a1c3eac16e56f4))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.116
* **@lunora/runtime:** upgraded to 1.0.0-alpha.90
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.54

## @lunora/client [1.0.0-alpha.72](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.71...@lunora/client@1.0.0-alpha.72) (2026-09-03)

### ⚠ BREAKING CHANGES

* 34 public API changes across mail, storage, payment, replica,
studio, workflow, agent, codegen, cli and the shard runtime. The full list is in

### Bug Fixes

* audit rounds 7-11 ([#579](https://github.com/anolilab/lunora/issues/579)) ([224a42a](https://github.com/anolilab/lunora/commit/224a42a741f524e0110da55917c79fd08c90a885))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.30
* **@lunora/do:** upgraded to 1.0.0-alpha.115
* **@lunora/runtime:** upgraded to 1.0.0-alpha.89
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.53

## @lunora/client [1.0.0-alpha.71](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.70...@lunora/client@1.0.0-alpha.71) (2026-09-02)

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
* **@lunora/do:** upgraded to 1.0.0-alpha.114
* **@lunora/runtime:** upgraded to 1.0.0-alpha.88
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.52

## @lunora/client [1.0.0-alpha.70](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.69...@lunora/client@1.0.0-alpha.70) (2026-09-01)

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


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.28
* **@lunora/do:** upgraded to 1.0.0-alpha.113
* **@lunora/runtime:** upgraded to 1.0.0-alpha.87
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.51

## @lunora/client [1.0.0-alpha.69](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.68...@lunora/client@1.0.0-alpha.69) (2026-09-01)

### ⚠ BREAKING CHANGES

* **shard-engine:** close round-3 audit findings across the data path, guards, mirrors and tests (#541)

### Bug Fixes

* **shard-engine:** close round-3 audit findings across the data path, guards, mirrors and tests ([#541](https://github.com/anolilab/lunora/issues/541)) ([dfc2d4d](https://github.com/anolilab/lunora/commit/dfc2d4d07bf8f67214122dc7f14d83a9b1533d07))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.112
* **@lunora/runtime:** upgraded to 1.0.0-alpha.86
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.50

## @lunora/client [1.0.0-alpha.68](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.67...@lunora/client@1.0.0-alpha.68) (2026-09-01)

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
* **@lunora/do:** upgraded to 1.0.0-alpha.111
* **@lunora/runtime:** upgraded to 1.0.0-alpha.85
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.49

## @lunora/client [1.0.0-alpha.67](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.66...@lunora/client@1.0.0-alpha.67) (2026-08-31)

### Bug Fixes

* close the silent-success class across all 55 packages ([#536](https://github.com/anolilab/lunora/issues/536)) ([dad6b74](https://github.com/anolilab/lunora/commit/dad6b74b79dd336b13f0b922a6ab32d3345c9657))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.110
* **@lunora/runtime:** upgraded to 1.0.0-alpha.84
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.48

## @lunora/client [1.0.0-alpha.66](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.65...@lunora/client@1.0.0-alpha.66) (2026-08-30)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.83

## @lunora/client [1.0.0-alpha.65](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.64...@lunora/client@1.0.0-alpha.65) (2026-08-30)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.82

## @lunora/client [1.0.0-alpha.64](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.63...@lunora/client@1.0.0-alpha.64) (2026-08-29)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.81

## @lunora/client [1.0.0-alpha.63](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.62...@lunora/client@1.0.0-alpha.63) (2026-08-29)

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
* **@lunora/do:** upgraded to 1.0.0-alpha.109
* **@lunora/runtime:** upgraded to 1.0.0-alpha.80
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.47

## @lunora/client [1.0.0-alpha.62](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.61...@lunora/client@1.0.0-alpha.62) (2026-08-28)

### Bug Fixes

* **client,codegen,sql-store:** address four review findings ([#524](https://github.com/anolilab/lunora/issues/524)) ([0a97170](https://github.com/anolilab/lunora/commit/0a971705b4b5dea84564acd8f44dd77b81b39040))

## @lunora/client [1.0.0-alpha.61](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.60...@lunora/client@1.0.0-alpha.61) (2026-08-28)

### Bug Fixes

* close nine copied-helper divergences across eight packages ([#522](https://github.com/anolilab/lunora/issues/522)) ([a2455bb](https://github.com/anolilab/lunora/commit/a2455bb0f58b9873633504c3f1e9bfeb44a5870e))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.25
* **@lunora/do:** upgraded to 1.0.0-alpha.108
* **@lunora/runtime:** upgraded to 1.0.0-alpha.79
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.46

## @lunora/client [1.0.0-alpha.60](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.59...@lunora/client@1.0.0-alpha.60) (2026-08-26)

### Performance Improvements

* **client:** encode stable cache keys without the throwaway arrays ([#494](https://github.com/anolilab/lunora/issues/494)) ([8c8b343](https://github.com/anolilab/lunora/commit/8c8b3438671886dd5bfb4de5dc6508f651530831))

## @lunora/client [1.0.0-alpha.59](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.58...@lunora/client@1.0.0-alpha.59) (2026-08-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.24
* **@lunora/do:** upgraded to 1.0.0-alpha.100
* **@lunora/runtime:** upgraded to 1.0.0-alpha.75
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.39

## @lunora/client [1.0.0-alpha.58](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.57...@lunora/client@1.0.0-alpha.58) (2026-08-26)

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
* **@lunora/do:** upgraded to 1.0.0-alpha.99
* **@lunora/runtime:** upgraded to 1.0.0-alpha.74
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.38

## @lunora/client [1.0.0-alpha.57](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.56...@lunora/client@1.0.0-alpha.57) (2026-08-25)

### Bug Fixes

* **shard-engine:** stamp stream generations ([#462](https://github.com/anolilab/lunora/issues/462)) ([b67de3c](https://github.com/anolilab/lunora/commit/b67de3c27d473aa7094bc4629b40db4af92070ad))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.96
* **@lunora/runtime:** upgraded to 1.0.0-alpha.71
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.35

## @lunora/client [1.0.0-alpha.56](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.55...@lunora/client@1.0.0-alpha.56) (2026-08-23)

### Features

* **server:** close all four Convex primitive gaps — _commitSeq, untracked runQuery, .memory() + onShardInit, onQueryChange reactors ([#469](https://github.com/anolilab/lunora/issues/469)) ([75b0187](https://github.com/anolilab/lunora/commit/75b01872c06ae32f0174d2cc8385e78e373d9693))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.93
* **@lunora/runtime:** upgraded to 1.0.0-alpha.69
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.34

## @lunora/client [1.0.0-alpha.55](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.54...@lunora/client@1.0.0-alpha.55) (2026-08-23)

### Bug Fixes

* **client:** keep durable caches lossless ([#440](https://github.com/anolilab/lunora/issues/440)) ([ba18c62](https://github.com/anolilab/lunora/commit/ba18c62c0f00333e0ae7384c18c4dcbff2caba20))

### Build System

* migrate to @cloudflare/vitest-plugin v1 ([#470](https://github.com/anolilab/lunora/issues/470)) ([05c4937](https://github.com/anolilab/lunora/commit/05c49371c30d65907eec8719f27a117f9bcaaefc))

## @lunora/client [1.0.0-alpha.54](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.53...%40lunora%2Fclient%401.0.0-alpha.54) (2026-08-18)

## @lunora/client [1.0.0-alpha.53](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.52...%40lunora%2Fclient%401.0.0-alpha.53) (2026-08-18)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.90
* **@lunora/runtime:** upgraded to 1.0.0-alpha.67
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.31

## @lunora/client [1.0.0-alpha.52](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.51...%40lunora%2Fclient%401.0.0-alpha.52) (2026-08-18)

## @lunora/client [1.0.0-alpha.51](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.50...%40lunora%2Fclient%401.0.0-alpha.51) (2026-08-14)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.22
* **@lunora/do:** upgraded to 1.0.0-alpha.86
* **@lunora/runtime:** upgraded to 1.0.0-alpha.63
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.28

## @lunora/client [1.0.0-alpha.50](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.49...%40lunora%2Fclient%401.0.0-alpha.50) (2026-08-12)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.85

## @lunora/client [1.0.0-alpha.49](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.48...%40lunora%2Fclient%401.0.0-alpha.49) (2026-08-11)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.84
* **@lunora/runtime:** upgraded to 1.0.0-alpha.62
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.27

## @lunora/client [1.0.0-alpha.48](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.47...%40lunora%2Fclient%401.0.0-alpha.48) (2026-08-11)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.83
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.26

## @lunora/client [1.0.0-alpha.47](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.46...%40lunora%2Fclient%401.0.0-alpha.47) (2026-08-11)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.21
* **@lunora/do:** upgraded to 1.0.0-alpha.82
* **@lunora/runtime:** upgraded to 1.0.0-alpha.61

## @lunora/client [1.0.0-alpha.46](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.45...%40lunora%2Fclient%401.0.0-alpha.46) (2026-08-10)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.80
* **@lunora/runtime:** upgraded to 1.0.0-alpha.60

## @lunora/client [1.0.0-alpha.45](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.44...%40lunora%2Fclient%401.0.0-alpha.45) (2026-08-09)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.18
* **@lunora/do:** upgraded to 1.0.0-alpha.79
* **@lunora/runtime:** upgraded to 1.0.0-alpha.59

## @lunora/client [1.0.0-alpha.44](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.43...%40lunora%2Fclient%401.0.0-alpha.44) (2026-08-09)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.17
* **@lunora/do:** upgraded to 1.0.0-alpha.76
* **@lunora/runtime:** upgraded to 1.0.0-alpha.58

## @lunora/client [1.0.0-alpha.43](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.42...%40lunora%2Fclient%401.0.0-alpha.43) (2026-08-07)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.72
* **@lunora/runtime:** upgraded to 1.0.0-alpha.56

## @lunora/client [1.0.0-alpha.42](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.41...%40lunora%2Fclient%401.0.0-alpha.42) (2026-08-07)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.16
* **@lunora/do:** upgraded to 1.0.0-alpha.71
* **@lunora/runtime:** upgraded to 1.0.0-alpha.55

## @lunora/client [1.0.0-alpha.41](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.40...%40lunora%2Fclient%401.0.0-alpha.41) (2026-08-07)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.15
* **@lunora/do:** upgraded to 1.0.0-alpha.70
* **@lunora/runtime:** upgraded to 1.0.0-alpha.54

## @lunora/client [1.0.0-alpha.40](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.39...%40lunora%2Fclient%401.0.0-alpha.40) (2026-08-04)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.14
* **@lunora/do:** upgraded to 1.0.0-alpha.68
* **@lunora/runtime:** upgraded to 1.0.0-alpha.53

## @lunora/client [1.0.0-alpha.39](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.38...%40lunora%2Fclient%401.0.0-alpha.39) (2026-08-04)

## @lunora/client [1.0.0-alpha.38](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.37...%40lunora%2Fclient%401.0.0-alpha.38) (2026-08-04)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.13
* **@lunora/do:** upgraded to 1.0.0-alpha.67
* **@lunora/runtime:** upgraded to 1.0.0-alpha.52

## @lunora/client [1.0.0-alpha.37](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.36...%40lunora%2Fclient%401.0.0-alpha.37) (2026-08-03)

## @lunora/client [1.0.0-alpha.36](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.35...%40lunora%2Fclient%401.0.0-alpha.36) (2026-08-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.62
* **@lunora/runtime:** upgraded to 1.0.0-alpha.50

## @lunora/client [1.0.0-alpha.35](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.34...%40lunora%2Fclient%401.0.0-alpha.35) (2026-07-31)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.61
* **@lunora/runtime:** upgraded to 1.0.0-alpha.49

## @lunora/client [1.0.0-alpha.34](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.33...%40lunora%2Fclient%401.0.0-alpha.34) (2026-07-31)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.10
* **@lunora/do:** upgraded to 1.0.0-alpha.60
* **@lunora/runtime:** upgraded to 1.0.0-alpha.48

## @lunora/client [1.0.0-alpha.33](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.32...%40lunora%2Fclient%401.0.0-alpha.33) (2026-07-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.58
* **@lunora/runtime:** upgraded to 1.0.0-alpha.46

## @lunora/client [1.0.0-alpha.32](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.31...%40lunora%2Fclient%401.0.0-alpha.32) (2026-07-28)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.9
* **@lunora/do:** upgraded to 1.0.0-alpha.53
* **@lunora/runtime:** upgraded to 1.0.0-alpha.44

## @lunora/client [1.0.0-alpha.31](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.30...%40lunora%2Fclient%401.0.0-alpha.31) (2026-07-26)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.48
* **@lunora/runtime:** upgraded to 1.0.0-alpha.40

## @lunora/client [1.0.0-alpha.30](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.29...%40lunora%2Fclient%401.0.0-alpha.30) (2026-07-25)

## @lunora/client [1.0.0-alpha.29](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.28...%40lunora%2Fclient%401.0.0-alpha.29) (2026-07-25)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.45
* **@lunora/runtime:** upgraded to 1.0.0-alpha.38

## @lunora/client [1.0.0-alpha.28](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.27...%40lunora%2Fclient%401.0.0-alpha.28) (2026-07-25)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.8
* **@lunora/do:** upgraded to 1.0.0-alpha.44
* **@lunora/runtime:** upgraded to 1.0.0-alpha.37

## @lunora/client [1.0.0-alpha.27](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.26...%40lunora%2Fclient%401.0.0-alpha.27) (2026-07-23)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.35

## @lunora/client [1.0.0-alpha.26](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.25...%40lunora%2Fclient%401.0.0-alpha.26) (2026-07-21)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.32

## @lunora/client [1.0.0-alpha.25](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.24...%40lunora%2Fclient%401.0.0-alpha.25) (2026-07-20)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.6
* **@lunora/do:** upgraded to 1.0.0-alpha.34
* **@lunora/runtime:** upgraded to 1.0.0-alpha.29

## @lunora/client [1.0.0-alpha.24](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.23...%40lunora%2Fclient%401.0.0-alpha.24) (2026-07-19)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.33

## @lunora/client [1.0.0-alpha.23](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.22...%40lunora%2Fclient%401.0.0-alpha.23) (2026-07-17)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.5
* **@lunora/do:** upgraded to 1.0.0-alpha.31
* **@lunora/runtime:** upgraded to 1.0.0-alpha.28

## @lunora/client [1.0.0-alpha.22](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.21...%40lunora%2Fclient%401.0.0-alpha.22) (2026-07-13)

## @lunora/client [1.0.0-alpha.21](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.20...%40lunora%2Fclient%401.0.0-alpha.21) (2026-07-11)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.4
* **@lunora/do:** upgraded to 1.0.0-alpha.27
* **@lunora/runtime:** upgraded to 1.0.0-alpha.24

## @lunora/client [1.0.0-alpha.20](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.19...%40lunora%2Fclient%401.0.0-alpha.20) (2026-07-08)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.3
* **@lunora/do:** upgraded to 1.0.0-alpha.26
* **@lunora/runtime:** upgraded to 1.0.0-alpha.22

## @lunora/client [1.0.0-alpha.19](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.18...%40lunora%2Fclient%401.0.0-alpha.19) (2026-07-04)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.2
* **@lunora/do:** upgraded to 1.0.0-alpha.24
* **@lunora/runtime:** upgraded to 1.0.0-alpha.20

## @lunora/client [1.0.0-alpha.18](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.17...%40lunora%2Fclient%401.0.0-alpha.18) (2026-07-04)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.19

## @lunora/client [1.0.0-alpha.17](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.16...%40lunora%2Fclient%401.0.0-alpha.17) (2026-07-03)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.1
* **@lunora/do:** upgraded to 1.0.0-alpha.22
* **@lunora/runtime:** upgraded to 1.0.0-alpha.17

## @lunora/client [1.0.0-alpha.16](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.15...%40lunora%2Fclient%401.0.0-alpha.16) (2026-07-03)

## @lunora/client [1.0.0-alpha.15](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.14...%40lunora%2Fclient%401.0.0-alpha.15) (2026-07-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.19
* **@lunora/runtime:** upgraded to 1.0.0-alpha.15

## @lunora/client [1.0.0-alpha.14](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.13...%40lunora%2Fclient%401.0.0-alpha.14) (2026-07-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.18
* **@lunora/runtime:** upgraded to 1.0.0-alpha.14

## @lunora/client [1.0.0-alpha.13](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.12...%40lunora%2Fclient%401.0.0-alpha.13) (2026-07-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.16
* **@lunora/runtime:** upgraded to 1.0.0-alpha.12

## @lunora/client [1.0.0-alpha.12](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.11...%40lunora%2Fclient%401.0.0-alpha.12) (2026-07-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.15
* **@lunora/runtime:** upgraded to 1.0.0-alpha.11

## @lunora/client [1.0.0-alpha.11](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.10...%40lunora%2Fclient%401.0.0-alpha.11) (2026-07-01)

## @lunora/client [1.0.0-alpha.10](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.9...%40lunora%2Fclient%401.0.0-alpha.10) (2026-06-30)

## @lunora/client [1.0.0-alpha.9](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.8...%40lunora%2Fclient%401.0.0-alpha.9) (2026-06-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.13

## @lunora/client [1.0.0-alpha.8](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.7...%40lunora%2Fclient%401.0.0-alpha.8) (2026-06-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.12

## @lunora/client [1.0.0-alpha.7](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.6...%40lunora%2Fclient%401.0.0-alpha.7) (2026-06-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.11

## @lunora/client [1.0.0-alpha.6](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.5...%40lunora%2Fclient%401.0.0-alpha.6) (2026-06-30)

## @lunora/client [1.0.0-alpha.5](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.4...%40lunora%2Fclient%401.0.0-alpha.5) (2026-06-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.9
* **@lunora/runtime:** upgraded to 1.0.0-alpha.8

## @lunora/client [1.0.0-alpha.4](https://github.com/anolilab/lunora/compare/%40lunora%2Fclient%401.0.0-alpha.3...%40lunora%2Fclient%401.0.0-alpha.4) (2026-06-29)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.7

## @lunora/client [1.0.0-alpha.3](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.2...@lunora/client@1.0.0-alpha.3) (2026-06-27)

### Features

* **queue:** add queues, pipelines, secrets bindings + studio queues page ([#30](https://github.com/anolilab/lunora/issues/30)) ([131460c](https://github.com/anolilab/lunora/commit/131460c5826f2ef600fa0ef81248ede91835dd0c)), closes [#29](https://github.com/anolilab/lunora/issues/29) [#31](https://github.com/anolilab/lunora/issues/31) [visulima#714](https://github.com/visulima/visulima/issues/714)

### Miscellaneous Chores

* update our og pacakge image ([63e6811](https://github.com/anolilab/lunora/commit/63e6811e2dfb94bc2cc38c05292b527e884660b5))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.6
* **@lunora/runtime:** upgraded to 1.0.0-alpha.5

## @lunora/client [1.0.0-alpha.2](https://github.com/anolilab/lunora/compare/@lunora/client@1.0.0-alpha.1...@lunora/client@1.0.0-alpha.2) (2026-06-24)

### Features

* **r2sql:** typed R2 SQL client with window functions, DISTINCT and set ops ([#26](https://github.com/anolilab/lunora/issues/26)) ([fe9546b](https://github.com/anolilab/lunora/commit/fe9546bb3473875d47939bf93e6fbb81084a07aa))

### Miscellaneous Chores

* **deps:** wire fallow into every package ([896a81d](https://github.com/anolilab/lunora/commit/896a81d39a064293234bba3b734cde1036e81a67))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.4

## @lunora/client 1.0.0-alpha.1 (2026-06-21)

### Features

* publish all packages publicly for the initial alpha release ([91781b4](https://github.com/anolilab/lunora/commit/91781b485bf7a9891805c6851fe393de5f87ef40))

### Miscellaneous Chores

* lunora start ([786b573](https://github.com/anolilab/lunora/commit/786b5735d986bca4df64ccf642273a085bf7d574))
* normalize package.json key order ([d7a25f0](https://github.com/anolilab/lunora/commit/d7a25f00e0f665dd113ad17e98081b9bd69a1989))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.1
* **@lunora/runtime:** upgraded to 1.0.0-alpha.1
