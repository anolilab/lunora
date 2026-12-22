## @lunora/testing [1.0.0-alpha.351](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.350...@lunora/testing@1.0.0-alpha.351) (2026-12-22)

- release every package

## @lunora/testing [1.0.0-alpha.350](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.349...@lunora/testing@1.0.0-alpha.350) (2026-12-22)

- feat(server): let a service call prove which app is calling (#2063)

## @lunora/testing [1.0.0-alpha.349](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.348...@lunora/testing@1.0.0-alpha.349) (2026-12-20)

- feat(shard-engine)!: derive mask index fields from the writer's schema (#1980)

## @lunora/testing [1.0.0-alpha.348](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.347...@lunora/testing@1.0.0-alpha.348) (2026-12-16)

- feat(server): add typed application events (#1898)

## @lunora/testing [1.0.0-alpha.347](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.346...@lunora/testing@1.0.0-alpha.347) (2026-12-15)

- fix(runtime): skip jurisdiction pin in local dev (#1889)

## @lunora/testing [1.0.0-alpha.346](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.345...@lunora/testing@1.0.0-alpha.346) (2026-12-06)

- fix(server): judge write policies on the row the store writes (#1865)

## @lunora/testing [1.0.0-alpha.345](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.344...@lunora/testing@1.0.0-alpha.345) (2026-12-06)

- fix(values)!: type a write by what a v.from schema accepts (#1862)

## @lunora/testing [1.0.0-alpha.344](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.343...@lunora/testing@1.0.0-alpha.344) (2026-12-01)

- Updated dependency @lunora/wire@1.0.0-alpha.7

## @lunora/testing [1.0.0-alpha.343](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.342...@lunora/testing@1.0.0-alpha.343) (2026-11-27)

- fix(scheduler)!: scope a fixed dedupKey by user and function (#1722)

## @lunora/testing [1.0.0-alpha.342](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.341...@lunora/testing@1.0.0-alpha.342) (2026-11-23)

- fix: keep migrate generate from overwriting, make presence follow room changes (#1643)

## @lunora/testing [1.0.0-alpha.341](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.340...@lunora/testing@1.0.0-alpha.341) (2026-11-23)

- fix(scheduler): run a job scheduled under an id that already fired (#1652)

## @lunora/testing [1.0.0-alpha.340](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.339...@lunora/testing@1.0.0-alpha.340) (2026-11-23)

- security(server)!: close two row-level-security gaps on shapes and relations (#1637)

## @lunora/testing [1.0.0-alpha.339](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.338...@lunora/testing@1.0.0-alpha.339) (2026-11-22)

- Republish with the internal dependency ranges the release commit declares. These tarballs were packed from the manifest read before the version step, so they shipped older floors (an existing lockfile could keep a sibling that lacks what the code imports) and some exact pins such as `@lunora/platform@1.0.0-alpha.80` (installs hold a second copy). The release tool now publishes the versioned manifest (#1666).

## @lunora/testing [1.0.0-alpha.338](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.337...@lunora/testing@1.0.0-alpha.338) (2026-11-18)

- Updated dependency @lunora/platform@1.0.0-alpha.81
- Updated dependency @lunora/bindings@1.0.0-alpha.152
- Updated dependency @lunora/queue@1.0.0-alpha.144

## @lunora/testing [1.0.0-alpha.337](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.336...@lunora/testing@1.0.0-alpha.337) (2026-11-14)

- fix(testing): wire-round-trip lunoraTest results like production (#1532)

## @lunora/testing [1.0.0-alpha.336](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.335...@lunora/testing@1.0.0-alpha.336) (2026-11-14)

- fix(testing): run a scheduled job's composed calls on the virtual clock (#1531)

## @lunora/testing [1.0.0-alpha.335](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.334...@lunora/testing@1.0.0-alpha.335) (2026-11-05)

- Updated dependency @lunora/mail@1.0.0-alpha.139

## @lunora/testing [1.0.0-alpha.334](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.333...@lunora/testing@1.0.0-alpha.334) (2026-11-04)

- Updated dependency @lunora/notify@1.0.0-alpha.111

## @lunora/testing [1.0.0-alpha.333](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.332...@lunora/testing@1.0.0-alpha.333) (2026-11-04)

- Release 1.0.0-alpha.333. Commit a2f1851 set this version and it was never published, so it is released from HEAD.

## @lunora/testing [1.0.0-alpha.332](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.331...@lunora/testing@1.0.0-alpha.332) (2026-11-03)

### Build System

* **typecheck:** check lint:types with tsrs instead of tsc ([#1450](https://github.com/anolilab/lunora/issues/1450)) ([34dab36](https://github.com/anolilab/lunora/commit/34dab36db2d19fdfa95dcedf470994fa660002b4))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.280
* **@lunora/server:** upgraded to 1.0.0-alpha.267
* **@lunora/observability:** upgraded to 1.0.0-alpha.200
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.196
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.186

## @lunora/testing [1.0.0-alpha.331](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.330...@lunora/testing@1.0.0-alpha.331) (2026-11-03)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.279
* **@lunora/bindings:** upgraded to 1.0.0-alpha.151
* **@lunora/platform:** upgraded to 1.0.0-alpha.80
* **@lunora/queue:** upgraded to 1.0.0-alpha.143
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.168
* **@lunora/server:** upgraded to 1.0.0-alpha.266
* **@lunora/observability:** upgraded to 1.0.0-alpha.199
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.195
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.185

## @lunora/testing [1.0.0-alpha.330](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.329...@lunora/testing@1.0.0-alpha.330) (2026-11-03)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.278

## @lunora/testing [1.0.0-alpha.329](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.328...@lunora/testing@1.0.0-alpha.329) (2026-11-02)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.277

## @lunora/testing [1.0.0-alpha.328](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.327...@lunora/testing@1.0.0-alpha.328) (2026-11-02)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.275
* **@lunora/bindings:** upgraded to 1.0.0-alpha.149
* **@lunora/errors:** upgraded to 1.0.0-alpha.84
* **@lunora/mail:** upgraded to 1.0.0-alpha.137
* **@lunora/notify:** upgraded to 1.0.0-alpha.109
* **@lunora/queue:** upgraded to 1.0.0-alpha.141
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.166
* **@lunora/server:** upgraded to 1.0.0-alpha.264
* **@lunora/observability:** upgraded to 1.0.0-alpha.197
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.194
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.183

## @lunora/testing [1.0.0-alpha.327](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.326...@lunora/testing@1.0.0-alpha.327) (2026-11-02)

### Features

* **scheduler:** add retry.forever and an outbox admin surface ([#1378](https://github.com/anolilab/lunora/issues/1378)) ([b83a9ea](https://github.com/anolilab/lunora/commit/b83a9eacccb29b90981f4b55c30066ef4636e2a2))
* **shard-engine,do:** read-byte cap, near-limit and unawaited-work warnings, scheduler lag ([#1398](https://github.com/anolilab/lunora/issues/1398)) ([19a42b8](https://github.com/anolilab/lunora/commit/19a42b8c9adf9ecf99b85eab27ceb954a2310687))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.274
* **@lunora/bindings:** upgraded to 1.0.0-alpha.148
* **@lunora/errors:** upgraded to 1.0.0-alpha.83
* **@lunora/mail:** upgraded to 1.0.0-alpha.136
* **@lunora/notify:** upgraded to 1.0.0-alpha.108
* **@lunora/platform:** upgraded to 1.0.0-alpha.78
* **@lunora/queue:** upgraded to 1.0.0-alpha.140
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.165
* **@lunora/server:** upgraded to 1.0.0-alpha.263
* **@lunora/observability:** upgraded to 1.0.0-alpha.196
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.193
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.182

## @lunora/testing [1.0.0-alpha.326](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.325...@lunora/testing@1.0.0-alpha.326) (2026-11-02)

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

* **@lunora/agent:** upgraded to 1.0.0-alpha.273
* **@lunora/bindings:** upgraded to 1.0.0-alpha.147
* **@lunora/errors:** upgraded to 1.0.0-alpha.82
* **@lunora/mail:** upgraded to 1.0.0-alpha.135
* **@lunora/notify:** upgraded to 1.0.0-alpha.107
* **@lunora/queue:** upgraded to 1.0.0-alpha.139
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.164
* **@lunora/server:** upgraded to 1.0.0-alpha.262
* **@lunora/observability:** upgraded to 1.0.0-alpha.195
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.192
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.181

## @lunora/testing [1.0.0-alpha.325](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.324...@lunora/testing@1.0.0-alpha.325) (2026-10-31)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.272
* **@lunora/bindings:** upgraded to 1.0.0-alpha.146
* **@lunora/errors:** upgraded to 1.0.0-alpha.81
* **@lunora/mail:** upgraded to 1.0.0-alpha.134
* **@lunora/notify:** upgraded to 1.0.0-alpha.106
* **@lunora/queue:** upgraded to 1.0.0-alpha.138
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.163
* **@lunora/server:** upgraded to 1.0.0-alpha.261
* **@lunora/observability:** upgraded to 1.0.0-alpha.194
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.191
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.180

## @lunora/testing [1.0.0-alpha.324](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.323...@lunora/testing@1.0.0-alpha.324) (2026-10-31)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.271
* **@lunora/server:** upgraded to 1.0.0-alpha.260
* **@lunora/observability:** upgraded to 1.0.0-alpha.193
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.190
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.179

## @lunora/testing [1.0.0-alpha.323](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.322...@lunora/testing@1.0.0-alpha.323) (2026-10-31)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.270

## @lunora/testing [1.0.0-alpha.322](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.321...@lunora/testing@1.0.0-alpha.322) (2026-10-31)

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

* **@lunora/agent:** upgraded to 1.0.0-alpha.269
* **@lunora/bindings:** upgraded to 1.0.0-alpha.145
* **@lunora/errors:** upgraded to 1.0.0-alpha.80
* **@lunora/mail:** upgraded to 1.0.0-alpha.133
* **@lunora/notify:** upgraded to 1.0.0-alpha.105
* **@lunora/platform:** upgraded to 1.0.0-alpha.77
* **@lunora/queue:** upgraded to 1.0.0-alpha.137
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.162
* **@lunora/server:** upgraded to 1.0.0-alpha.259
* **@lunora/observability:** upgraded to 1.0.0-alpha.192
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.189
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.178

## @lunora/testing [1.0.0-alpha.321](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.320...@lunora/testing@1.0.0-alpha.321) (2026-10-30)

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
* **server:** presence_present gains a required tenantId column, the
byRoomSession / byRoom / byRoomLastSeen indexes are replaced by
byTenantRoomSession and byTenantRoomLastSeen, and sweep takes
{ roomId, tenantId }. The schema-drift gate reports the added required field
and removed indexes. Rows written before the upgrade carry no tenantId, so no
tenant sees or reaps them; they are ephemeral, clear them with a data
migration. Apps whose identity has an orgId claim now get per-organization
rooms; better-auth apps must forward activeOrganizationId as orgId from
resolveIdentity to get that isolation.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(scheduling): pass the presence sweep its room and tenant

The cron example called `internal.presence.sweep` with no args, which
already failed on the required `roomId` and now also needs `tenantId`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* style(server): rewrap the presence doc comments

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(server): name the tenant-prefixed presence index

The maxSessions and listPresent comments still described the removed
(roomId, lastSeen) index; the reads go through byTenantRoomLastSeen.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

### Features

* **studio:** a conversational assistant, served off the DO admin dispatch ([#429](https://github.com/anolilab/lunora/issues/429)) ([ccba48d](https://github.com/anolilab/lunora/commit/ccba48d4f14748105e33ab33f39383cd84880604))

### Bug Fixes

* **server:** scope definePresence rooms to the caller's tenant ([#1421](https://github.com/anolilab/lunora/issues/1421)) ([43fecb1](https://github.com/anolilab/lunora/commit/43fecb1cbc099f0cc771a7446a9a9a68c3979e81))


### Dependencies

* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.187

## @lunora/testing [1.0.0-alpha.320](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.319...@lunora/testing@1.0.0-alpha.320) (2026-10-30)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.266
* **@lunora/server:** upgraded to 1.0.0-alpha.256
* **@lunora/observability:** upgraded to 1.0.0-alpha.189
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.186
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.175

## @lunora/testing [1.0.0-alpha.319](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.318...@lunora/testing@1.0.0-alpha.319) (2026-10-30)

### Bug Fixes

* **deps:** pin every wire dependent to the workspace version ([#1432](https://github.com/anolilab/lunora/issues/1432)) ([07eaf13](https://github.com/anolilab/lunora/commit/07eaf13f4f4e65319cbcf9089d5def29f431ead3))


### Dependencies

* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.184

## @lunora/testing [1.0.0-alpha.318](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.317...@lunora/testing@1.0.0-alpha.318) (2026-10-30)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.263
* **@lunora/server:** upgraded to 1.0.0-alpha.253
* **@lunora/observability:** upgraded to 1.0.0-alpha.185
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.183
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.172

## @lunora/testing [1.0.0-alpha.317](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.316...@lunora/testing@1.0.0-alpha.317) (2026-10-29)

### Bug Fixes

* **registry:** scope presence rooms to the caller's tenant ([#1419](https://github.com/anolilab/lunora/issues/1419)) ([cb3a4f5](https://github.com/anolilab/lunora/commit/cb3a4f567aa9c06956a136d1d03968065dd574e2))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.262
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.157
* **@lunora/server:** upgraded to 1.0.0-alpha.252
* **@lunora/observability:** upgraded to 1.0.0-alpha.184
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.182
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.171

## @lunora/testing [1.0.0-alpha.316](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.315...@lunora/testing@1.0.0-alpha.316) (2026-10-29)

### Features

* **saas-ui,templates:** add the composed SaaS kit ([#761](https://github.com/anolilab/lunora/issues/761)) ([35f662d](https://github.com/anolilab/lunora/commit/35f662d24e5992e606a86f989f55bda210dfdd11))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.261
* **@lunora/bindings:** upgraded to 1.0.0-alpha.141
* **@lunora/platform:** upgraded to 1.0.0-alpha.76
* **@lunora/queue:** upgraded to 1.0.0-alpha.132
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.156
* **@lunora/server:** upgraded to 1.0.0-alpha.251
* **@lunora/observability:** upgraded to 1.0.0-alpha.183
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.181
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.170

## @lunora/testing [1.0.0-alpha.315](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.314...@lunora/testing@1.0.0-alpha.315) (2026-10-29)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.260
* **@lunora/server:** upgraded to 1.0.0-alpha.250
* **@lunora/observability:** upgraded to 1.0.0-alpha.182
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.180
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.169

## @lunora/testing [1.0.0-alpha.314](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.313...@lunora/testing@1.0.0-alpha.314) (2026-10-29)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.259
* **@lunora/server:** upgraded to 1.0.0-alpha.249
* **@lunora/observability:** upgraded to 1.0.0-alpha.181
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.179
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.168

## @lunora/testing [1.0.0-alpha.313](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.312...@lunora/testing@1.0.0-alpha.313) (2026-10-28)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.258
* **@lunora/mail:** upgraded to 1.0.0-alpha.129
* **@lunora/notify:** upgraded to 1.0.0-alpha.101
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.155
* **@lunora/server:** upgraded to 1.0.0-alpha.248
* **@lunora/observability:** upgraded to 1.0.0-alpha.180
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.178

## @lunora/testing [1.0.0-alpha.312](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.311...@lunora/testing@1.0.0-alpha.312) (2026-10-28)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.257
* **@lunora/server:** upgraded to 1.0.0-alpha.247
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.177

## @lunora/testing [1.0.0-alpha.311](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.310...@lunora/testing@1.0.0-alpha.311) (2026-10-28)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.256
* **@lunora/server:** upgraded to 1.0.0-alpha.246
* **@lunora/observability:** upgraded to 1.0.0-alpha.179
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.176
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.167

## @lunora/testing [1.0.0-alpha.310](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.309...@lunora/testing@1.0.0-alpha.310) (2026-10-27)

### Miscellaneous Chores

* **deps:** link @lunora/wire from the workspace again ([#1379](https://github.com/anolilab/lunora/issues/1379)) ([2de853f](https://github.com/anolilab/lunora/commit/2de853f620e92153da77c2fda4419c7355b92c42))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.254
* **@lunora/mail:** upgraded to 1.0.0-alpha.127
* **@lunora/server:** upgraded to 1.0.0-alpha.244
* **@lunora/observability:** upgraded to 1.0.0-alpha.177
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.175
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.165

## @lunora/testing [1.0.0-alpha.309](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.308...@lunora/testing@1.0.0-alpha.309) (2026-10-27)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.253
* **@lunora/bindings:** upgraded to 1.0.0-alpha.137
* **@lunora/errors:** upgraded to 1.0.0-alpha.73
* **@lunora/mail:** upgraded to 1.0.0-alpha.126
* **@lunora/notify:** upgraded to 1.0.0-alpha.99
* **@lunora/queue:** upgraded to 1.0.0-alpha.130
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.153
* **@lunora/server:** upgraded to 1.0.0-alpha.243
* **@lunora/observability:** upgraded to 1.0.0-alpha.176
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.174
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.164

## @lunora/testing [1.0.0-alpha.308](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.307...@lunora/testing@1.0.0-alpha.308) (2026-10-26)

### Features

* **server:** require the table for ctx.db by-id reads and writes ([#1344](https://github.com/anolilab/lunora/issues/1344)) ([97244c5](https://github.com/anolilab/lunora/commit/97244c5eae27fb0c9ab19a71e7e0b50b02b13782))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.252
* **@lunora/server:** upgraded to 1.0.0-alpha.242
* **@lunora/observability:** upgraded to 1.0.0-alpha.175
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.173
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.163

## @lunora/testing [1.0.0-alpha.307](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.306...@lunora/testing@1.0.0-alpha.307) (2026-10-26)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.251
* **@lunora/mail:** upgraded to 1.0.0-alpha.125
* **@lunora/notify:** upgraded to 1.0.0-alpha.98
* **@visulima/notification:** 1.2.0 → 2.0.2

## @lunora/testing [1.0.0-alpha.306](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.305...@lunora/testing@1.0.0-alpha.306) (2026-10-26)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.250
* **@lunora/bindings:** upgraded to 1.0.0-alpha.136
* **@lunora/errors:** upgraded to 1.0.0-alpha.72
* **@lunora/mail:** upgraded to 1.0.0-alpha.124
* **@lunora/notify:** upgraded to 1.0.0-alpha.97
* **@lunora/queue:** upgraded to 1.0.0-alpha.129
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.152
* **@lunora/server:** upgraded to 1.0.0-alpha.241
* **@lunora/observability:** upgraded to 1.0.0-alpha.174
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.172
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.162

## @lunora/testing [1.0.0-alpha.305](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.304...@lunora/testing@1.0.0-alpha.305) (2026-10-26)

### Features

* **server:** require the table in ctx.db.get(table, id) ([#1342](https://github.com/anolilab/lunora/issues/1342)) ([92cca06](https://github.com/anolilab/lunora/commit/92cca0604d33fc93db2ad49530572e8b99508f3b))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.249
* **@lunora/server:** upgraded to 1.0.0-alpha.240
* **@lunora/observability:** upgraded to 1.0.0-alpha.173
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.171
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.161

## @lunora/testing [1.0.0-alpha.304](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.303...@lunora/testing@1.0.0-alpha.304) (2026-10-26)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.248
* **@lunora/server:** upgraded to 1.0.0-alpha.239
* **@lunora/observability:** upgraded to 1.0.0-alpha.172
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.170
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.160

## @lunora/testing [1.0.0-alpha.303](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.302...@lunora/testing@1.0.0-alpha.303) (2026-10-26)

### Bug Fixes

* **seed:** validator bounds, unique indexes and dangling FKs ([#1284](https://github.com/anolilab/lunora/issues/1284)) ([8ede8ab](https://github.com/anolilab/lunora/commit/8ede8abc2e7434bc71443ad95388315ff4ec7dee))

## @lunora/testing [1.0.0-alpha.302](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.301...@lunora/testing@1.0.0-alpha.302) (2026-10-26)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.247
* **@lunora/bindings:** upgraded to 1.0.0-alpha.135
* **@lunora/errors:** upgraded to 1.0.0-alpha.71
* **@lunora/mail:** upgraded to 1.0.0-alpha.123
* **@lunora/notify:** upgraded to 1.0.0-alpha.96
* **@lunora/queue:** upgraded to 1.0.0-alpha.128
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.151
* **@lunora/server:** upgraded to 1.0.0-alpha.238
* **@lunora/observability:** upgraded to 1.0.0-alpha.171
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.169
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.159

## @lunora/testing [1.0.0-alpha.301](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.300...@lunora/testing@1.0.0-alpha.301) (2026-10-25)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.246
* **@lunora/bindings:** upgraded to 1.0.0-alpha.134
* **@lunora/platform:** upgraded to 1.0.0-alpha.75
* **@lunora/queue:** upgraded to 1.0.0-alpha.127
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.150
* **@lunora/server:** upgraded to 1.0.0-alpha.237
* **@lunora/observability:** upgraded to 1.0.0-alpha.170
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.168
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.158

## @lunora/testing [1.0.0-alpha.300](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.299...@lunora/testing@1.0.0-alpha.300) (2026-10-25)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.245
* **@lunora/bindings:** upgraded to 1.0.0-alpha.133
* **@lunora/errors:** upgraded to 1.0.0-alpha.70
* **@lunora/mail:** upgraded to 1.0.0-alpha.122
* **@lunora/notify:** upgraded to 1.0.0-alpha.95
* **@lunora/queue:** upgraded to 1.0.0-alpha.126
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.149
* **@lunora/server:** upgraded to 1.0.0-alpha.236
* **@lunora/observability:** upgraded to 1.0.0-alpha.168
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.167
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.157

## @lunora/testing [1.0.0-alpha.299](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.298...@lunora/testing@1.0.0-alpha.299) (2026-10-24)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.244
* **@lunora/bindings:** upgraded to 1.0.0-alpha.132
* **@lunora/errors:** upgraded to 1.0.0-alpha.69
* **@lunora/mail:** upgraded to 1.0.0-alpha.121
* **@lunora/notify:** upgraded to 1.0.0-alpha.94
* **@lunora/queue:** upgraded to 1.0.0-alpha.125
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.148
* **@lunora/server:** upgraded to 1.0.0-alpha.235
* **@lunora/observability:** upgraded to 1.0.0-alpha.167
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.166
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.156

## @lunora/testing [1.0.0-alpha.298](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.297...@lunora/testing@1.0.0-alpha.298) (2026-10-23)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.243
* **@lunora/server:** upgraded to 1.0.0-alpha.234
* **@lunora/observability:** upgraded to 1.0.0-alpha.166
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.165
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.155

## @lunora/testing [1.0.0-alpha.297](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.296...@lunora/testing@1.0.0-alpha.297) (2026-10-23)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.242
* **@lunora/server:** upgraded to 1.0.0-alpha.233
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.164

## @lunora/testing [1.0.0-alpha.296](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.295...@lunora/testing@1.0.0-alpha.296) (2026-10-22)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.241
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.147
* **@lunora/server:** upgraded to 1.0.0-alpha.232
* **@lunora/observability:** upgraded to 1.0.0-alpha.165
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.163
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.154

## @lunora/testing [1.0.0-alpha.295](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.294...@lunora/testing@1.0.0-alpha.295) (2026-10-22)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.240
* **@lunora/server:** upgraded to 1.0.0-alpha.231
* **@lunora/observability:** upgraded to 1.0.0-alpha.164
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.162
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.153

## @lunora/testing [1.0.0-alpha.294](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.293...@lunora/testing@1.0.0-alpha.294) (2026-10-22)

### Features

* **do:** add ctx.random, seeded by the replay key ([#1288](https://github.com/anolilab/lunora/issues/1288)) ([7130f4e](https://github.com/anolilab/lunora/commit/7130f4e136732fe39198ad989f4e6a1f3460fe94))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.239
* **@lunora/bindings:** upgraded to 1.0.0-alpha.131
* **@lunora/platform:** upgraded to 1.0.0-alpha.74
* **@lunora/queue:** upgraded to 1.0.0-alpha.124
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.146
* **@lunora/server:** upgraded to 1.0.0-alpha.230
* **@lunora/observability:** upgraded to 1.0.0-alpha.163
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.161
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.152

## @lunora/testing [1.0.0-alpha.293](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.292...@lunora/testing@1.0.0-alpha.293) (2026-10-22)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.238
* **@lunora/server:** upgraded to 1.0.0-alpha.229
* **@lunora/observability:** upgraded to 1.0.0-alpha.162
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.160
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.151

## @lunora/testing [1.0.0-alpha.292](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.291...@lunora/testing@1.0.0-alpha.292) (2026-10-22)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.237

## @lunora/testing [1.0.0-alpha.291](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.290...@lunora/testing@1.0.0-alpha.291) (2026-10-20)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.236
* **@lunora/bindings:** upgraded to 1.0.0-alpha.130
* **@lunora/errors:** upgraded to 1.0.0-alpha.68
* **@lunora/mail:** upgraded to 1.0.0-alpha.120
* **@lunora/notify:** upgraded to 1.0.0-alpha.93
* **@lunora/queue:** upgraded to 1.0.0-alpha.123
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.145
* **@lunora/server:** upgraded to 1.0.0-alpha.228
* **@lunora/observability:** upgraded to 1.0.0-alpha.161
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.159
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.150

## @lunora/testing [1.0.0-alpha.290](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.289...@lunora/testing@1.0.0-alpha.290) (2026-10-20)

### Bug Fixes

* review findings on alpha: tool-error disclosure, Python transport TypeError, dev-port collisions, harness run instance ([#1280](https://github.com/anolilab/lunora/issues/1280)) ([58842c8](https://github.com/anolilab/lunora/commit/58842c85f2bcdc0e9586e7bf928de01ee6ed85a0))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.235
* **@lunora/bindings:** upgraded to 1.0.0-alpha.129
* **@lunora/platform:** upgraded to 1.0.0-alpha.73
* **@lunora/queue:** upgraded to 1.0.0-alpha.122
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.144
* **@lunora/server:** upgraded to 1.0.0-alpha.227
* **@lunora/observability:** upgraded to 1.0.0-alpha.160
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.158
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.149

## @lunora/testing [1.0.0-alpha.289](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.288...@lunora/testing@1.0.0-alpha.289) (2026-10-20)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.234
* **@lunora/queue:** upgraded to 1.0.0-alpha.121
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.143
* **@lunora/server:** upgraded to 1.0.0-alpha.226
* **@lunora/wire:** upgraded to 1.0.0-alpha.2
* **@lunora/observability:** upgraded to 1.0.0-alpha.159
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.157
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.148

## @lunora/testing [1.0.0-alpha.288](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.287...@lunora/testing@1.0.0-alpha.288) (2026-10-20)

### Features

* **agent:** human-supplied secrets, sensitive-argument masking and usage metering ([#1251](https://github.com/anolilab/lunora/issues/1251)) ([85cb84b](https://github.com/anolilab/lunora/commit/85cb84b8afb23d7c3654d640eb2a5cd2492074df))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.233
* **@lunora/bindings:** upgraded to 1.0.0-alpha.128
* **@lunora/errors:** upgraded to 1.0.0-alpha.67
* **@lunora/mail:** upgraded to 1.0.0-alpha.119
* **@lunora/notify:** upgraded to 1.0.0-alpha.92
* **@lunora/platform:** upgraded to 1.0.0-alpha.72
* **@lunora/queue:** upgraded to 1.0.0-alpha.120
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.142
* **@lunora/server:** upgraded to 1.0.0-alpha.225
* **@lunora/observability:** upgraded to 1.0.0-alpha.158
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.156
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.147

## @lunora/testing [1.0.0-alpha.287](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.286...@lunora/testing@1.0.0-alpha.287) (2026-10-20)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.232
* **@lunora/bindings:** upgraded to 1.0.0-alpha.127
* **@lunora/errors:** upgraded to 1.0.0-alpha.66
* **@lunora/mail:** upgraded to 1.0.0-alpha.118
* **@lunora/notify:** upgraded to 1.0.0-alpha.91
* **@lunora/queue:** upgraded to 1.0.0-alpha.119
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.141
* **@lunora/server:** upgraded to 1.0.0-alpha.224
* **@lunora/observability:** upgraded to 1.0.0-alpha.157
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.155
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.146

## @lunora/testing [1.0.0-alpha.286](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.285...@lunora/testing@1.0.0-alpha.286) (2026-10-19)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.231
* **@lunora/bindings:** upgraded to 1.0.0-alpha.126
* **@lunora/errors:** upgraded to 1.0.0-alpha.65
* **@lunora/mail:** upgraded to 1.0.0-alpha.117
* **@lunora/notify:** upgraded to 1.0.0-alpha.90
* **@lunora/queue:** upgraded to 1.0.0-alpha.118
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.140
* **@lunora/server:** upgraded to 1.0.0-alpha.223
* **@lunora/observability:** upgraded to 1.0.0-alpha.156
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.154
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.145

## @lunora/testing [1.0.0-alpha.285](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.284...@lunora/testing@1.0.0-alpha.285) (2026-10-19)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.230
* **@lunora/bindings:** upgraded to 1.0.0-alpha.125
* **@lunora/errors:** upgraded to 1.0.0-alpha.64
* **@lunora/mail:** upgraded to 1.0.0-alpha.116
* **@lunora/notify:** upgraded to 1.0.0-alpha.89
* **@lunora/queue:** upgraded to 1.0.0-alpha.117
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.139
* **@lunora/server:** upgraded to 1.0.0-alpha.222
* **@lunora/observability:** upgraded to 1.0.0-alpha.155
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.153
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.144

## @lunora/testing [1.0.0-alpha.284](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.283...@lunora/testing@1.0.0-alpha.284) (2026-10-19)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.229
* **@lunora/bindings:** upgraded to 1.0.0-alpha.124
* **@lunora/errors:** upgraded to 1.0.0-alpha.63
* **@lunora/mail:** upgraded to 1.0.0-alpha.115
* **@lunora/notify:** upgraded to 1.0.0-alpha.88
* **@lunora/queue:** upgraded to 1.0.0-alpha.116
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.138
* **@lunora/server:** upgraded to 1.0.0-alpha.221
* **@lunora/observability:** upgraded to 1.0.0-alpha.154
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.152
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.143

## @lunora/testing [1.0.0-alpha.283](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.282...@lunora/testing@1.0.0-alpha.283) (2026-10-18)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.228
* **@lunora/server:** upgraded to 1.0.0-alpha.220
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.151

## @lunora/testing [1.0.0-alpha.282](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.281...@lunora/testing@1.0.0-alpha.282) (2026-10-18)


### Dependencies

* **@lunora/bindings:** upgraded to 1.0.0-alpha.123

## @lunora/testing [1.0.0-alpha.281](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.280...@lunora/testing@1.0.0-alpha.281) (2026-10-18)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.226
* **@lunora/server:** upgraded to 1.0.0-alpha.218
* **@lunora/observability:** upgraded to 1.0.0-alpha.152
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.150
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.141

## @lunora/testing [1.0.0-alpha.280](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.279...@lunora/testing@1.0.0-alpha.280) (2026-10-18)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.225
* **@lunora/bindings:** upgraded to 1.0.0-alpha.122
* **@lunora/errors:** upgraded to 1.0.0-alpha.62
* **@lunora/mail:** upgraded to 1.0.0-alpha.114
* **@lunora/notify:** upgraded to 1.0.0-alpha.87
* **@lunora/queue:** upgraded to 1.0.0-alpha.115
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.137
* **@lunora/server:** upgraded to 1.0.0-alpha.217
* **@lunora/observability:** upgraded to 1.0.0-alpha.151
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.149
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.140

## @lunora/testing [1.0.0-alpha.279](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.278...@lunora/testing@1.0.0-alpha.279) (2026-10-18)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.224
* **@lunora/bindings:** upgraded to 1.0.0-alpha.121
* **@lunora/errors:** upgraded to 1.0.0-alpha.61
* **@lunora/mail:** upgraded to 1.0.0-alpha.113
* **@lunora/notify:** upgraded to 1.0.0-alpha.86
* **@lunora/queue:** upgraded to 1.0.0-alpha.114
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.136
* **@lunora/server:** upgraded to 1.0.0-alpha.216
* **@lunora/observability:** upgraded to 1.0.0-alpha.150
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.148
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.139

## @lunora/testing [1.0.0-alpha.278](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.277...@lunora/testing@1.0.0-alpha.278) (2026-10-18)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.223
* **@lunora/bindings:** upgraded to 1.0.0-alpha.120
* **@lunora/errors:** upgraded to 1.0.0-alpha.60
* **@lunora/mail:** upgraded to 1.0.0-alpha.112
* **@lunora/notify:** upgraded to 1.0.0-alpha.85
* **@lunora/queue:** upgraded to 1.0.0-alpha.113
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.135
* **@lunora/server:** upgraded to 1.0.0-alpha.215
* **@lunora/observability:** upgraded to 1.0.0-alpha.149
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.147
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.138

## @lunora/testing [1.0.0-alpha.277](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.276...@lunora/testing@1.0.0-alpha.277) (2026-10-18)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.222
* **@lunora/bindings:** upgraded to 1.0.0-alpha.119
* **@lunora/queue:** upgraded to 1.0.0-alpha.112
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.134
* **@lunora/server:** upgraded to 1.0.0-alpha.214
* **@lunora/observability:** upgraded to 1.0.0-alpha.148
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.146
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.137

## @lunora/testing [1.0.0-alpha.276](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.275...@lunora/testing@1.0.0-alpha.276) (2026-10-18)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.220
* **@lunora/bindings:** upgraded to 1.0.0-alpha.118
* **@lunora/errors:** upgraded to 1.0.0-alpha.59
* **@lunora/mail:** upgraded to 1.0.0-alpha.111
* **@lunora/notify:** upgraded to 1.0.0-alpha.84
* **@lunora/queue:** upgraded to 1.0.0-alpha.111
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.133
* **@lunora/server:** upgraded to 1.0.0-alpha.212
* **@lunora/observability:** upgraded to 1.0.0-alpha.146
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.145
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.135

## @lunora/testing [1.0.0-alpha.275](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.274...@lunora/testing@1.0.0-alpha.275) (2026-10-17)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.219
* **@lunora/bindings:** upgraded to 1.0.0-alpha.117
* **@lunora/errors:** upgraded to 1.0.0-alpha.58
* **@lunora/mail:** upgraded to 1.0.0-alpha.110
* **@lunora/notify:** upgraded to 1.0.0-alpha.83
* **@lunora/queue:** upgraded to 1.0.0-alpha.110
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.132
* **@lunora/server:** upgraded to 1.0.0-alpha.211
* **@lunora/observability:** upgraded to 1.0.0-alpha.145
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.144
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.134

## @lunora/testing [1.0.0-alpha.274](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.273...@lunora/testing@1.0.0-alpha.274) (2026-10-17)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.218
* **@lunora/bindings:** upgraded to 1.0.0-alpha.116
* **@lunora/queue:** upgraded to 1.0.0-alpha.109
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.131
* **@lunora/server:** upgraded to 1.0.0-alpha.210
* **@lunora/observability:** upgraded to 1.0.0-alpha.144
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.143
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.133

## @lunora/testing [1.0.0-alpha.273](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.272...@lunora/testing@1.0.0-alpha.273) (2026-10-16)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.217

## @lunora/testing [1.0.0-alpha.272](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.271...@lunora/testing@1.0.0-alpha.272) (2026-10-16)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.216
* **@lunora/server:** upgraded to 1.0.0-alpha.209
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.142

## @lunora/testing [1.0.0-alpha.271](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.270...@lunora/testing@1.0.0-alpha.271) (2026-10-16)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.214
* **@lunora/server:** upgraded to 1.0.0-alpha.207
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.139

## @lunora/testing [1.0.0-alpha.270](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.269...@lunora/testing@1.0.0-alpha.270) (2026-10-15)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.213
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.129
* **@lunora/server:** upgraded to 1.0.0-alpha.206
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.138

## @lunora/testing [1.0.0-alpha.269](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.268...@lunora/testing@1.0.0-alpha.269) (2026-10-15)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.212
* **@lunora/server:** upgraded to 1.0.0-alpha.205
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.137

## @lunora/testing [1.0.0-alpha.268](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.267...@lunora/testing@1.0.0-alpha.268) (2026-10-15)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.211
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.128
* **@lunora/server:** upgraded to 1.0.0-alpha.204
* **@lunora/observability:** upgraded to 1.0.0-alpha.142
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.136
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.131

## @lunora/testing [1.0.0-alpha.267](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.266...@lunora/testing@1.0.0-alpha.267) (2026-10-15)

### Performance Improvements

* **wire:** publish the wire codec once instead of inlining it into every package ([#1198](https://github.com/anolilab/lunora/issues/1198)) ([7020e2c](https://github.com/anolilab/lunora/commit/7020e2cec53c3e5c0f28ab8e569b33ee0ae3a55b))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.210
* **@lunora/bindings:** upgraded to 1.0.0-alpha.114
* **@lunora/errors:** upgraded to 1.0.0-alpha.56
* **@lunora/mail:** upgraded to 1.0.0-alpha.108
* **@lunora/notify:** upgraded to 1.0.0-alpha.81
* **@lunora/queue:** upgraded to 1.0.0-alpha.107
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.127
* **@lunora/server:** upgraded to 1.0.0-alpha.203
* **@lunora/wire:** upgraded to 1.0.0-alpha.1
* **@lunora/observability:** upgraded to 1.0.0-alpha.141
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.135
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.130

## @lunora/testing [1.0.0-alpha.266](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.265...@lunora/testing@1.0.0-alpha.266) (2026-10-15)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.209

## @lunora/testing [1.0.0-alpha.265](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.264...@lunora/testing@1.0.0-alpha.265) (2026-10-15)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.207
* **@lunora/server:** upgraded to 1.0.0-alpha.201
* **@lunora/observability:** upgraded to 1.0.0-alpha.140
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.134
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.129

## @lunora/testing [1.0.0-alpha.264](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.263...@lunora/testing@1.0.0-alpha.264) (2026-10-15)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.206
* **@lunora/observability:** upgraded to 1.0.0-alpha.139

## @lunora/testing [1.0.0-alpha.263](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.262...@lunora/testing@1.0.0-alpha.263) (2026-10-15)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.205
* **@lunora/bindings:** upgraded to 1.0.0-alpha.112
* **@lunora/errors:** upgraded to 1.0.0-alpha.55
* **@lunora/mail:** upgraded to 1.0.0-alpha.107
* **@lunora/notify:** upgraded to 1.0.0-alpha.80
* **@lunora/queue:** upgraded to 1.0.0-alpha.106
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.126
* **@lunora/server:** upgraded to 1.0.0-alpha.200
* **@lunora/observability:** upgraded to 1.0.0-alpha.138
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.133
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.128

## @lunora/testing [1.0.0-alpha.262](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.261...@lunora/testing@1.0.0-alpha.262) (2026-10-14)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.203
* **@lunora/bindings:** upgraded to 1.0.0-alpha.111
* **@lunora/queue:** upgraded to 1.0.0-alpha.105
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.124
* **@lunora/server:** upgraded to 1.0.0-alpha.198
* **@lunora/observability:** upgraded to 1.0.0-alpha.137
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.131
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.127

## @lunora/testing [1.0.0-alpha.261](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.260...@lunora/testing@1.0.0-alpha.261) (2026-10-14)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.202
* **@lunora/bindings:** upgraded to 1.0.0-alpha.110
* **@lunora/queue:** upgraded to 1.0.0-alpha.104
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.123
* **@lunora/server:** upgraded to 1.0.0-alpha.197
* **@lunora/observability:** upgraded to 1.0.0-alpha.136
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.130
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.126

## @lunora/testing [1.0.0-alpha.260](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.259...@lunora/testing@1.0.0-alpha.260) (2026-10-14)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.201
* **@lunora/bindings:** upgraded to 1.0.0-alpha.109
* **@lunora/queue:** upgraded to 1.0.0-alpha.103
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.122
* **@lunora/server:** upgraded to 1.0.0-alpha.196
* **@lunora/observability:** upgraded to 1.0.0-alpha.135
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.129
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.125

## @lunora/testing [1.0.0-alpha.259](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.258...@lunora/testing@1.0.0-alpha.259) (2026-10-14)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.200
* **@lunora/bindings:** upgraded to 1.0.0-alpha.108
* **@lunora/errors:** upgraded to 1.0.0-alpha.54
* **@lunora/mail:** upgraded to 1.0.0-alpha.106
* **@lunora/notify:** upgraded to 1.0.0-alpha.79
* **@lunora/queue:** upgraded to 1.0.0-alpha.102
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.121
* **@lunora/server:** upgraded to 1.0.0-alpha.195
* **@lunora/observability:** upgraded to 1.0.0-alpha.133
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.128
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.124

## @lunora/testing [1.0.0-alpha.258](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.257...@lunora/testing@1.0.0-alpha.258) (2026-10-13)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.199
* **@lunora/bindings:** upgraded to 1.0.0-alpha.107
* **@lunora/queue:** upgraded to 1.0.0-alpha.101
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.120
* **@lunora/server:** upgraded to 1.0.0-alpha.194
* **@lunora/observability:** upgraded to 1.0.0-alpha.132
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.127
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.123

## @lunora/testing [1.0.0-alpha.257](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.256...@lunora/testing@1.0.0-alpha.257) (2026-10-12)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.198
* **@lunora/bindings:** upgraded to 1.0.0-alpha.106
* **@lunora/errors:** upgraded to 1.0.0-alpha.53
* **@lunora/mail:** upgraded to 1.0.0-alpha.105
* **@lunora/notify:** upgraded to 1.0.0-alpha.78
* **@lunora/queue:** upgraded to 1.0.0-alpha.100
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.119
* **@lunora/server:** upgraded to 1.0.0-alpha.193
* **@lunora/observability:** upgraded to 1.0.0-alpha.131
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.126
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.122

## @lunora/testing [1.0.0-alpha.256](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.255...@lunora/testing@1.0.0-alpha.256) (2026-10-12)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.197
* **@lunora/bindings:** upgraded to 1.0.0-alpha.105
* **@lunora/queue:** upgraded to 1.0.0-alpha.99
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.118
* **@lunora/server:** upgraded to 1.0.0-alpha.192
* **@lunora/observability:** upgraded to 1.0.0-alpha.130
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.125
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.121

## @lunora/testing [1.0.0-alpha.255](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.254...@lunora/testing@1.0.0-alpha.255) (2026-10-12)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.196
* **@lunora/bindings:** upgraded to 1.0.0-alpha.104
* **@lunora/queue:** upgraded to 1.0.0-alpha.98
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.117
* **@lunora/server:** upgraded to 1.0.0-alpha.191
* **@lunora/observability:** upgraded to 1.0.0-alpha.129
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.124
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.120

## @lunora/testing [1.0.0-alpha.254](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.253...@lunora/testing@1.0.0-alpha.254) (2026-10-10)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.195

## @lunora/testing [1.0.0-alpha.253](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.252...@lunora/testing@1.0.0-alpha.253) (2026-10-10)

### Features

* ctx.newId, a replay-stable id for mutations; one cyrb53 hash ([#1090](https://github.com/anolilab/lunora/issues/1090)) ([b59709a](https://github.com/anolilab/lunora/commit/b59709abba15f380fb2f8954b2f647d875d1fcfb))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.194
* **@lunora/server:** upgraded to 1.0.0-alpha.190
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.123

## @lunora/testing [1.0.0-alpha.252](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.251...@lunora/testing@1.0.0-alpha.252) (2026-10-09)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.193
* **@lunora/server:** upgraded to 1.0.0-alpha.189
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.122

## @lunora/testing [1.0.0-alpha.251](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.250...@lunora/testing@1.0.0-alpha.251) (2026-10-09)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.192
* **@lunora/server:** upgraded to 1.0.0-alpha.188
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.121

## @lunora/testing [1.0.0-alpha.250](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.249...@lunora/testing@1.0.0-alpha.250) (2026-10-09)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.191

## @lunora/testing [1.0.0-alpha.249](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.248...@lunora/testing@1.0.0-alpha.249) (2026-10-09)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.190
* **@lunora/mail:** upgraded to 1.0.0-alpha.104

## @lunora/testing [1.0.0-alpha.248](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.247...@lunora/testing@1.0.0-alpha.248) (2026-10-09)

### Features

* **testing:** record ctx.topics in lunoraTest ([#1051](https://github.com/anolilab/lunora/issues/1051)) ([96f4b7d](https://github.com/anolilab/lunora/commit/96f4b7d6dcf518e8ce699f09805e7b554ee9c81d))

## @lunora/testing [1.0.0-alpha.247](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.246...@lunora/testing@1.0.0-alpha.247) (2026-10-09)

### Features

* **testing:** record ctx.queues and ctx.notify / ctx.push in lunoraTest ([#1046](https://github.com/anolilab/lunora/issues/1046)) ([7d8a768](https://github.com/anolilab/lunora/commit/7d8a768d3ffa78fbecc0187085d3dd6e020d6fbc))

## @lunora/testing [1.0.0-alpha.246](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.245...@lunora/testing@1.0.0-alpha.246) (2026-10-08)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.189
* **@lunora/bindings:** upgraded to 1.0.0-alpha.103
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.116
* **@lunora/server:** upgraded to 1.0.0-alpha.187
* **@lunora/observability:** upgraded to 1.0.0-alpha.128
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.120
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.119

## @lunora/testing [1.0.0-alpha.245](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.244...@lunora/testing@1.0.0-alpha.245) (2026-10-08)

### Bug Fixes

* **notify:** errors range, per-message urgency, channel secrets, SW hang ([#1043](https://github.com/anolilab/lunora/issues/1043)) ([f0e6b1c](https://github.com/anolilab/lunora/commit/f0e6b1cea73d9f5f05b793a1ebf79306e159c148))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.188
* **@lunora/bindings:** upgraded to 1.0.0-alpha.102
* **@lunora/errors:** upgraded to 1.0.0-alpha.52
* **@lunora/mail:** upgraded to 1.0.0-alpha.103
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.115
* **@lunora/server:** upgraded to 1.0.0-alpha.186
* **@lunora/observability:** upgraded to 1.0.0-alpha.127
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.119
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.118

## @lunora/testing [1.0.0-alpha.244](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.243...@lunora/testing@1.0.0-alpha.244) (2026-10-08)

### Code Refactoring

* **testing:** extract the engine seam (plan 453 phase 1) ([#1032](https://github.com/anolilab/lunora/issues/1032)) ([2a7082c](https://github.com/anolilab/lunora/commit/2a7082c02d57f82fe338b8c7f2aeca0622d298a8))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.187
* **@lunora/mail:** upgraded to 1.0.0-alpha.102

## @lunora/testing [1.0.0-alpha.243](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.242...@lunora/testing@1.0.0-alpha.243) (2026-10-07)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.186
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.113
* **@lunora/server:** upgraded to 1.0.0-alpha.185
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.118

## @lunora/testing [1.0.0-alpha.242](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.241...@lunora/testing@1.0.0-alpha.242) (2026-10-07)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.185
* **@lunora/server:** upgraded to 1.0.0-alpha.184
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.117

## @lunora/testing [1.0.0-alpha.241](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.240...@lunora/testing@1.0.0-alpha.241) (2026-10-07)


### Dependencies

* **@lunora/bindings:** upgraded to 1.0.0-alpha.100

## @lunora/testing [1.0.0-alpha.240](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.239...@lunora/testing@1.0.0-alpha.240) (2026-10-06)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.184
* **@lunora/bindings:** upgraded to 1.0.0-alpha.99
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.112
* **@lunora/server:** upgraded to 1.0.0-alpha.183
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.116
* **@lunora/observability:** upgraded to 1.0.0-alpha.126
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.116

## @lunora/testing [1.0.0-alpha.239](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.238...@lunora/testing@1.0.0-alpha.239) (2026-10-06)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.183
* **@lunora/server:** upgraded to 1.0.0-alpha.182
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.115
* **@lunora/observability:** upgraded to 1.0.0-alpha.125
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.115

## @lunora/testing [1.0.0-alpha.238](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.237...@lunora/testing@1.0.0-alpha.238) (2026-10-06)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.182
* **@lunora/server:** upgraded to 1.0.0-alpha.181
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.114
* **@lunora/observability:** upgraded to 1.0.0-alpha.124
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.114

## @lunora/testing [1.0.0-alpha.237](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.236...@lunora/testing@1.0.0-alpha.237) (2026-10-06)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.181
* **@lunora/bindings:** upgraded to 1.0.0-alpha.98
* **@lunora/server:** upgraded to 1.0.0-alpha.180
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.113

## @lunora/testing [1.0.0-alpha.236](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.235...@lunora/testing@1.0.0-alpha.236) (2026-10-05)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.179
* **@lunora/mail:** upgraded to 1.0.0-alpha.99
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.110
* **@lunora/server:** upgraded to 1.0.0-alpha.178
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.112
* **@lunora/observability:** upgraded to 1.0.0-alpha.121
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.111

## @lunora/testing [1.0.0-alpha.235](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.234...@lunora/testing@1.0.0-alpha.235) (2026-10-05)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.178
* **@lunora/mail:** upgraded to 1.0.0-alpha.98

## @lunora/testing [1.0.0-alpha.234](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.233...@lunora/testing@1.0.0-alpha.234) (2026-10-04)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.177
* **@lunora/mail:** upgraded to 1.0.0-alpha.97

## @lunora/testing [1.0.0-alpha.233](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.232...@lunora/testing@1.0.0-alpha.233) (2026-10-04)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.176

## @lunora/testing [1.0.0-alpha.232](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.231...@lunora/testing@1.0.0-alpha.232) (2026-10-04)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.175

## @lunora/testing [1.0.0-alpha.231](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.230...@lunora/testing@1.0.0-alpha.231) (2026-10-03)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.174

## @lunora/testing [1.0.0-alpha.230](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.229...@lunora/testing@1.0.0-alpha.230) (2026-10-03)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.172

## @lunora/testing [1.0.0-alpha.229](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.228...@lunora/testing@1.0.0-alpha.229) (2026-10-03)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.171
* **@lunora/server:** upgraded to 1.0.0-alpha.177
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.110

## @lunora/testing [1.0.0-alpha.228](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.227...@lunora/testing@1.0.0-alpha.228) (2026-10-03)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.170
* **@lunora/server:** upgraded to 1.0.0-alpha.176
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.109

## @lunora/testing [1.0.0-alpha.227](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.226...@lunora/testing@1.0.0-alpha.227) (2026-10-03)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.169
* **@lunora/bindings:** upgraded to 1.0.0-alpha.96
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.109
* **@lunora/server:** upgraded to 1.0.0-alpha.175
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.111
* **@lunora/observability:** upgraded to 1.0.0-alpha.120
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.108

## @lunora/testing [1.0.0-alpha.226](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.225...@lunora/testing@1.0.0-alpha.226) (2026-10-03)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.168

## @lunora/testing [1.0.0-alpha.225](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.224...@lunora/testing@1.0.0-alpha.225) (2026-10-03)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.167
* **@lunora/bindings:** upgraded to 1.0.0-alpha.95
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.108
* **@lunora/server:** upgraded to 1.0.0-alpha.174
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.110
* **@lunora/observability:** upgraded to 1.0.0-alpha.119
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.107

## @lunora/testing [1.0.0-alpha.224](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.223...@lunora/testing@1.0.0-alpha.224) (2026-10-03)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.166
* **@lunora/server:** upgraded to 1.0.0-alpha.173
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.106

## @lunora/testing [1.0.0-alpha.223](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.222...@lunora/testing@1.0.0-alpha.223) (2026-10-03)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.165
* **@lunora/bindings:** upgraded to 1.0.0-alpha.93
* **@lunora/errors:** upgraded to 1.0.0-alpha.50
* **@lunora/mail:** upgraded to 1.0.0-alpha.96
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.106
* **@lunora/server:** upgraded to 1.0.0-alpha.172
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.108
* **@lunora/observability:** upgraded to 1.0.0-alpha.117
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.105

## @lunora/testing [1.0.0-alpha.222](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.221...@lunora/testing@1.0.0-alpha.222) (2026-10-03)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.164
* **@lunora/bindings:** upgraded to 1.0.0-alpha.92
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.105
* **@lunora/server:** upgraded to 1.0.0-alpha.171
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.107
* **@lunora/observability:** upgraded to 1.0.0-alpha.116
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.104

## @lunora/testing [1.0.0-alpha.221](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.220...@lunora/testing@1.0.0-alpha.221) (2026-10-02)

### Features

* cloudflare changelog 2026-10-01/02 parity ([#923](https://github.com/anolilab/lunora/issues/923)) ([23287d9](https://github.com/anolilab/lunora/commit/23287d97c0e041e35d7a000b5b0fbce79fbbb732))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.163
* **@lunora/bindings:** upgraded to 1.0.0-alpha.91
* **@lunora/errors:** upgraded to 1.0.0-alpha.49
* **@lunora/mail:** upgraded to 1.0.0-alpha.95
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.104
* **@lunora/server:** upgraded to 1.0.0-alpha.170
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.106
* **@lunora/observability:** upgraded to 1.0.0-alpha.115
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.103

## @lunora/testing [1.0.0-alpha.220](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.219...@lunora/testing@1.0.0-alpha.220) (2026-10-02)

### Features

* fetch-only service entrypoints, ctx.services test fakes, resumable upload docs ([#938](https://github.com/anolilab/lunora/issues/938)) ([6b3ff8a](https://github.com/anolilab/lunora/commit/6b3ff8a2728663e053587ee03f9b8a059bcc1177))

## @lunora/testing [1.0.0-alpha.219](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.218...@lunora/testing@1.0.0-alpha.219) (2026-10-02)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.162
* **@lunora/server:** upgraded to 1.0.0-alpha.169
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.102

## @lunora/testing [1.0.0-alpha.218](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.217...@lunora/testing@1.0.0-alpha.218) (2026-10-02)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.161
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.103
* **@lunora/server:** upgraded to 1.0.0-alpha.168
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.105
* **@lunora/observability:** upgraded to 1.0.0-alpha.114
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.101

## @lunora/testing [1.0.0-alpha.217](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.216...@lunora/testing@1.0.0-alpha.217) (2026-10-02)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.160
* **@lunora/server:** upgraded to 1.0.0-alpha.167
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.100

## @lunora/testing [1.0.0-alpha.216](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.215...@lunora/testing@1.0.0-alpha.216) (2026-10-02)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.159
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.102
* **@lunora/server:** upgraded to 1.0.0-alpha.166
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.104
* **@lunora/observability:** upgraded to 1.0.0-alpha.113
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.99

## @lunora/testing [1.0.0-alpha.215](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.214...@lunora/testing@1.0.0-alpha.215) (2026-10-01)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.158
* **@lunora/server:** upgraded to 1.0.0-alpha.165
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.98

## @lunora/testing [1.0.0-alpha.214](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.213...@lunora/testing@1.0.0-alpha.214) (2026-10-01)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.157
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.101
* **@lunora/server:** upgraded to 1.0.0-alpha.164
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.103
* **@lunora/observability:** upgraded to 1.0.0-alpha.112
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.97

## @lunora/testing [1.0.0-alpha.213](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.212...@lunora/testing@1.0.0-alpha.213) (2026-09-30)

### Features

* cloudflare parity 1/3 — workflows, containers, browser run, tracing, ai, bindings ([#914](https://github.com/anolilab/lunora/issues/914)) ([e5297a9](https://github.com/anolilab/lunora/commit/e5297a97527f0863457e234e739a554b466750d1))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.156
* **@lunora/errors:** upgraded to 1.0.0-alpha.48
* **@lunora/mail:** upgraded to 1.0.0-alpha.94
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.100
* **@lunora/server:** upgraded to 1.0.0-alpha.163
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.102
* **@lunora/observability:** upgraded to 1.0.0-alpha.111
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.96

## @lunora/testing [1.0.0-alpha.212](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.211...@lunora/testing@1.0.0-alpha.212) (2026-09-30)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.155
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.99
* **@lunora/server:** upgraded to 1.0.0-alpha.162
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.101
* **@lunora/observability:** upgraded to 1.0.0-alpha.110
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.95

## @lunora/testing [1.0.0-alpha.211](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.210...@lunora/testing@1.0.0-alpha.211) (2026-09-30)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.154
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.98
* **@lunora/server:** upgraded to 1.0.0-alpha.161
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.100
* **@lunora/observability:** upgraded to 1.0.0-alpha.109
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.94

## @lunora/testing [1.0.0-alpha.210](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.209...@lunora/testing@1.0.0-alpha.210) (2026-09-29)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.153
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.97
* **@lunora/server:** upgraded to 1.0.0-alpha.160
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.99
* **@lunora/observability:** upgraded to 1.0.0-alpha.108
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.93

## @lunora/testing [1.0.0-alpha.209](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.208...@lunora/testing@1.0.0-alpha.209) (2026-09-29)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.152
* **@lunora/server:** upgraded to 1.0.0-alpha.159
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.98
* **@lunora/observability:** upgraded to 1.0.0-alpha.107
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.92

## @lunora/testing [1.0.0-alpha.208](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.207...@lunora/testing@1.0.0-alpha.208) (2026-09-28)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.151
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.96
* **@lunora/server:** upgraded to 1.0.0-alpha.158
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.97
* **@lunora/observability:** upgraded to 1.0.0-alpha.106
* **@lunora/ratelimit:** upgraded to 1.0.0-alpha.91

## @lunora/testing [1.0.0-alpha.207](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.206...@lunora/testing@1.0.0-alpha.207) (2026-09-28)

### Bug Fixes

* close five template, registry and generator defects ([#897](https://github.com/anolilab/lunora/issues/897)) ([3df5a3e](https://github.com/anolilab/lunora/commit/3df5a3e8e23fb61a06bf996d8850a46aa041f6ce))

## @lunora/testing [1.0.0-alpha.206](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.205...@lunora/testing@1.0.0-alpha.206) (2026-09-27)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.150
* **@lunora/server:** upgraded to 1.0.0-alpha.157
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.96
* **@lunora/observability:** upgraded to 1.0.0-alpha.105

## @lunora/testing [1.0.0-alpha.205](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.204...@lunora/testing@1.0.0-alpha.205) (2026-09-27)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.149
* **@lunora/errors:** upgraded to 1.0.0-alpha.46
* **@lunora/mail:** upgraded to 1.0.0-alpha.92
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.94
* **@lunora/server:** upgraded to 1.0.0-alpha.156
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.95
* **@lunora/observability:** upgraded to 1.0.0-alpha.104

## @lunora/testing [1.0.0-alpha.204](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.203...@lunora/testing@1.0.0-alpha.204) (2026-09-27)

### Miscellaneous Chores

* drop unused devdependencies and a dead script ([#876](https://github.com/anolilab/lunora/issues/876)) ([e2e947f](https://github.com/anolilab/lunora/commit/e2e947f842c7115b99481c08dd7ca9ed49961f9f))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.148
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.93
* **@lunora/server:** upgraded to 1.0.0-alpha.155

## @lunora/testing [1.0.0-alpha.203](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.202...@lunora/testing@1.0.0-alpha.203) (2026-09-27)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.147
* **@lunora/errors:** upgraded to 1.0.0-alpha.45
* **@lunora/mail:** upgraded to 1.0.0-alpha.91
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.92
* **@lunora/server:** upgraded to 1.0.0-alpha.154
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.94
* **@lunora/do:** upgraded to 1.0.0-alpha.174
* **@lunora/observability:** upgraded to 1.0.0-alpha.103

## @lunora/testing [1.0.0-alpha.202](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.201...@lunora/testing@1.0.0-alpha.202) (2026-09-26)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.146
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.91
* **@lunora/server:** upgraded to 1.0.0-alpha.153
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.92
* **@lunora/do:** upgraded to 1.0.0-alpha.172
* **@lunora/observability:** upgraded to 1.0.0-alpha.101

## @lunora/testing [1.0.0-alpha.201](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.200...@lunora/testing@1.0.0-alpha.201) (2026-09-26)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.145
* **@lunora/mail:** upgraded to 1.0.0-alpha.90

## @lunora/testing [1.0.0-alpha.200](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.199...@lunora/testing@1.0.0-alpha.200) (2026-09-26)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.144
* **@lunora/errors:** upgraded to 1.0.0-alpha.44
* **@lunora/mail:** upgraded to 1.0.0-alpha.89
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.90
* **@lunora/server:** upgraded to 1.0.0-alpha.152
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.91
* **@lunora/do:** upgraded to 1.0.0-alpha.171
* **@lunora/observability:** upgraded to 1.0.0-alpha.100

## @lunora/testing [1.0.0-alpha.199](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.198...@lunora/testing@1.0.0-alpha.199) (2026-09-26)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.142
* **@lunora/errors:** upgraded to 1.0.0-alpha.43
* **@lunora/mail:** upgraded to 1.0.0-alpha.88
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.89
* **@lunora/server:** upgraded to 1.0.0-alpha.150
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.89
* **@lunora/do:** upgraded to 1.0.0-alpha.169
* **@lunora/observability:** upgraded to 1.0.0-alpha.98

## @lunora/testing [1.0.0-alpha.198](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.197...@lunora/testing@1.0.0-alpha.198) (2026-09-26)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.141
* **@lunora/errors:** upgraded to 1.0.0-alpha.42
* **@lunora/mail:** upgraded to 1.0.0-alpha.87
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.88
* **@lunora/server:** upgraded to 1.0.0-alpha.149
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.88
* **@lunora/do:** upgraded to 1.0.0-alpha.168
* **@lunora/observability:** upgraded to 1.0.0-alpha.97

## @lunora/testing [1.0.0-alpha.197](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.196...@lunora/testing@1.0.0-alpha.197) (2026-09-26)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.140
* **@lunora/server:** upgraded to 1.0.0-alpha.148

## @lunora/testing [1.0.0-alpha.196](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.195...@lunora/testing@1.0.0-alpha.196) (2026-09-25)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.139
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.87
* **@lunora/server:** upgraded to 1.0.0-alpha.147
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.87
* **@lunora/do:** upgraded to 1.0.0-alpha.166
* **@lunora/observability:** upgraded to 1.0.0-alpha.96

## @lunora/testing [1.0.0-alpha.195](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.194...@lunora/testing@1.0.0-alpha.195) (2026-09-25)

### Bug Fixes

* **sql-store:** push rls policies into global search SQL; fix mid-iteration reorder ([#828](https://github.com/anolilab/lunora/issues/828)) ([3256c91](https://github.com/anolilab/lunora/commit/3256c911d6efbd1937935afafb4ca770be12b830))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.138
* **@lunora/server:** upgraded to 1.0.0-alpha.146
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.86
* **@lunora/do:** upgraded to 1.0.0-alpha.165
* **@lunora/observability:** upgraded to 1.0.0-alpha.95

## @lunora/testing [1.0.0-alpha.194](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.193...@lunora/testing@1.0.0-alpha.194) (2026-09-25)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.137
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.86
* **@lunora/server:** upgraded to 1.0.0-alpha.145
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.85
* **@lunora/do:** upgraded to 1.0.0-alpha.164
* **@lunora/observability:** upgraded to 1.0.0-alpha.94

## @lunora/testing [1.0.0-alpha.193](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.192...@lunora/testing@1.0.0-alpha.193) (2026-09-25)

### Bug Fixes

* **server:** keep the legacy reader's LIMIT behind rls() ([#824](https://github.com/anolilab/lunora/issues/824)) ([7b00d5a](https://github.com/anolilab/lunora/commit/7b00d5a8fb3288619169bab9ad262e2f483f9b60)), closes [#822](https://github.com/anolilab/lunora/issues/822) [#822](https://github.com/anolilab/lunora/issues/822)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.136
* **@lunora/server:** upgraded to 1.0.0-alpha.144
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.84
* **@lunora/do:** upgraded to 1.0.0-alpha.163
* **@lunora/observability:** upgraded to 1.0.0-alpha.93

## @lunora/testing [1.0.0-alpha.192](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.191...@lunora/testing@1.0.0-alpha.192) (2026-09-25)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.135
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.85
* **@lunora/server:** upgraded to 1.0.0-alpha.143
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.83
* **@lunora/do:** upgraded to 1.0.0-alpha.162
* **@lunora/observability:** upgraded to 1.0.0-alpha.92

## @lunora/testing [1.0.0-alpha.191](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.190...@lunora/testing@1.0.0-alpha.191) (2026-09-25)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.134
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.84
* **@lunora/server:** upgraded to 1.0.0-alpha.142
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.82
* **@lunora/do:** upgraded to 1.0.0-alpha.161
* **@lunora/observability:** upgraded to 1.0.0-alpha.91

## @lunora/testing [1.0.0-alpha.190](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.189...@lunora/testing@1.0.0-alpha.190) (2026-09-25)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.133
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.83
* **@lunora/server:** upgraded to 1.0.0-alpha.141
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.81
* **@lunora/do:** upgraded to 1.0.0-alpha.160
* **@lunora/observability:** upgraded to 1.0.0-alpha.90

## @lunora/testing [1.0.0-alpha.189](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.188...@lunora/testing@1.0.0-alpha.189) (2026-09-25)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.132
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.82
* **@lunora/server:** upgraded to 1.0.0-alpha.140
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.80
* **@lunora/do:** upgraded to 1.0.0-alpha.159
* **@lunora/observability:** upgraded to 1.0.0-alpha.89

## @lunora/testing [1.0.0-alpha.188](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.187...@lunora/testing@1.0.0-alpha.188) (2026-09-24)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.131
* **@lunora/errors:** upgraded to 1.0.0-alpha.41
* **@lunora/mail:** upgraded to 1.0.0-alpha.86
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.81
* **@lunora/server:** upgraded to 1.0.0-alpha.139
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.79
* **@lunora/do:** upgraded to 1.0.0-alpha.158
* **@lunora/observability:** upgraded to 1.0.0-alpha.88

## @lunora/testing [1.0.0-alpha.187](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.186...@lunora/testing@1.0.0-alpha.187) (2026-09-24)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.130
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.80
* **@lunora/server:** upgraded to 1.0.0-alpha.138

## @lunora/testing [1.0.0-alpha.186](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.185...@lunora/testing@1.0.0-alpha.186) (2026-09-24)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.129
* **@lunora/errors:** upgraded to 1.0.0-alpha.40
* **@lunora/mail:** upgraded to 1.0.0-alpha.85
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.79
* **@lunora/server:** upgraded to 1.0.0-alpha.137
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.78
* **@lunora/do:** upgraded to 1.0.0-alpha.157
* **@lunora/observability:** upgraded to 1.0.0-alpha.87

## @lunora/testing [1.0.0-alpha.185](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.184...@lunora/testing@1.0.0-alpha.185) (2026-09-23)

### Bug Fixes

* **testing:** bind the per-table ctx.db facades in lunoraTest ([#799](https://github.com/anolilab/lunora/issues/799)) ([d0aa8af](https://github.com/anolilab/lunora/commit/d0aa8af2c4a06dea30d6fcecc644628d1fee203c))

## @lunora/testing [1.0.0-alpha.184](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.183...@lunora/testing@1.0.0-alpha.184) (2026-09-23)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.127
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.77
* **@lunora/server:** upgraded to 1.0.0-alpha.135
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.77
* **@lunora/do:** upgraded to 1.0.0-alpha.156
* **@lunora/observability:** upgraded to 1.0.0-alpha.86

## @lunora/testing [1.0.0-alpha.183](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.182...@lunora/testing@1.0.0-alpha.183) (2026-09-23)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.126

## @lunora/testing [1.0.0-alpha.182](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.181...@lunora/testing@1.0.0-alpha.182) (2026-09-23)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.125
* **@lunora/do:** upgraded to 1.0.0-alpha.155

## @lunora/testing [1.0.0-alpha.181](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.180...@lunora/testing@1.0.0-alpha.181) (2026-09-22)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.124
* **@lunora/server:** upgraded to 1.0.0-alpha.134
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.76
* **@lunora/do:** upgraded to 1.0.0-alpha.152
* **@lunora/observability:** upgraded to 1.0.0-alpha.85

## @lunora/testing [1.0.0-alpha.180](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.179...@lunora/testing@1.0.0-alpha.180) (2026-09-22)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.123
* **@lunora/server:** upgraded to 1.0.0-alpha.133
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.75
* **@lunora/do:** upgraded to 1.0.0-alpha.150
* **@lunora/observability:** upgraded to 1.0.0-alpha.84

## @lunora/testing [1.0.0-alpha.179](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.178...@lunora/testing@1.0.0-alpha.179) (2026-09-22)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.122

## @lunora/testing [1.0.0-alpha.178](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.177...@lunora/testing@1.0.0-alpha.178) (2026-09-22)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.120

## @lunora/testing [1.0.0-alpha.177](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.176...@lunora/testing@1.0.0-alpha.177) (2026-09-21)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.119
* **@lunora/server:** upgraded to 1.0.0-alpha.132
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.74
* **@lunora/do:** upgraded to 1.0.0-alpha.148
* **@lunora/observability:** upgraded to 1.0.0-alpha.83

## @lunora/testing [1.0.0-alpha.176](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.175...@lunora/testing@1.0.0-alpha.176) (2026-09-19)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.118
* **@lunora/server:** upgraded to 1.0.0-alpha.131
* **@lunora/do:** upgraded to 1.0.0-alpha.147

## @lunora/testing [1.0.0-alpha.175](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.174...@lunora/testing@1.0.0-alpha.175) (2026-09-19)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.117
* **@lunora/server:** upgraded to 1.0.0-alpha.130
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.73
* **@lunora/do:** upgraded to 1.0.0-alpha.146
* **@lunora/observability:** upgraded to 1.0.0-alpha.82

## @lunora/testing [1.0.0-alpha.174](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.173...@lunora/testing@1.0.0-alpha.174) (2026-09-13)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.116
* **@lunora/errors:** upgraded to 1.0.0-alpha.39
* **@lunora/mail:** upgraded to 1.0.0-alpha.84
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.76
* **@lunora/server:** upgraded to 1.0.0-alpha.129
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.72
* **@lunora/do:** upgraded to 1.0.0-alpha.144
* **@lunora/observability:** upgraded to 1.0.0-alpha.81

## @lunora/testing [1.0.0-alpha.173](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.172...@lunora/testing@1.0.0-alpha.173) (2026-09-13)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.115
* **@lunora/errors:** upgraded to 1.0.0-alpha.38
* **@lunora/mail:** upgraded to 1.0.0-alpha.83
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.75
* **@lunora/server:** upgraded to 1.0.0-alpha.128
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.71
* **@lunora/do:** upgraded to 1.0.0-alpha.143
* **@lunora/observability:** upgraded to 1.0.0-alpha.80

## @lunora/testing [1.0.0-alpha.172](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.171...@lunora/testing@1.0.0-alpha.172) (2026-09-13)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.114
* **@lunora/errors:** upgraded to 1.0.0-alpha.37
* **@lunora/mail:** upgraded to 1.0.0-alpha.82
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.74
* **@lunora/server:** upgraded to 1.0.0-alpha.127
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.70
* **@lunora/do:** upgraded to 1.0.0-alpha.142
* **@lunora/observability:** upgraded to 1.0.0-alpha.79

## @lunora/testing [1.0.0-alpha.171](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.170...@lunora/testing@1.0.0-alpha.171) (2026-09-12)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.113
* **@lunora/server:** upgraded to 1.0.0-alpha.126
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.69
* **@lunora/do:** upgraded to 1.0.0-alpha.141
* **@lunora/observability:** upgraded to 1.0.0-alpha.78

## @lunora/testing [1.0.0-alpha.170](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.169...@lunora/testing@1.0.0-alpha.170) (2026-09-12)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.112
* **@lunora/mail:** upgraded to 1.0.0-alpha.81
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.73
* **@lunora/server:** upgraded to 1.0.0-alpha.125
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.68
* **@lunora/do:** upgraded to 1.0.0-alpha.140
* **@lunora/observability:** upgraded to 1.0.0-alpha.77

## @lunora/testing [1.0.0-alpha.169](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.168...@lunora/testing@1.0.0-alpha.169) (2026-09-12)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.111
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.72
* **@lunora/server:** upgraded to 1.0.0-alpha.124
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.66
* **@lunora/do:** upgraded to 1.0.0-alpha.138
* **@lunora/observability:** upgraded to 1.0.0-alpha.76

## @lunora/testing [1.0.0-alpha.168](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.167...@lunora/testing@1.0.0-alpha.168) (2026-09-12)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.110
* **@lunora/server:** upgraded to 1.0.0-alpha.123
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.65
* **@lunora/do:** upgraded to 1.0.0-alpha.137
* **@lunora/observability:** upgraded to 1.0.0-alpha.75

## @lunora/testing [1.0.0-alpha.167](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.166...@lunora/testing@1.0.0-alpha.167) (2026-09-12)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.108
* **@lunora/errors:** upgraded to 1.0.0-alpha.36
* **@lunora/mail:** upgraded to 1.0.0-alpha.80
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.71
* **@lunora/server:** upgraded to 1.0.0-alpha.121
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.64
* **@lunora/do:** upgraded to 1.0.0-alpha.136
* **@lunora/observability:** upgraded to 1.0.0-alpha.74

## @lunora/testing [1.0.0-alpha.166](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.165...@lunora/testing@1.0.0-alpha.166) (2026-09-12)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.107
* **@lunora/mail:** upgraded to 1.0.0-alpha.79
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.70
* **@lunora/server:** upgraded to 1.0.0-alpha.120
* **@lunora/do:** upgraded to 1.0.0-alpha.135
* **@lunora/observability:** upgraded to 1.0.0-alpha.73

## @lunora/testing [1.0.0-alpha.165](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.164...@lunora/testing@1.0.0-alpha.165) (2026-09-11)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.106
* **@lunora/mail:** upgraded to 1.0.0-alpha.78
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.69
* **@lunora/server:** upgraded to 1.0.0-alpha.119
* **@lunora/do:** upgraded to 1.0.0-alpha.134
* **@lunora/observability:** upgraded to 1.0.0-alpha.72

## @lunora/testing [1.0.0-alpha.164](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.163...@lunora/testing@1.0.0-alpha.164) (2026-09-11)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.105
* **@lunora/mail:** upgraded to 1.0.0-alpha.77
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.68
* **@lunora/server:** upgraded to 1.0.0-alpha.118
* **@lunora/do:** upgraded to 1.0.0-alpha.133
* **@lunora/observability:** upgraded to 1.0.0-alpha.71

## @lunora/testing [1.0.0-alpha.163](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.162...@lunora/testing@1.0.0-alpha.163) (2026-09-10)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.104
* **@lunora/mail:** upgraded to 1.0.0-alpha.76
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.67
* **@lunora/server:** upgraded to 1.0.0-alpha.117
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.63
* **@lunora/do:** upgraded to 1.0.0-alpha.132
* **@lunora/observability:** upgraded to 1.0.0-alpha.70

## @lunora/testing [1.0.0-alpha.162](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.161...@lunora/testing@1.0.0-alpha.162) (2026-09-10)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.103
* **@lunora/mail:** upgraded to 1.0.0-alpha.75
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.66
* **@lunora/server:** upgraded to 1.0.0-alpha.116
* **@lunora/do:** upgraded to 1.0.0-alpha.131
* **@lunora/observability:** upgraded to 1.0.0-alpha.69

## @lunora/testing [1.0.0-alpha.161](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.160...@lunora/testing@1.0.0-alpha.161) (2026-09-08)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.102
* **@lunora/mail:** upgraded to 1.0.0-alpha.74
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.65
* **@lunora/server:** upgraded to 1.0.0-alpha.115
* **@lunora/do:** upgraded to 1.0.0-alpha.130
* **@lunora/observability:** upgraded to 1.0.0-alpha.68

## @lunora/testing [1.0.0-alpha.160](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.159...@lunora/testing@1.0.0-alpha.160) (2026-09-08)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.101
* **@lunora/mail:** upgraded to 1.0.0-alpha.73
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.64
* **@lunora/server:** upgraded to 1.0.0-alpha.114
* **@lunora/do:** upgraded to 1.0.0-alpha.129
* **@lunora/observability:** upgraded to 1.0.0-alpha.67

## @lunora/testing [1.0.0-alpha.159](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.158...@lunora/testing@1.0.0-alpha.159) (2026-09-08)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.100
* **@lunora/mail:** upgraded to 1.0.0-alpha.72
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.63
* **@lunora/server:** upgraded to 1.0.0-alpha.113
* **@lunora/do:** upgraded to 1.0.0-alpha.128
* **@lunora/observability:** upgraded to 1.0.0-alpha.66

## @lunora/testing [1.0.0-alpha.158](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.157...@lunora/testing@1.0.0-alpha.158) (2026-09-08)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.99
* **@lunora/mail:** upgraded to 1.0.0-alpha.71
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.62
* **@lunora/server:** upgraded to 1.0.0-alpha.112
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.62
* **@lunora/do:** upgraded to 1.0.0-alpha.127
* **@lunora/observability:** upgraded to 1.0.0-alpha.65

## @lunora/testing [1.0.0-alpha.157](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.156...@lunora/testing@1.0.0-alpha.157) (2026-09-08)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.98
* **@lunora/mail:** upgraded to 1.0.0-alpha.70
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.61
* **@lunora/server:** upgraded to 1.0.0-alpha.111
* **@lunora/do:** upgraded to 1.0.0-alpha.126
* **@lunora/observability:** upgraded to 1.0.0-alpha.64

## @lunora/testing [1.0.0-alpha.156](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.155...@lunora/testing@1.0.0-alpha.156) (2026-09-08)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.97
* **@lunora/mail:** upgraded to 1.0.0-alpha.69
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.60
* **@lunora/server:** upgraded to 1.0.0-alpha.110
* **@lunora/do:** upgraded to 1.0.0-alpha.125
* **@lunora/observability:** upgraded to 1.0.0-alpha.63

## @lunora/testing [1.0.0-alpha.155](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.154...@lunora/testing@1.0.0-alpha.155) (2026-09-07)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.96
* **@lunora/mail:** upgraded to 1.0.0-alpha.68
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.59
* **@lunora/server:** upgraded to 1.0.0-alpha.109
* **@lunora/do:** upgraded to 1.0.0-alpha.124
* **@lunora/observability:** upgraded to 1.0.0-alpha.62

## @lunora/testing [1.0.0-alpha.154](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.153...@lunora/testing@1.0.0-alpha.154) (2026-09-07)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.61
* **@lunora/do:** upgraded to 1.0.0-alpha.123
* **@lunora/observability:** upgraded to 1.0.0-alpha.61

## @lunora/testing [1.0.0-alpha.153](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.152...@lunora/testing@1.0.0-alpha.153) (2026-09-07)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.95
* **@lunora/errors:** upgraded to 1.0.0-alpha.35
* **@lunora/mail:** upgraded to 1.0.0-alpha.67
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.58
* **@lunora/server:** upgraded to 1.0.0-alpha.108
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.60
* **@lunora/do:** upgraded to 1.0.0-alpha.122
* **@lunora/observability:** upgraded to 1.0.0-alpha.60

## @lunora/testing [1.0.0-alpha.152](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.151...@lunora/testing@1.0.0-alpha.152) (2026-09-06)

### Bug Fixes

* **client,workflow,testing:** stop losing wire-decode failures ([#644](https://github.com/anolilab/lunora/issues/644)) ([9be24dd](https://github.com/anolilab/lunora/commit/9be24dd665af62e524375eda6ecdcb9d6f1a3572))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.94

## @lunora/testing [1.0.0-alpha.151](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.150...@lunora/testing@1.0.0-alpha.151) (2026-09-06)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.93
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.57
* **@lunora/server:** upgraded to 1.0.0-alpha.107

## @lunora/testing [1.0.0-alpha.150](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.149...@lunora/testing@1.0.0-alpha.150) (2026-09-06)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.92
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.56
* **@lunora/server:** upgraded to 1.0.0-alpha.106

## @lunora/testing [1.0.0-alpha.149](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.148...@lunora/testing@1.0.0-alpha.149) (2026-09-06)

### ⚠ BREAKING CHANGES

* **shard-engine:** `aggregate`/`groupBy` now refuse a `v.any()` / `v.union()` /
`v.from()` column instead of reducing it. Declare an `aggregateIndex` covering
the `(by, field, op)`, or narrow the column's validator.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* refactor(shard-engine): drop readCdcChanges' inert table filter

The `tables` option narrowed the page to a set of tables, and its docblock said
the shape/poke path read one filtered page per flush. Nothing passed it: both
production callers (`cdc-retention.ts`, `shard-do.ts`) pass `{ limit, sinceSeq }`
only, and the shape/poke path goes through `readCdcChangeKeys`, which takes a
single `table` and returns keys without post-images. The only thing exercising
the option was its own unit test.

It could not simply be wired up either. `tableInClause` binds one parameter per
table name against workerd's cap of 100, unchunked — its sibling
`cdcTouchesTables` chunks at 90 for exactly that reason. And chunking is not the
same shape here: `cdcTouchesTables` is an existence probe that may answer from
any chunk, while this is an ordered, LIMIT-ed page — chunks would have to be
merged back into commit order with the cursor re-derived from the merge, or the
page truncates at whichever chunk filled `limit` first.

So the option goes, the docblock says what the reader actually does, and
`tableInClause` now takes a non-empty set so the parameter cap stays one call
site away rather than one argument. Its test asserts the interleaving a
table-dropping reader would break — a single-table log looks right either way.
* **shard-engine:** `readCdcChanges` no longer accepts `options.tables`. Read one
table's changes through `readCdcChangeKeys`.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

### Bug Fixes

* **shard-engine:** reach global rows through their own by-id facade ([#626](https://github.com/anolilab/lunora/issues/626)) ([7eb4033](https://github.com/anolilab/lunora/commit/7eb40330e4d269918a8dbf8d19323826f6fe1e07))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.91
* **@lunora/errors:** upgraded to 1.0.0-alpha.33
* **@lunora/mail:** upgraded to 1.0.0-alpha.65
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.54
* **@lunora/server:** upgraded to 1.0.0-alpha.105
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.58
* **@lunora/do:** upgraded to 1.0.0-alpha.121
* **@lunora/observability:** upgraded to 1.0.0-alpha.59

## @lunora/testing [1.0.0-alpha.148](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.147...@lunora/testing@1.0.0-alpha.148) (2026-09-05)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.90
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.53
* **@lunora/server:** upgraded to 1.0.0-alpha.104
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.57
* **@lunora/do:** upgraded to 1.0.0-alpha.120
* **@lunora/observability:** upgraded to 1.0.0-alpha.58

## @lunora/testing [1.0.0-alpha.147](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.146...@lunora/testing@1.0.0-alpha.147) (2026-09-05)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.89
* **@lunora/errors:** upgraded to 1.0.0-alpha.32
* **@lunora/mail:** upgraded to 1.0.0-alpha.64
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.52
* **@lunora/server:** upgraded to 1.0.0-alpha.103
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.56
* **@lunora/do:** upgraded to 1.0.0-alpha.118
* **@lunora/observability:** upgraded to 1.0.0-alpha.57

## @lunora/testing [1.0.0-alpha.146](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.145...@lunora/testing@1.0.0-alpha.146) (2026-09-04)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.87
* **@lunora/mail:** upgraded to 1.0.0-alpha.63

## @lunora/testing [1.0.0-alpha.145](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.144...@lunora/testing@1.0.0-alpha.145) (2026-09-04)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.86

## @lunora/testing [1.0.0-alpha.144](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.143...@lunora/testing@1.0.0-alpha.144) (2026-09-04)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.85
* **@lunora/errors:** upgraded to 1.0.0-alpha.31
* **@lunora/mail:** upgraded to 1.0.0-alpha.62
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.51
* **@lunora/server:** upgraded to 1.0.0-alpha.102
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.55
* **@lunora/do:** upgraded to 1.0.0-alpha.117
* **@lunora/observability:** upgraded to 1.0.0-alpha.56

## @lunora/testing [1.0.0-alpha.143](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.142...@lunora/testing@1.0.0-alpha.143) (2026-09-03)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.84
* **@lunora/server:** upgraded to 1.0.0-alpha.101
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.54
* **@lunora/do:** upgraded to 1.0.0-alpha.116
* **@lunora/observability:** upgraded to 1.0.0-alpha.55

## @lunora/testing [1.0.0-alpha.142](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.141...@lunora/testing@1.0.0-alpha.142) (2026-09-03)

### ⚠ BREAKING CHANGES

* 34 public API changes across mail, storage, payment, replica,
studio, workflow, agent, codegen, cli and the shard runtime. The full list is in

### Bug Fixes

* audit rounds 7-11 ([#579](https://github.com/anolilab/lunora/issues/579)) ([224a42a](https://github.com/anolilab/lunora/commit/224a42a741f524e0110da55917c79fd08c90a885))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.83
* **@lunora/errors:** upgraded to 1.0.0-alpha.30
* **@lunora/mail:** upgraded to 1.0.0-alpha.61
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.50
* **@lunora/server:** upgraded to 1.0.0-alpha.100
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.53
* **@lunora/do:** upgraded to 1.0.0-alpha.115
* **@lunora/observability:** upgraded to 1.0.0-alpha.54

## @lunora/testing [1.0.0-alpha.141](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.140...@lunora/testing@1.0.0-alpha.141) (2026-09-02)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.82
* **@lunora/mail:** upgraded to 1.0.0-alpha.60

## @lunora/testing [1.0.0-alpha.140](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.139...@lunora/testing@1.0.0-alpha.140) (2026-09-02)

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

* **@lunora/agent:** upgraded to 1.0.0-alpha.81
* **@lunora/errors:** upgraded to 1.0.0-alpha.29
* **@lunora/mail:** upgraded to 1.0.0-alpha.59
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.49
* **@lunora/server:** upgraded to 1.0.0-alpha.99
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.52
* **@lunora/do:** upgraded to 1.0.0-alpha.114
* **@lunora/observability:** upgraded to 1.0.0-alpha.53

## @lunora/testing [1.0.0-alpha.139](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.138...@lunora/testing@1.0.0-alpha.139) (2026-09-01)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.80
* **@lunora/errors:** upgraded to 1.0.0-alpha.28
* **@lunora/mail:** upgraded to 1.0.0-alpha.58
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.48
* **@lunora/server:** upgraded to 1.0.0-alpha.98
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.51
* **@lunora/do:** upgraded to 1.0.0-alpha.113
* **@lunora/observability:** upgraded to 1.0.0-alpha.52

## @lunora/testing [1.0.0-alpha.138](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.137...@lunora/testing@1.0.0-alpha.138) (2026-09-01)

### ⚠ BREAKING CHANGES

* **shard-engine:** close round-3 audit findings across the data path, guards, mirrors and tests (#541)

### Bug Fixes

* **shard-engine:** close round-3 audit findings across the data path, guards, mirrors and tests ([#541](https://github.com/anolilab/lunora/issues/541)) ([dfc2d4d](https://github.com/anolilab/lunora/commit/dfc2d4d07bf8f67214122dc7f14d83a9b1533d07))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.79
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.47
* **@lunora/server:** upgraded to 1.0.0-alpha.97
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.50
* **@lunora/do:** upgraded to 1.0.0-alpha.112
* **@lunora/observability:** upgraded to 1.0.0-alpha.51

## @lunora/testing [1.0.0-alpha.137](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.136...@lunora/testing@1.0.0-alpha.137) (2026-09-01)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.78
* **@lunora/errors:** upgraded to 1.0.0-alpha.27
* **@lunora/mail:** upgraded to 1.0.0-alpha.57
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.46
* **@lunora/server:** upgraded to 1.0.0-alpha.96
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.49
* **@lunora/do:** upgraded to 1.0.0-alpha.111
* **@lunora/observability:** upgraded to 1.0.0-alpha.50

## @lunora/testing [1.0.0-alpha.136](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.135...@lunora/testing@1.0.0-alpha.136) (2026-08-31)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.77
* **@lunora/mail:** upgraded to 1.0.0-alpha.56
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.45
* **@lunora/server:** upgraded to 1.0.0-alpha.95
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.48
* **@lunora/do:** upgraded to 1.0.0-alpha.110
* **@lunora/observability:** upgraded to 1.0.0-alpha.49

## @lunora/testing [1.0.0-alpha.135](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.134...@lunora/testing@1.0.0-alpha.135) (2026-08-30)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.76
* **@lunora/server:** upgraded to 1.0.0-alpha.94

## @lunora/testing [1.0.0-alpha.134](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.133...@lunora/testing@1.0.0-alpha.134) (2026-08-30)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.75

## @lunora/testing [1.0.0-alpha.133](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.132...@lunora/testing@1.0.0-alpha.133) (2026-08-29)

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

* **@lunora/agent:** upgraded to 1.0.0-alpha.74
* **@lunora/errors:** upgraded to 1.0.0-alpha.26
* **@lunora/mail:** upgraded to 1.0.0-alpha.55
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.44
* **@lunora/server:** upgraded to 1.0.0-alpha.93
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.47
* **@lunora/do:** upgraded to 1.0.0-alpha.109
* **@lunora/observability:** upgraded to 1.0.0-alpha.48

## @lunora/testing [1.0.0-alpha.132](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.131...@lunora/testing@1.0.0-alpha.132) (2026-08-28)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.73
* **@lunora/errors:** upgraded to 1.0.0-alpha.25
* **@lunora/mail:** upgraded to 1.0.0-alpha.54
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.43
* **@lunora/server:** upgraded to 1.0.0-alpha.92
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.46
* **@lunora/do:** upgraded to 1.0.0-alpha.108
* **@lunora/observability:** upgraded to 1.0.0-alpha.47

## @lunora/testing [1.0.0-alpha.131](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.130...@lunora/testing@1.0.0-alpha.131) (2026-08-28)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.72
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.42
* **@lunora/server:** upgraded to 1.0.0-alpha.91
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.45
* **@lunora/do:** upgraded to 1.0.0-alpha.107
* **@lunora/observability:** upgraded to 1.0.0-alpha.46

## @lunora/testing [1.0.0-alpha.130](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.129...@lunora/testing@1.0.0-alpha.130) (2026-08-27)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.71
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.41
* **@lunora/server:** upgraded to 1.0.0-alpha.90
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.44
* **@lunora/do:** upgraded to 1.0.0-alpha.106
* **@lunora/observability:** upgraded to 1.0.0-alpha.45

## @lunora/testing [1.0.0-alpha.129](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.128...@lunora/testing@1.0.0-alpha.129) (2026-08-27)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.70
* **@lunora/server:** upgraded to 1.0.0-alpha.89

## @lunora/testing [1.0.0-alpha.128](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.127...@lunora/testing@1.0.0-alpha.128) (2026-08-27)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.69
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.40
* **@lunora/server:** upgraded to 1.0.0-alpha.88
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.43
* **@lunora/do:** upgraded to 1.0.0-alpha.105
* **@lunora/observability:** upgraded to 1.0.0-alpha.44

## @lunora/testing [1.0.0-alpha.127](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.126...@lunora/testing@1.0.0-alpha.127) (2026-08-27)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.42
* **@lunora/do:** upgraded to 1.0.0-alpha.103
* **@lunora/observability:** upgraded to 1.0.0-alpha.43

## @lunora/testing [1.0.0-alpha.126](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.125...@lunora/testing@1.0.0-alpha.126) (2026-08-26)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.41
* **@lunora/do:** upgraded to 1.0.0-alpha.102
* **@lunora/observability:** upgraded to 1.0.0-alpha.42

## @lunora/testing [1.0.0-alpha.125](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.124...@lunora/testing@1.0.0-alpha.125) (2026-08-26)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.68
* **@lunora/server:** upgraded to 1.0.0-alpha.87
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.40
* **@lunora/do:** upgraded to 1.0.0-alpha.101
* **@lunora/observability:** upgraded to 1.0.0-alpha.41

## @lunora/testing [1.0.0-alpha.124](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.123...@lunora/testing@1.0.0-alpha.124) (2026-08-26)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.67
* **@lunora/server:** upgraded to 1.0.0-alpha.86

## @lunora/testing [1.0.0-alpha.123](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.122...@lunora/testing@1.0.0-alpha.123) (2026-08-26)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.66
* **@lunora/server:** upgraded to 1.0.0-alpha.85

## @lunora/testing [1.0.0-alpha.122](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.121...@lunora/testing@1.0.0-alpha.122) (2026-08-26)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.65
* **@lunora/errors:** upgraded to 1.0.0-alpha.24
* **@lunora/mail:** upgraded to 1.0.0-alpha.53
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.39
* **@lunora/server:** upgraded to 1.0.0-alpha.84
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.39
* **@lunora/do:** upgraded to 1.0.0-alpha.100
* **@lunora/observability:** upgraded to 1.0.0-alpha.40

## @lunora/testing [1.0.0-alpha.121](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.120...@lunora/testing@1.0.0-alpha.121) (2026-08-26)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.64
* **@lunora/errors:** upgraded to 1.0.0-alpha.23
* **@lunora/mail:** upgraded to 1.0.0-alpha.52
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.38
* **@lunora/server:** upgraded to 1.0.0-alpha.83
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.38
* **@lunora/do:** upgraded to 1.0.0-alpha.99
* **@lunora/observability:** upgraded to 1.0.0-alpha.39

## @lunora/testing [1.0.0-alpha.120](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.119...@lunora/testing@1.0.0-alpha.120) (2026-08-25)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.63
* **@lunora/server:** upgraded to 1.0.0-alpha.82
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.37
* **@lunora/do:** upgraded to 1.0.0-alpha.98
* **@lunora/observability:** upgraded to 1.0.0-alpha.38

## @lunora/testing [1.0.0-alpha.119](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.118...@lunora/testing@1.0.0-alpha.119) (2026-08-25)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.62
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.37
* **@lunora/server:** upgraded to 1.0.0-alpha.81
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.36
* **@lunora/do:** upgraded to 1.0.0-alpha.97
* **@lunora/observability:** upgraded to 1.0.0-alpha.37

## @lunora/testing [1.0.0-alpha.118](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.117...@lunora/testing@1.0.0-alpha.118) (2026-08-25)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.35
* **@lunora/do:** upgraded to 1.0.0-alpha.96
* **@lunora/observability:** upgraded to 1.0.0-alpha.36

## @lunora/testing [1.0.0-alpha.117](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.116...@lunora/testing@1.0.0-alpha.117) (2026-08-24)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.61
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.36
* **@lunora/server:** upgraded to 1.0.0-alpha.80
* **@lunora/do:** upgraded to 1.0.0-alpha.95

## @lunora/testing [1.0.0-alpha.116](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.115...@lunora/testing@1.0.0-alpha.116) (2026-08-23)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.60
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.35
* **@lunora/server:** upgraded to 1.0.0-alpha.79
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.34
* **@lunora/do:** upgraded to 1.0.0-alpha.93
* **@lunora/observability:** upgraded to 1.0.0-alpha.34

## @lunora/testing [1.0.0-alpha.115](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.114...@lunora/testing@1.0.0-alpha.115) (2026-08-21)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.33
* **@lunora/do:** upgraded to 1.0.0-alpha.92
* **@lunora/observability:** upgraded to 1.0.0-alpha.33

## @lunora/testing [1.0.0-alpha.114](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.113...%40lunora%2Ftesting%401.0.0-alpha.114) (2026-08-19)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.32
* **@lunora/do:** upgraded to 1.0.0-alpha.91
* **@lunora/observability:** upgraded to 1.0.0-alpha.32

## @lunora/testing [1.0.0-alpha.113](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.112...%40lunora%2Ftesting%401.0.0-alpha.113) (2026-08-18)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.59
* **@lunora/mail:** upgraded to 1.0.0-alpha.51
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.34
* **@lunora/server:** upgraded to 1.0.0-alpha.78
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.31
* **@lunora/do:** upgraded to 1.0.0-alpha.90
* **@lunora/observability:** upgraded to 1.0.0-alpha.31

## @lunora/testing [1.0.0-alpha.112](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.111...%40lunora%2Ftesting%401.0.0-alpha.112) (2026-08-18)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.58
* **@lunora/server:** upgraded to 1.0.0-alpha.77
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.30
* **@lunora/do:** upgraded to 1.0.0-alpha.89
* **@lunora/observability:** upgraded to 1.0.0-alpha.30

## @lunora/testing [1.0.0-alpha.111](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.110...%40lunora%2Ftesting%401.0.0-alpha.111) (2026-08-18)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.57
* **@lunora/server:** upgraded to 1.0.0-alpha.76

## @lunora/testing [1.0.0-alpha.110](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.109...%40lunora%2Ftesting%401.0.0-alpha.110) (2026-08-15)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.56
* **@lunora/server:** upgraded to 1.0.0-alpha.75
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.29
* **@lunora/do:** upgraded to 1.0.0-alpha.88
* **@lunora/observability:** upgraded to 1.0.0-alpha.29

## @lunora/testing [1.0.0-alpha.109](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.108...%40lunora%2Ftesting%401.0.0-alpha.109) (2026-08-14)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.55
* **@lunora/errors:** upgraded to 1.0.0-alpha.22
* **@lunora/mail:** upgraded to 1.0.0-alpha.50
* **@lunora/server:** upgraded to 1.0.0-alpha.74
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.28
* **@lunora/do:** upgraded to 1.0.0-alpha.86
* **@lunora/observability:** upgraded to 1.0.0-alpha.28

## @lunora/testing [1.0.0-alpha.108](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.107...%40lunora%2Ftesting%401.0.0-alpha.108) (2026-08-12)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.54
* **@lunora/mail:** upgraded to 1.0.0-alpha.49
* **@lunora/server:** upgraded to 1.0.0-alpha.73
* **@lunora/do:** upgraded to 1.0.0-alpha.85
* **@lunora/observability:** upgraded to 1.0.0-alpha.27

## @lunora/testing [1.0.0-alpha.107](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.106...%40lunora%2Ftesting%401.0.0-alpha.107) (2026-08-11)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.53
* **@lunora/server:** upgraded to 1.0.0-alpha.72
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.27
* **@lunora/do:** upgraded to 1.0.0-alpha.84
* **@lunora/observability:** upgraded to 1.0.0-alpha.26

## @lunora/testing [1.0.0-alpha.106](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.105...%40lunora%2Ftesting%401.0.0-alpha.106) (2026-08-11)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.26
* **@lunora/do:** upgraded to 1.0.0-alpha.83
* **@lunora/observability:** upgraded to 1.0.0-alpha.25

## @lunora/testing [1.0.0-alpha.105](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.104...%40lunora%2Ftesting%401.0.0-alpha.105) (2026-08-11)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.52
* **@lunora/errors:** upgraded to 1.0.0-alpha.21
* **@lunora/mail:** upgraded to 1.0.0-alpha.48
* **@lunora/server:** upgraded to 1.0.0-alpha.71
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.25
* **@lunora/do:** upgraded to 1.0.0-alpha.82
* **@lunora/observability:** upgraded to 1.0.0-alpha.24

## @lunora/testing [1.0.0-alpha.104](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.103...%40lunora%2Ftesting%401.0.0-alpha.104) (2026-08-10)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.51
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.24
* **@lunora/do:** upgraded to 1.0.0-alpha.81
* **@lunora/observability:** upgraded to 1.0.0-alpha.23

## @lunora/testing [1.0.0-alpha.103](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.102...%40lunora%2Ftesting%401.0.0-alpha.103) (2026-08-10)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.50
* **@lunora/server:** upgraded to 1.0.0-alpha.70
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.23
* **@lunora/do:** upgraded to 1.0.0-alpha.80
* **@lunora/observability:** upgraded to 1.0.0-alpha.22

## @lunora/testing [1.0.0-alpha.102](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.101...%40lunora%2Ftesting%401.0.0-alpha.102) (2026-08-09)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.49
* **@lunora/errors:** upgraded to 1.0.0-alpha.18
* **@lunora/mail:** upgraded to 1.0.0-alpha.45
* **@lunora/server:** upgraded to 1.0.0-alpha.68
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.20
* **@lunora/do:** upgraded to 1.0.0-alpha.79
* **@lunora/observability:** upgraded to 1.0.0-alpha.20

## @lunora/testing [1.0.0-alpha.101](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.100...%40lunora%2Ftesting%401.0.0-alpha.101) (2026-08-09)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.19
* **@lunora/do:** upgraded to 1.0.0-alpha.77
* **@lunora/observability:** upgraded to 1.0.0-alpha.18

## @lunora/testing [1.0.0-alpha.100](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.99...%40lunora%2Ftesting%401.0.0-alpha.100) (2026-08-09)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.48
* **@lunora/errors:** upgraded to 1.0.0-alpha.17
* **@lunora/mail:** upgraded to 1.0.0-alpha.44
* **@lunora/server:** upgraded to 1.0.0-alpha.67
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.18
* **@lunora/do:** upgraded to 1.0.0-alpha.76
* **@lunora/observability:** upgraded to 1.0.0-alpha.17

## @lunora/testing [1.0.0-alpha.99](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.98...%40lunora%2Ftesting%401.0.0-alpha.99) (2026-08-08)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.17
* **@lunora/do:** upgraded to 1.0.0-alpha.75
* **@lunora/observability:** upgraded to 1.0.0-alpha.16

## @lunora/testing [1.0.0-alpha.98](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.97...%40lunora%2Ftesting%401.0.0-alpha.98) (2026-08-08)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.47

## @lunora/testing [1.0.0-alpha.97](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.96...%40lunora%2Ftesting%401.0.0-alpha.97) (2026-08-07)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.46
* **@lunora/server:** upgraded to 1.0.0-alpha.66
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.16
* **@lunora/do:** upgraded to 1.0.0-alpha.73
* **@lunora/observability:** upgraded to 1.0.0-alpha.15

## @lunora/testing [1.0.0-alpha.96](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.95...%40lunora%2Ftesting%401.0.0-alpha.96) (2026-08-07)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.45
* **@lunora/server:** upgraded to 1.0.0-alpha.65
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.15
* **@lunora/do:** upgraded to 1.0.0-alpha.72
* **@lunora/observability:** upgraded to 1.0.0-alpha.14

## @lunora/testing [1.0.0-alpha.95](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.94...%40lunora%2Ftesting%401.0.0-alpha.95) (2026-08-07)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.44
* **@lunora/errors:** upgraded to 1.0.0-alpha.16
* **@lunora/mail:** upgraded to 1.0.0-alpha.43
* **@lunora/server:** upgraded to 1.0.0-alpha.64
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.14
* **@lunora/do:** upgraded to 1.0.0-alpha.71
* **@lunora/observability:** upgraded to 1.0.0-alpha.13

## @lunora/testing [1.0.0-alpha.94](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.93...%40lunora%2Ftesting%401.0.0-alpha.94) (2026-08-07)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.43
* **@lunora/errors:** upgraded to 1.0.0-alpha.15
* **@lunora/mail:** upgraded to 1.0.0-alpha.42
* **@lunora/server:** upgraded to 1.0.0-alpha.63
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.13
* **@lunora/do:** upgraded to 1.0.0-alpha.70
* **@lunora/observability:** upgraded to 1.0.0-alpha.12

## @lunora/testing [1.0.0-alpha.93](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.92...%40lunora%2Ftesting%401.0.0-alpha.93) (2026-08-04)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.42

## @lunora/testing [1.0.0-alpha.92](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.91...%40lunora%2Ftesting%401.0.0-alpha.92) (2026-08-04)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.12
* **@lunora/do:** upgraded to 1.0.0-alpha.69
* **@lunora/observability:** upgraded to 1.0.0-alpha.11

## @lunora/testing [1.0.0-alpha.91](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.90...%40lunora%2Ftesting%401.0.0-alpha.91) (2026-08-04)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.41
* **@lunora/errors:** upgraded to 1.0.0-alpha.14
* **@lunora/mail:** upgraded to 1.0.0-alpha.41
* **@lunora/server:** upgraded to 1.0.0-alpha.62
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.11
* **@lunora/do:** upgraded to 1.0.0-alpha.68
* **@lunora/observability:** upgraded to 1.0.0-alpha.10

## @lunora/testing [1.0.0-alpha.90](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.89...%40lunora%2Ftesting%401.0.0-alpha.90) (2026-08-04)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.40
* **@lunora/server:** upgraded to 1.0.0-alpha.61

## @lunora/testing [1.0.0-alpha.89](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.88...%40lunora%2Ftesting%401.0.0-alpha.89) (2026-08-04)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.39
* **@lunora/errors:** upgraded to 1.0.0-alpha.13
* **@lunora/mail:** upgraded to 1.0.0-alpha.40
* **@lunora/server:** upgraded to 1.0.0-alpha.60
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.10
* **@lunora/do:** upgraded to 1.0.0-alpha.67
* **@lunora/observability:** upgraded to 1.0.0-alpha.9

## @lunora/testing [1.0.0-alpha.88](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.87...%40lunora%2Ftesting%401.0.0-alpha.88) (2026-08-04)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.9
* **@lunora/do:** upgraded to 1.0.0-alpha.66
* **@lunora/observability:** upgraded to 1.0.0-alpha.8

## @lunora/testing [1.0.0-alpha.87](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.86...%40lunora%2Ftesting%401.0.0-alpha.87) (2026-08-03)


### Dependencies

* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.8
* **@lunora/do:** upgraded to 1.0.0-alpha.65
* **@lunora/observability:** upgraded to 1.0.0-alpha.7

## @lunora/testing [1.0.0-alpha.86](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.85...%40lunora%2Ftesting%401.0.0-alpha.86) (2026-08-03)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.38
* **@lunora/server:** upgraded to 1.0.0-alpha.59

## @lunora/testing [1.0.0-alpha.85](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.84...%40lunora%2Ftesting%401.0.0-alpha.85) (2026-08-02)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.37
* **@lunora/server:** upgraded to 1.0.0-alpha.58
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.7
* **@lunora/do:** upgraded to 1.0.0-alpha.64
* **@lunora/observability:** upgraded to 1.0.0-alpha.6

## @lunora/testing [1.0.0-alpha.84](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.83...%40lunora%2Ftesting%401.0.0-alpha.84) (2026-08-02)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.36
* **@lunora/server:** upgraded to 1.0.0-alpha.57
* **@lunora/do:** upgraded to 1.0.0-alpha.62
* **@lunora/observability:** upgraded to 1.0.0-alpha.5

## @lunora/testing [1.0.0-alpha.83](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.82...%40lunora%2Ftesting%401.0.0-alpha.83) (2026-07-31)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.35
* **@lunora/server:** upgraded to 1.0.0-alpha.56
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.4
* **@lunora/do:** upgraded to 1.0.0-alpha.61
* **@lunora/observability:** upgraded to 1.0.0-alpha.4

## @lunora/testing [1.0.0-alpha.82](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.81...%40lunora%2Ftesting%401.0.0-alpha.82) (2026-07-31)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.34
* **@lunora/errors:** upgraded to 1.0.0-alpha.10
* **@lunora/mail:** upgraded to 1.0.0-alpha.37
* **@lunora/server:** upgraded to 1.0.0-alpha.55
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.3
* **@lunora/do:** upgraded to 1.0.0-alpha.60
* **@lunora/observability:** upgraded to 1.0.0-alpha.3

## @lunora/testing [1.0.0-alpha.81](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.80...%40lunora%2Ftesting%401.0.0-alpha.81) (2026-07-31)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.33
* **@lunora/server:** upgraded to 1.0.0-alpha.54
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.2
* **@lunora/do:** upgraded to 1.0.0-alpha.59
* **@lunora/observability:** upgraded to 1.0.0-alpha.2

## @lunora/testing [1.0.0-alpha.80](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.79...%40lunora%2Ftesting%401.0.0-alpha.80) (2026-07-30)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.32
* **@lunora/server:** upgraded to 1.0.0-alpha.53
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.1
* **@lunora/do:** upgraded to 1.0.0-alpha.58
* **@lunora/observability:** upgraded to 1.0.0-alpha.1

## @lunora/testing [1.0.0-alpha.79](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.78...%40lunora%2Ftesting%401.0.0-alpha.79) (2026-07-30)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.31
* **@lunora/do:** upgraded to 1.0.0-alpha.56
* **@lunora/server:** upgraded to 1.0.0-alpha.52

## @lunora/testing [1.0.0-alpha.78](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.77...%40lunora%2Ftesting%401.0.0-alpha.78) (2026-07-29)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.55

## @lunora/testing [1.0.0-alpha.77](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.76...%40lunora%2Ftesting%401.0.0-alpha.77) (2026-07-28)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.54

## @lunora/testing [1.0.0-alpha.76](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.75...%40lunora%2Ftesting%401.0.0-alpha.76) (2026-07-28)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.30
* **@lunora/do:** upgraded to 1.0.0-alpha.53
* **@lunora/errors:** upgraded to 1.0.0-alpha.9
* **@lunora/mail:** upgraded to 1.0.0-alpha.36
* **@lunora/server:** upgraded to 1.0.0-alpha.51

## @lunora/testing [1.0.0-alpha.75](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.74...%40lunora%2Ftesting%401.0.0-alpha.75) (2026-07-28)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.29
* **@lunora/mail:** upgraded to 1.0.0-alpha.35
* **@lunora/server:** upgraded to 1.0.0-alpha.50

## @lunora/testing [1.0.0-alpha.74](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.73...%40lunora%2Ftesting%401.0.0-alpha.74) (2026-07-27)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.28
* **@lunora/mail:** upgraded to 1.0.0-alpha.34
* **@lunora/server:** upgraded to 1.0.0-alpha.49

## @lunora/testing [1.0.0-alpha.73](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.72...%40lunora%2Ftesting%401.0.0-alpha.73) (2026-07-27)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.27
* **@lunora/mail:** upgraded to 1.0.0-alpha.33
* **@lunora/server:** upgraded to 1.0.0-alpha.48

## @lunora/testing [1.0.0-alpha.72](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.71...%40lunora%2Ftesting%401.0.0-alpha.72) (2026-07-27)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.26
* **@lunora/do:** upgraded to 1.0.0-alpha.52
* **@lunora/mail:** upgraded to 1.0.0-alpha.32
* **@lunora/server:** upgraded to 1.0.0-alpha.47

## @lunora/testing [1.0.0-alpha.71](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.70...%40lunora%2Ftesting%401.0.0-alpha.71) (2026-07-27)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.25
* **@lunora/mail:** upgraded to 1.0.0-alpha.31
* **@lunora/server:** upgraded to 1.0.0-alpha.46

## @lunora/testing [1.0.0-alpha.70](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.69...%40lunora%2Ftesting%401.0.0-alpha.70) (2026-07-27)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.24
* **@lunora/do:** upgraded to 1.0.0-alpha.51
* **@lunora/mail:** upgraded to 1.0.0-alpha.30
* **@lunora/server:** upgraded to 1.0.0-alpha.45

## @lunora/testing [1.0.0-alpha.69](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.68...%40lunora%2Ftesting%401.0.0-alpha.69) (2026-07-27)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.23
* **@lunora/do:** upgraded to 1.0.0-alpha.50
* **@lunora/mail:** upgraded to 1.0.0-alpha.29
* **@lunora/server:** upgraded to 1.0.0-alpha.44

## @lunora/testing [1.0.0-alpha.68](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.67...%40lunora%2Ftesting%401.0.0-alpha.68) (2026-07-27)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.22
* **@lunora/mail:** upgraded to 1.0.0-alpha.28
* **@lunora/server:** upgraded to 1.0.0-alpha.43

## @lunora/testing [1.0.0-alpha.67](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.66...%40lunora%2Ftesting%401.0.0-alpha.67) (2026-07-27)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.21
* **@lunora/mail:** upgraded to 1.0.0-alpha.27
* **@lunora/server:** upgraded to 1.0.0-alpha.42

## @lunora/testing [1.0.0-alpha.66](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.65...%40lunora%2Ftesting%401.0.0-alpha.66) (2026-07-27)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.20
* **@lunora/mail:** upgraded to 1.0.0-alpha.26
* **@lunora/server:** upgraded to 1.0.0-alpha.41

## @lunora/testing [1.0.0-alpha.65](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.64...%40lunora%2Ftesting%401.0.0-alpha.65) (2026-07-26)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.19
* **@lunora/mail:** upgraded to 1.0.0-alpha.25
* **@lunora/server:** upgraded to 1.0.0-alpha.40

## @lunora/testing [1.0.0-alpha.64](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.63...%40lunora%2Ftesting%401.0.0-alpha.64) (2026-07-26)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.18
* **@lunora/mail:** upgraded to 1.0.0-alpha.24
* **@lunora/server:** upgraded to 1.0.0-alpha.39

## @lunora/testing [1.0.0-alpha.63](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.62...%40lunora%2Ftesting%401.0.0-alpha.63) (2026-07-26)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.17
* **@lunora/mail:** upgraded to 1.0.0-alpha.23
* **@lunora/server:** upgraded to 1.0.0-alpha.38

## @lunora/testing [1.0.0-alpha.62](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.61...%40lunora%2Ftesting%401.0.0-alpha.62) (2026-07-26)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.16
* **@lunora/do:** upgraded to 1.0.0-alpha.49
* **@lunora/mail:** upgraded to 1.0.0-alpha.22
* **@lunora/server:** upgraded to 1.0.0-alpha.37

## @lunora/testing [1.0.0-alpha.61](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.60...%40lunora%2Ftesting%401.0.0-alpha.61) (2026-07-26)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.15
* **@lunora/do:** upgraded to 1.0.0-alpha.48
* **@lunora/mail:** upgraded to 1.0.0-alpha.21
* **@lunora/server:** upgraded to 1.0.0-alpha.36

## @lunora/testing [1.0.0-alpha.60](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.59...%40lunora%2Ftesting%401.0.0-alpha.60) (2026-07-26)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.14
* **@lunora/mail:** upgraded to 1.0.0-alpha.20
* **@lunora/server:** upgraded to 1.0.0-alpha.35

## @lunora/testing [1.0.0-alpha.59](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.58...%40lunora%2Ftesting%401.0.0-alpha.59) (2026-07-25)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.13
* **@lunora/mail:** upgraded to 1.0.0-alpha.19
* **@lunora/server:** upgraded to 1.0.0-alpha.34

## @lunora/testing [1.0.0-alpha.58](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.57...%40lunora%2Ftesting%401.0.0-alpha.58) (2026-07-25)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.47

## @lunora/testing [1.0.0-alpha.57](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.56...%40lunora%2Ftesting%401.0.0-alpha.57) (2026-07-25)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.12
* **@lunora/do:** upgraded to 1.0.0-alpha.46
* **@lunora/server:** upgraded to 1.0.0-alpha.33

## @lunora/testing [1.0.0-alpha.56](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.55...%40lunora%2Ftesting%401.0.0-alpha.56) (2026-07-25)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.11
* **@lunora/do:** upgraded to 1.0.0-alpha.45
* **@lunora/server:** upgraded to 1.0.0-alpha.32

## @lunora/testing [1.0.0-alpha.55](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.54...%40lunora%2Ftesting%401.0.0-alpha.55) (2026-07-25)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.10
* **@lunora/do:** upgraded to 1.0.0-alpha.44
* **@lunora/errors:** upgraded to 1.0.0-alpha.8
* **@lunora/mail:** upgraded to 1.0.0-alpha.18
* **@lunora/server:** upgraded to 1.0.0-alpha.31

## @lunora/testing [1.0.0-alpha.54](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.53...%40lunora%2Ftesting%401.0.0-alpha.54) (2026-07-24)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.43

## @lunora/testing [1.0.0-alpha.53](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.52...%40lunora%2Ftesting%401.0.0-alpha.53) (2026-07-24)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.42

## @lunora/testing [1.0.0-alpha.52](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.51...%40lunora%2Ftesting%401.0.0-alpha.52) (2026-07-23)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.9
* **@lunora/server:** upgraded to 1.0.0-alpha.30

## @lunora/testing [1.0.0-alpha.51](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.50...%40lunora%2Ftesting%401.0.0-alpha.51) (2026-07-22)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.8

## @lunora/testing [1.0.0-alpha.50](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.49...%40lunora%2Ftesting%401.0.0-alpha.50) (2026-07-22)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.7

## @lunora/testing [1.0.0-alpha.49](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.48...%40lunora%2Ftesting%401.0.0-alpha.49) (2026-07-21)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.37

## @lunora/testing [1.0.0-alpha.48](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.47...%40lunora%2Ftesting%401.0.0-alpha.48) (2026-07-21)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.36

## @lunora/testing [1.0.0-alpha.47](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.46...%40lunora%2Ftesting%401.0.0-alpha.47) (2026-07-21)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.6
* **@lunora/do:** upgraded to 1.0.0-alpha.35
* **@lunora/server:** upgraded to 1.0.0-alpha.29

## @lunora/testing [1.0.0-alpha.46](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.45...%40lunora%2Ftesting%401.0.0-alpha.46) (2026-07-20)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.5
* **@lunora/do:** upgraded to 1.0.0-alpha.34
* **@lunora/errors:** upgraded to 1.0.0-alpha.6
* **@lunora/mail:** upgraded to 1.0.0-alpha.16
* **@lunora/server:** upgraded to 1.0.0-alpha.28

## @lunora/testing [1.0.0-alpha.45](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.44...%40lunora%2Ftesting%401.0.0-alpha.45) (2026-07-19)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.4
* **@lunora/do:** upgraded to 1.0.0-alpha.33
* **@lunora/server:** upgraded to 1.0.0-alpha.27

## @lunora/testing [1.0.0-alpha.44](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.43...%40lunora%2Ftesting%401.0.0-alpha.44) (2026-07-18)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.3
* **@lunora/do:** upgraded to 1.0.0-alpha.32
* **@lunora/server:** upgraded to 1.0.0-alpha.26

## @lunora/testing [1.0.0-alpha.43](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.42...%40lunora%2Ftesting%401.0.0-alpha.43) (2026-07-17)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.2
* **@lunora/do:** upgraded to 1.0.0-alpha.31
* **@lunora/errors:** upgraded to 1.0.0-alpha.5
* **@lunora/mail:** upgraded to 1.0.0-alpha.15
* **@lunora/server:** upgraded to 1.0.0-alpha.25

## @lunora/testing [1.0.0-alpha.42](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.41...%40lunora%2Ftesting%401.0.0-alpha.42) (2026-07-13)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.30

## @lunora/testing [1.0.0-alpha.41](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.40...%40lunora%2Ftesting%401.0.0-alpha.41) (2026-07-13)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.1
* **@lunora/do:** upgraded to 1.0.0-alpha.29
* **@lunora/server:** upgraded to 1.0.0-alpha.24

## @lunora/testing [1.0.0-alpha.40](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.39...%40lunora%2Ftesting%401.0.0-alpha.40) (2026-07-12)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.28

## @lunora/testing [1.0.0-alpha.39](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.38...%40lunora%2Ftesting%401.0.0-alpha.39) (2026-07-11)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.27
* **@lunora/errors:** upgraded to 1.0.0-alpha.4
* **@lunora/mail:** upgraded to 1.0.0-alpha.14
* **@lunora/server:** upgraded to 1.0.0-alpha.23

## @lunora/testing [1.0.0-alpha.38](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.37...%40lunora%2Ftesting%401.0.0-alpha.38) (2026-07-10)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.22

## @lunora/testing [1.0.0-alpha.37](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.36...%40lunora%2Ftesting%401.0.0-alpha.37) (2026-07-08)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.26
* **@lunora/errors:** upgraded to 1.0.0-alpha.3
* **@lunora/mail:** upgraded to 1.0.0-alpha.13
* **@lunora/server:** upgraded to 1.0.0-alpha.21

## @lunora/testing [1.0.0-alpha.36](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.35...%40lunora%2Ftesting%401.0.0-alpha.36) (2026-07-08)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.20

## @lunora/testing [1.0.0-alpha.35](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.34...%40lunora%2Ftesting%401.0.0-alpha.35) (2026-07-07)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.18

## @lunora/testing [1.0.0-alpha.34](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.33...%40lunora%2Ftesting%401.0.0-alpha.34) (2026-07-04)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.24
* **@lunora/errors:** upgraded to 1.0.0-alpha.2
* **@lunora/mail:** upgraded to 1.0.0-alpha.12
* **@lunora/server:** upgraded to 1.0.0-alpha.17

## @lunora/testing [1.0.0-alpha.33](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.32...%40lunora%2Ftesting%401.0.0-alpha.33) (2026-07-04)


### Dependencies

* **@lunora/mail:** upgraded to 1.0.0-alpha.11

## @lunora/testing [1.0.0-alpha.32](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.31...%40lunora%2Ftesting%401.0.0-alpha.32) (2026-07-04)


### Dependencies

* **@lunora/mail:** upgraded to 1.0.0-alpha.10

## @lunora/testing [1.0.0-alpha.31](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.30...%40lunora%2Ftesting%401.0.0-alpha.31) (2026-07-04)


### Dependencies

* **@lunora/mail:** upgraded to 1.0.0-alpha.9

## @lunora/testing [1.0.0-alpha.30](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.29...%40lunora%2Ftesting%401.0.0-alpha.30) (2026-07-04)


### Dependencies

* **@lunora/mail:** upgraded to 1.0.0-alpha.8

## @lunora/testing [1.0.0-alpha.29](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.28...%40lunora%2Ftesting%401.0.0-alpha.29) (2026-07-04)


### Dependencies

* **@lunora/mail:** upgraded to 1.0.0-alpha.7

## @lunora/testing [1.0.0-alpha.28](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.27...%40lunora%2Ftesting%401.0.0-alpha.28) (2026-07-04)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.16

## @lunora/testing [1.0.0-alpha.27](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.26...%40lunora%2Ftesting%401.0.0-alpha.27) (2026-07-03)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.15

## @lunora/testing [1.0.0-alpha.26](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.25...%40lunora%2Ftesting%401.0.0-alpha.26) (2026-07-03)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.22
* **@lunora/errors:** upgraded to 1.0.0-alpha.1
* **@lunora/mail:** upgraded to 1.0.0-alpha.6
* **@lunora/server:** upgraded to 1.0.0-alpha.14

## @lunora/testing [1.0.0-alpha.25](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.24...%40lunora%2Ftesting%401.0.0-alpha.25) (2026-07-03)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.21

## @lunora/testing [1.0.0-alpha.24](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.23...%40lunora%2Ftesting%401.0.0-alpha.24) (2026-07-03)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.20
* **@lunora/server:** upgraded to 1.0.0-alpha.13

## @lunora/testing [1.0.0-alpha.23](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.22...%40lunora%2Ftesting%401.0.0-alpha.23) (2026-07-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.19

## @lunora/testing [1.0.0-alpha.22](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.21...%40lunora%2Ftesting%401.0.0-alpha.22) (2026-07-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.18
* **@lunora/mail:** upgraded to 1.0.0-alpha.5
* **@lunora/server:** upgraded to 1.0.0-alpha.12

## @lunora/testing [1.0.0-alpha.21](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.20...%40lunora%2Ftesting%401.0.0-alpha.21) (2026-07-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.17

## @lunora/testing [1.0.0-alpha.20](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.19...%40lunora%2Ftesting%401.0.0-alpha.20) (2026-07-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.11

## @lunora/testing [1.0.0-alpha.19](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.18...%40lunora%2Ftesting%401.0.0-alpha.19) (2026-07-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.16
* **@lunora/server:** upgraded to 1.0.0-alpha.10

## @lunora/testing [1.0.0-alpha.18](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.17...%40lunora%2Ftesting%401.0.0-alpha.18) (2026-07-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.15
* **@lunora/server:** upgraded to 1.0.0-alpha.9

## @lunora/testing [1.0.0-alpha.17](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.16...%40lunora%2Ftesting%401.0.0-alpha.17) (2026-07-01)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.14
* **@lunora/server:** upgraded to 1.0.0-alpha.8

## @lunora/testing [1.0.0-alpha.16](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.15...%40lunora%2Ftesting%401.0.0-alpha.16) (2026-06-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.13

## @lunora/testing [1.0.0-alpha.15](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.14...%40lunora%2Ftesting%401.0.0-alpha.15) (2026-06-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.12

## @lunora/testing [1.0.0-alpha.14](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.13...%40lunora%2Ftesting%401.0.0-alpha.14) (2026-06-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.11

## @lunora/testing [1.0.0-alpha.13](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.12...%40lunora%2Ftesting%401.0.0-alpha.13) (2026-06-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.10

## @lunora/testing [1.0.0-alpha.12](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.11...%40lunora%2Ftesting%401.0.0-alpha.12) (2026-06-30)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.9
* **@lunora/server:** upgraded to 1.0.0-alpha.7

## @lunora/testing [1.0.0-alpha.11](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.10...%40lunora%2Ftesting%401.0.0-alpha.11) (2026-06-29)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.8

## @lunora/testing [1.0.0-alpha.10](https://github.com/anolilab/lunora/compare/%40lunora%2Ftesting%401.0.0-alpha.9...%40lunora%2Ftesting%401.0.0-alpha.10) (2026-06-29)


### Dependencies

* **@lunora/mail:** upgraded to 1.0.0-alpha.4
* **@lunora/server:** upgraded to 1.0.0-alpha.6

## @lunora/testing [1.0.0-alpha.9](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.8...@lunora/testing@1.0.0-alpha.9) (2026-06-28)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.7

## @lunora/testing [1.0.0-alpha.8](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.7...@lunora/testing@1.0.0-alpha.8) (2026-06-27)

### Features

* **queue:** add queues, pipelines, secrets bindings + studio queues page ([#30](https://github.com/anolilab/lunora/issues/30)) ([131460c](https://github.com/anolilab/lunora/commit/131460c5826f2ef600fa0ef81248ede91835dd0c)), closes [#29](https://github.com/anolilab/lunora/issues/29) [#31](https://github.com/anolilab/lunora/issues/31) [visulima#714](https://github.com/visulima/visulima/issues/714)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.6
* **@lunora/mail:** upgraded to 1.0.0-alpha.3
* **@lunora/server:** upgraded to 1.0.0-alpha.5

## @lunora/testing [1.0.0-alpha.7](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.6...@lunora/testing@1.0.0-alpha.7) (2026-06-27)


### Dependencies

* **@lunora/mail:** upgraded to 1.0.0-alpha.2
* **@lunora/server:** upgraded to 1.0.0-alpha.4

## @lunora/testing [1.0.0-alpha.6](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.5...@lunora/testing@1.0.0-alpha.6) (2026-06-27)

### Features

* extending db  ([#32](https://github.com/anolilab/lunora/issues/32)) ([6b77a16](https://github.com/anolilab/lunora/commit/6b77a16996e6aa59c19c801c3ea18004deccd6dc))

### Documentation

* document ctx.now across server, testing, and the docs site ([04db307](https://github.com/anolilab/lunora/commit/04db30703beee17a322ff5dd6251f8f954232dcb))

### Miscellaneous Chores

* update our og pacakge image ([63e6811](https://github.com/anolilab/lunora/commit/63e6811e2dfb94bc2cc38c05292b527e884660b5))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.5
* **@lunora/server:** upgraded to 1.0.0-alpha.3

## @lunora/testing [1.0.0-alpha.5](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.4...@lunora/testing@1.0.0-alpha.5) (2026-06-25)

### Features

* **testing:** expose ctx.now on harness ctx ([1038d55](https://github.com/anolilab/lunora/commit/1038d557a3b007b36657504479098b97003ca68d))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.2

## @lunora/testing [1.0.0-alpha.4](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.3...@lunora/testing@1.0.0-alpha.4) (2026-06-24)

### Miscellaneous Chores

* **deps:** wire fallow into every package ([896a81d](https://github.com/anolilab/lunora/commit/896a81d39a064293234bba3b734cde1036e81a67))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.4

## @lunora/testing [1.0.0-alpha.3](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.2...@lunora/testing@1.0.0-alpha.3) (2026-06-22)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.3

## @lunora/testing [1.0.0-alpha.2](https://github.com/anolilab/lunora/compare/@lunora/testing@1.0.0-alpha.1...@lunora/testing@1.0.0-alpha.2) (2026-06-22)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.2

## @lunora/testing 1.0.0-alpha.1 (2026-06-21)

### Features

* publish all packages publicly for the initial alpha release ([91781b4](https://github.com/anolilab/lunora/commit/91781b485bf7a9891805c6851fe393de5f87ef40))

### Miscellaneous Chores

* lunora start ([786b573](https://github.com/anolilab/lunora/commit/786b5735d986bca4df64ccf642273a085bf7d574))
* normalize package.json key order ([d7a25f0](https://github.com/anolilab/lunora/commit/d7a25f00e0f665dd113ad17e98081b9bd69a1989))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.1
* **@lunora/mail:** upgraded to 1.0.0-alpha.1
* **@lunora/server:** upgraded to 1.0.0-alpha.1
