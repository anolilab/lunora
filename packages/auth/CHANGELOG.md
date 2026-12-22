## @lunora/auth [1.0.0-alpha.299](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.298...@lunora/auth@1.0.0-alpha.299) (2026-12-22)

- fix(auth): keep guards and the audit log correct for large organizations and redirects (#2103)

## @lunora/auth [1.0.0-alpha.298](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.297...@lunora/auth@1.0.0-alpha.298) (2026-12-22)

- release every package

## @lunora/auth [1.0.0-alpha.297](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.296...@lunora/auth@1.0.0-alpha.297) (2026-12-22)

- feat(server): let a global table live in a named D1 database (#2066)

## @lunora/auth [1.0.0-alpha.296](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.295...@lunora/auth@1.0.0-alpha.296) (2026-12-21)

- perf(ratelimit,auth): fewer store calls per consume, token budget record and audited request (#2055)

## @lunora/auth [1.0.0-alpha.295](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.294...@lunora/auth@1.0.0-alpha.295) (2026-12-18)

- fix(auth): stop in-flight provisioning, audit and sweep promises hanging a cancelled request's isolate (#1958)

## @lunora/auth [1.0.0-alpha.294](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.293...@lunora/auth@1.0.0-alpha.294) (2026-12-18)

- fix(auth): stop sharing in-flight migration promises across requests (#1948)

## @lunora/auth [1.0.0-alpha.293](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.292...@lunora/auth@1.0.0-alpha.293) (2026-12-15)

- fix(runtime): skip jurisdiction pin in local dev (#1889)

## @lunora/auth [1.0.0-alpha.292](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.291...@lunora/auth@1.0.0-alpha.292) (2026-12-04)

- feat(payment)!: gate the dev provider on the shared dev rule (#1841)

## @lunora/auth [1.0.0-alpha.291](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.290...@lunora/auth@1.0.0-alpha.291) (2026-12-04)

- fix(auth): install only the better-auth plugins an app imports (#1827)

## @lunora/auth [1.0.0-alpha.290](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.289...@lunora/auth@1.0.0-alpha.290) (2026-12-04)

- feat(auth): remember a member's last organization across sign-outs (#1837)

## @lunora/auth [1.0.0-alpha.289](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.288...@lunora/auth@1.0.0-alpha.289) (2026-12-04)

- fix(auth): let .auth() serve an app whose schema declares the auth tables (#1820)

## @lunora/auth [1.0.0-alpha.288](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.287...@lunora/auth@1.0.0-alpha.288) (2026-12-04)

- fix(auth): mock the new plugin in the cli test and guard the audit key (#1834)

## @lunora/auth [1.0.0-alpha.287](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.286...@lunora/auth@1.0.0-alpha.287) (2026-12-04)

- fix(auth): give a hand-wrapped audit hook's settings to admin rows (#1832)

## @lunora/auth [1.0.0-alpha.286](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.285...@lunora/auth@1.0.0-alpha.286) (2026-12-04)

- fix(auth): start a new session in the member's organization (#1831)

## @lunora/auth [1.0.0-alpha.285](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.284...@lunora/auth@1.0.0-alpha.285) (2026-12-04)

- fix(auth): warn about a shadowed audit hook only when one was installed (#1826)

## @lunora/auth [1.0.0-alpha.284](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.283...@lunora/auth@1.0.0-alpha.284) (2026-12-02)

- feat(auth): idempotent ensureUser on the admin plane and lunora auth seed (#1786)

## @lunora/auth [1.0.0-alpha.283](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.282...@lunora/auth@1.0.0-alpha.283) (2026-12-01)

- Updated dependency @lunora/wire@1.0.0-alpha.7

## @lunora/auth [1.0.0-alpha.282](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.281...@lunora/auth@1.0.0-alpha.282) (2026-11-27)

- fix: address review findings on the dispute, audit and sdk-stamp changes (#1724)

## @lunora/auth [1.0.0-alpha.281](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.280...@lunora/auth@1.0.0-alpha.281) (2026-11-27)

- security(runtime)!: audit failed admin auth operations (#1723)

## @lunora/auth [1.0.0-alpha.280](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.279...@lunora/auth@1.0.0-alpha.280) (2026-11-27)

- security(auth)!: digest a failed sign-in's typed identifier (#1718)

## @lunora/auth [1.0.0-alpha.279](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.278...@lunora/auth@1.0.0-alpha.279) (2026-11-26)

- feat(auth): report canonical-email duplicates by id and expose backfill status (#1716)

## @lunora/auth [1.0.0-alpha.278](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.277...@lunora/auth@1.0.0-alpha.278) (2026-11-26)

- fix(auth): update better-auth to 1.7.28 (#1715)
- fix(auth)!: never drop an account column the app's schema declares (#1714)

## @lunora/auth [1.0.0-alpha.277](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.276...@lunora/auth@1.0.0-alpha.277) (2026-11-26)

- feat(auth): run the data steps and provision tables without the migrator (#1712)
- fix(shard-engine): name the table and column in a row validation error (#1713)

## @lunora/auth [1.0.0-alpha.276](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.275...@lunora/auth@1.0.0-alpha.276) (2026-11-26)

- fix(auth): store better-auth dates as epoch ms (#1710)

## @lunora/auth [1.0.0-alpha.275](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.274...@lunora/auth@1.0.0-alpha.275) (2026-11-24)

- fix(client): keep writes composed before the session resolves (#1689)

## @lunora/auth [1.0.0-alpha.274](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.273...@lunora/auth@1.0.0-alpha.274) (2026-11-24)

- fix(auth)!: match duplicate emails on a canonical column (#1681)

## @lunora/auth [1.0.0-alpha.273](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.272...@lunora/auth@1.0.0-alpha.273) (2026-11-24)

- fix(do)!: stop subscribers being rate-limited for other users' writes (#1661)

## @lunora/auth [1.0.0-alpha.272](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.271...@lunora/auth@1.0.0-alpha.272) (2026-11-23)

- fix(auth): close leftover admin and audit review findings (#1678)

## @lunora/auth [1.0.0-alpha.271](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.270...@lunora/auth@1.0.0-alpha.271) (2026-11-23)

- security(auth): record admin operations in the audit trail (#1660)

## @lunora/auth [1.0.0-alpha.270](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.269...@lunora/auth@1.0.0-alpha.270) (2026-11-23)

- security(runtime)!: require the root token to export or import auth tables (#1658)

## @lunora/auth [1.0.0-alpha.269](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.268...@lunora/auth@1.0.0-alpha.269) (2026-11-23)

- fix(auth)!: stop banned users and failed key revokes passing silently (#1634)

## @lunora/auth [1.0.0-alpha.268](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.267...@lunora/auth@1.0.0-alpha.268) (2026-11-20)

- feat(cloud)!: lunora cloud control plane on workers for platforms (#85)

## @lunora/auth [1.0.0-alpha.267](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.266...@lunora/auth@1.0.0-alpha.267) (2026-11-16)

- fix(auth): name the user whose session an admin revoked (#1604)

## @lunora/auth [1.0.0-alpha.266](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.265...@lunora/auth@1.0.0-alpha.266) (2026-11-16)

- fix(auth): guard the last owner in removeMember and updateMemberRole (#1557)

## @lunora/auth [1.0.0-alpha.265](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.264...@lunora/auth@1.0.0-alpha.265) (2026-11-14)

- security(auth)!: audit organization, oauth provider, scim and sso management (#1549)

## @lunora/auth [1.0.0-alpha.264](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.263...@lunora/auth@1.0.0-alpha.264) (2026-11-14)

- security(auth)!: audit plugin sign-ins, admin actions and account changes (#1546)
- fix(auth): stop finished tables from spending the move's page budget (#1554)

## @lunora/auth [1.0.0-alpha.263](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.262...@lunora/auth@1.0.0-alpha.263) (2026-11-14)

- security(auth): run the email gate on address changes (#1545)

## @lunora/auth [1.0.0-alpha.262](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.261...@lunora/auth@1.0.0-alpha.262) (2026-11-13)

- security(auth)!: admit invited oauth and sso accounts only with a verified email (#1547)

## @lunora/auth [1.0.0-alpha.261](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.260...@lunora/auth@1.0.0-alpha.261) (2026-11-11)

- feat(auth): add API keys via the apiKey() plugin (#1526)

## @lunora/auth [1.0.0-alpha.260](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.259...@lunora/auth@1.0.0-alpha.260) (2026-11-10)

- feat(codegen): type user-column claims on ctx.auth from the auth config (#1525)

## @lunora/auth [1.0.0-alpha.259](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.258...@lunora/auth@1.0.0-alpha.259) (2026-11-10)

- feat(auth): forward declared identity claims through the auth object route (#1521)
- feat(auth): forward declared app user columns onto the session identity (#1520)

## @lunora/auth [1.0.0-alpha.258](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.257...@lunora/auth@1.0.0-alpha.258) (2026-11-05)

- feat(config): security and cache headers for static assets, scoped run_worker_first (#1487)

## @lunora/auth [1.0.0-alpha.257](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.256...@lunora/auth@1.0.0-alpha.257) (2026-11-04)

- Release 1.0.0-alpha.257. Commit a2f1851 set this version and it was never published, so it is released from HEAD.

## @lunora/auth [1.0.0-alpha.256](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.255...@lunora/auth@1.0.0-alpha.256) (2026-11-03)

### Build System

* **typecheck:** check lint:types with tsrs instead of tsc ([#1450](https://github.com/anolilab/lunora/issues/1450)) ([34dab36](https://github.com/anolilab/lunora/commit/34dab36db2d19fdfa95dcedf470994fa660002b4))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.452
* **@lunora/runtime:** upgraded to 1.0.0-alpha.275
* **@lunora/server:** upgraded to 1.0.0-alpha.267

## @lunora/auth [1.0.0-alpha.255](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.254...@lunora/auth@1.0.0-alpha.255) (2026-11-03)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.451
* **@lunora/runtime:** upgraded to 1.0.0-alpha.274
* **@lunora/server:** upgraded to 1.0.0-alpha.266

## @lunora/auth [1.0.0-alpha.254](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.253...@lunora/auth@1.0.0-alpha.254) (2026-11-02)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.84
* **@lunora/values:** upgraded to 1.0.0-alpha.93
* **@lunora/config:** upgraded to 1.0.0-alpha.445
* **@lunora/runtime:** upgraded to 1.0.0-alpha.271
* **@lunora/server:** upgraded to 1.0.0-alpha.264

## @lunora/auth [1.0.0-alpha.253](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.252...@lunora/auth@1.0.0-alpha.253) (2026-11-02)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.82
* **@lunora/values:** upgraded to 1.0.0-alpha.91
* **@lunora/config:** upgraded to 1.0.0-alpha.442
* **@lunora/runtime:** upgraded to 1.0.0-alpha.269
* **@lunora/server:** upgraded to 1.0.0-alpha.262

## @lunora/auth [1.0.0-alpha.252](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.251...@lunora/auth@1.0.0-alpha.252) (2026-10-31)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.81
* **@lunora/values:** upgraded to 1.0.0-alpha.90
* **@lunora/config:** upgraded to 1.0.0-alpha.439
* **@lunora/runtime:** upgraded to 1.0.0-alpha.267
* **@lunora/server:** upgraded to 1.0.0-alpha.261

## @lunora/auth [1.0.0-alpha.251](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.250...@lunora/auth@1.0.0-alpha.251) (2026-10-31)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.438
* **@lunora/runtime:** upgraded to 1.0.0-alpha.266
* **@lunora/server:** upgraded to 1.0.0-alpha.260

## @lunora/auth [1.0.0-alpha.250](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.249...@lunora/auth@1.0.0-alpha.250) (2026-10-31)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.80
* **@lunora/values:** upgraded to 1.0.0-alpha.89
* **@lunora/config:** upgraded to 1.0.0-alpha.436
* **@lunora/runtime:** upgraded to 1.0.0-alpha.264
* **@lunora/server:** upgraded to 1.0.0-alpha.259

## @lunora/auth [1.0.0-alpha.249](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.248...@lunora/auth@1.0.0-alpha.249) (2026-10-30)

### ⚠ BREAKING CHANGES

* **runtime:** an (env) => options factory passed to createLunoraHandler
or withFrameworkWorker is now called once per env object instead of once
per request, and the worker it builds is reused for later requests.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01TzYLd1V9AaVcVwmJaonqgh

* fix(codegen): keep host cron, queue and mail alive if auth init fails

Cron, queue and host-email entries awaited auth before building the worker, so a failed auth
migration threw inside events that belong to the framework host and may never use Lunora auth.
They now use a worker built for that one event when auth is not ready and leave the cached
worker unset, so the next request retries auth instead of inheriting a worker built without it.

Also assert the auth prerequisite for the fetch entry, which the regression test skipped.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

* fix(codegen): log why auth failed when a host event runs without it

The generated authReady helper turned every auth initialisation failure into false without a word.
Auth retries on the next event, so an isolate that only ever sees cron, queue or mail events
could repeat the failure indefinitely with nothing in the logs explaining why the admin and auth
surfaces are missing. Log the error each time it falls back. Regenerates the examples' app.ts.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* chore(examples): regenerate privacy's app.ts

The privacy example's generated app.ts was patched by hand for the auth-failure log and missed the
blank line its formatter inserts, so the generated-files check failed. Regenerate it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

### Performance Improvements

* **runtime:** build a composed worker once per env, not per request ([#1392](https://github.com/anolilab/lunora/issues/1392)) ([4add08b](https://github.com/anolilab/lunora/commit/4add08bfb05eac62f95bf5ef404843ca92fe5b40))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.434
* **@lunora/runtime:** upgraded to 1.0.0-alpha.262

## @lunora/auth [1.0.0-alpha.248](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.247...@lunora/auth@1.0.0-alpha.248) (2026-10-30)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.432
* **@lunora/runtime:** upgraded to 1.0.0-alpha.259
* **@lunora/server:** upgraded to 1.0.0-alpha.256

## @lunora/auth [1.0.0-alpha.247](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.246...@lunora/auth@1.0.0-alpha.247) (2026-10-30)

### Bug Fixes

* **deps:** pin every wire dependent to the workspace version ([#1432](https://github.com/anolilab/lunora/issues/1432)) ([07eaf13](https://github.com/anolilab/lunora/commit/07eaf13f4f4e65319cbcf9089d5def29f431ead3))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.430

## @lunora/auth [1.0.0-alpha.246](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.245...@lunora/auth@1.0.0-alpha.246) (2026-10-30)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.429
* **@lunora/runtime:** upgraded to 1.0.0-alpha.255
* **@lunora/server:** upgraded to 1.0.0-alpha.253

## @lunora/auth [1.0.0-alpha.245](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.244...@lunora/auth@1.0.0-alpha.245) (2026-10-29)

### Tests

* **auth:** cover the org identity claims on workerd ([#1424](https://github.com/anolilab/lunora/issues/1424)) ([b86a2cf](https://github.com/anolilab/lunora/commit/b86a2cfd4d0abd1199150a6b78845a1af1b49633))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.428
* **@lunora/runtime:** upgraded to 1.0.0-alpha.254
* **@lunora/server:** upgraded to 1.0.0-alpha.252

## @lunora/auth [1.0.0-alpha.244](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.243...@lunora/auth@1.0.0-alpha.244) (2026-10-29)

### Bug Fixes

* **auth:** keep the session and identity in step with org membership ([#1417](https://github.com/anolilab/lunora/issues/1417)) ([d8dc0a5](https://github.com/anolilab/lunora/commit/d8dc0a57ebfb2c5dfa74271614e0109063984e60))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.427

## @lunora/auth [1.0.0-alpha.243](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.242...@lunora/auth@1.0.0-alpha.243) (2026-10-29)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.426
* **@lunora/runtime:** upgraded to 1.0.0-alpha.253
* **@lunora/server:** upgraded to 1.0.0-alpha.251

## @lunora/auth [1.0.0-alpha.242](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.241...@lunora/auth@1.0.0-alpha.242) (2026-10-29)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.425
* **@lunora/runtime:** upgraded to 1.0.0-alpha.252
* **@lunora/server:** upgraded to 1.0.0-alpha.250

## @lunora/auth [1.0.0-alpha.241](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.240...@lunora/auth@1.0.0-alpha.241) (2026-10-29)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.424
* **@lunora/runtime:** upgraded to 1.0.0-alpha.251
* **@lunora/server:** upgraded to 1.0.0-alpha.249

## @lunora/auth [1.0.0-alpha.240](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.239...@lunora/auth@1.0.0-alpha.240) (2026-10-28)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.422
* **@lunora/runtime:** upgraded to 1.0.0-alpha.250
* **@lunora/server:** upgraded to 1.0.0-alpha.248

## @lunora/auth [1.0.0-alpha.239](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.238...@lunora/auth@1.0.0-alpha.239) (2026-10-28)


### Dependencies

* **@lunora/values:** upgraded to 1.0.0-alpha.85
* **@lunora/config:** upgraded to 1.0.0-alpha.421
* **@lunora/runtime:** upgraded to 1.0.0-alpha.249
* **@lunora/server:** upgraded to 1.0.0-alpha.247

## @lunora/auth [1.0.0-alpha.238](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.237...@lunora/auth@1.0.0-alpha.238) (2026-10-28)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.420
* **@lunora/runtime:** upgraded to 1.0.0-alpha.248
* **@lunora/server:** upgraded to 1.0.0-alpha.246

## @lunora/auth [1.0.0-alpha.237](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.236...@lunora/auth@1.0.0-alpha.237) (2026-10-27)

### ⚠ BREAKING CHANGES

* an evaluation error in `@lunora/auth` or a spec module now surfaces on
the first event (every request 500s) instead of failing the upload; the pre-deploy
smoke-load covers lazy builds only. `serverQuery` on the composed app is async, so a
synchronous throw while building the worker arrives as a rejected promise. The codegen
result gains `generated.authModule`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* perf(privacy): load the archive writers on the first export

`definePrivacy` reaches `export.ts`, which imported `archive.ts` statically, and that
module imports `@cantoo/pdf-lib` (with culori, fflate, html-entities and an HTML parser
behind it; pdf-lib declares no `sideEffects`, so none of it tree-shakes). Every Worker that
declares a privacy policy therefore evaluated about 1.5 MB of PDF and ZIP code at startup,
although only `assembleExport`, already async and run inside a workflow step, uses it.
It now loads `./archive` with `import()` there; the manifest, ZIP and PDF it builds are
unchanged.

`@lunora/privacy` bundled alone with the workerd conditions (esbuild metafile, static
edges only): 659 modules / 2,491 KiB -> 303 modules / 938 KiB. Importing that bundle in
a fresh Node process, 11 runs, median / min: 27.2 / 26.8 ms -> 16.2 / 13.8 ms. The first
export run per isolate pays the load instead.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(plans): record the generated-app cheap levers in plan 490

### Performance Improvements

* cut Worker startup CPU (refs [#1166](https://github.com/anolilab/lunora/issues/1166)) ([#1352](https://github.com/anolilab/lunora/issues/1352)) ([12dc5a4](https://github.com/anolilab/lunora/commit/12dc5a4a0f469b4c9c67754ca715e8fcffdfba5c)), closes [#1165](https://github.com/anolilab/lunora/issues/1165) [#1165](https://github.com/anolilab/lunora/issues/1165) [#1175](https://github.com/anolilab/lunora/issues/1175)

### Miscellaneous Chores

* **deps:** link @lunora/wire from the workspace again ([#1379](https://github.com/anolilab/lunora/issues/1379)) ([2de853f](https://github.com/anolilab/lunora/commit/2de853f620e92153da77c2fda4419c7355b92c42))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.419
* **@lunora/runtime:** upgraded to 1.0.0-alpha.246
* **@lunora/server:** upgraded to 1.0.0-alpha.244

## @lunora/auth [1.0.0-alpha.236](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.235...@lunora/auth@1.0.0-alpha.236) (2026-10-27)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.73
* **@lunora/values:** upgraded to 1.0.0-alpha.83
* **@lunora/config:** upgraded to 1.0.0-alpha.418
* **@lunora/runtime:** upgraded to 1.0.0-alpha.245
* **@lunora/server:** upgraded to 1.0.0-alpha.243

## @lunora/auth [1.0.0-alpha.235](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.234...@lunora/auth@1.0.0-alpha.235) (2026-10-26)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.415
* **@visulima/disposable-email-domains:** 1.1.25 → 2.0.10
* **@visulima/free-email-domains:** 1.0.2 → 2.0.0
* **@visulima/email-verifier:** 1.0.42 → 1.0.54

## @lunora/auth [1.0.0-alpha.234](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.233...@lunora/auth@1.0.0-alpha.234) (2026-10-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.72
* **@lunora/values:** upgraded to 1.0.0-alpha.82
* **@lunora/config:** upgraded to 1.0.0-alpha.412
* **@lunora/runtime:** upgraded to 1.0.0-alpha.242
* **@lunora/server:** upgraded to 1.0.0-alpha.241

## @lunora/auth [1.0.0-alpha.233](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.232...@lunora/auth@1.0.0-alpha.233) (2026-10-26)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.409
* **@lunora/runtime:** upgraded to 1.0.0-alpha.240
* **@lunora/server:** upgraded to 1.0.0-alpha.239

## @lunora/auth [1.0.0-alpha.232](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.231...@lunora/auth@1.0.0-alpha.232) (2026-10-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.71
* **@lunora/values:** upgraded to 1.0.0-alpha.81
* **@lunora/config:** upgraded to 1.0.0-alpha.407
* **@lunora/runtime:** upgraded to 1.0.0-alpha.239
* **@lunora/server:** upgraded to 1.0.0-alpha.238

## @lunora/auth [1.0.0-alpha.231](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.230...@lunora/auth@1.0.0-alpha.231) (2026-10-25)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.406
* **@lunora/runtime:** upgraded to 1.0.0-alpha.238
* **@lunora/server:** upgraded to 1.0.0-alpha.237

## @lunora/auth [1.0.0-alpha.230](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.229...@lunora/auth@1.0.0-alpha.230) (2026-10-25)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.70
* **@lunora/values:** upgraded to 1.0.0-alpha.80
* **@lunora/config:** upgraded to 1.0.0-alpha.404
* **@lunora/runtime:** upgraded to 1.0.0-alpha.236
* **@lunora/server:** upgraded to 1.0.0-alpha.236

## @lunora/auth [1.0.0-alpha.229](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.228...@lunora/auth@1.0.0-alpha.229) (2026-10-24)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.69
* **@lunora/values:** upgraded to 1.0.0-alpha.79
* **@lunora/config:** upgraded to 1.0.0-alpha.403
* **@lunora/runtime:** upgraded to 1.0.0-alpha.235
* **@lunora/server:** upgraded to 1.0.0-alpha.235

## @lunora/auth [1.0.0-alpha.228](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.227...@lunora/auth@1.0.0-alpha.228) (2026-10-23)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.401
* **@lunora/runtime:** upgraded to 1.0.0-alpha.234
* **@lunora/server:** upgraded to 1.0.0-alpha.234

## @lunora/auth [1.0.0-alpha.227](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.226...@lunora/auth@1.0.0-alpha.227) (2026-10-23)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.400
* **@lunora/runtime:** upgraded to 1.0.0-alpha.233
* **@lunora/server:** upgraded to 1.0.0-alpha.233

## @lunora/auth [1.0.0-alpha.226](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.225...@lunora/auth@1.0.0-alpha.226) (2026-10-22)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.399
* **@lunora/runtime:** upgraded to 1.0.0-alpha.232
* **@lunora/server:** upgraded to 1.0.0-alpha.232

## @lunora/auth [1.0.0-alpha.225](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.224...@lunora/auth@1.0.0-alpha.225) (2026-10-22)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.394
* **@lunora/runtime:** upgraded to 1.0.0-alpha.230
* **@lunora/server:** upgraded to 1.0.0-alpha.230

## @lunora/auth [1.0.0-alpha.224](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.223...@lunora/auth@1.0.0-alpha.224) (2026-10-20)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.68
* **@lunora/values:** upgraded to 1.0.0-alpha.78
* **@lunora/config:** upgraded to 1.0.0-alpha.391
* **@lunora/runtime:** upgraded to 1.0.0-alpha.228
* **@lunora/server:** upgraded to 1.0.0-alpha.228

## @lunora/auth [1.0.0-alpha.223](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.222...@lunora/auth@1.0.0-alpha.223) (2026-10-20)

### Bug Fixes

* **auth-ui,templates,cli:** captcha reset, resend cooldown, single app definition, open-shard deploy gate ([#1278](https://github.com/anolilab/lunora/issues/1278)) ([8718fe1](https://github.com/anolilab/lunora/commit/8718fe12223aa635a7d332210e8fb344014b19f9))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.390

## @lunora/auth [1.0.0-alpha.222](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.221...@lunora/auth@1.0.0-alpha.222) (2026-10-20)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.388
* **@lunora/runtime:** upgraded to 1.0.0-alpha.227
* **@lunora/server:** upgraded to 1.0.0-alpha.227

## @lunora/auth [1.0.0-alpha.221](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.220...@lunora/auth@1.0.0-alpha.221) (2026-10-20)


### Dependencies

* **@lunora/wire:** upgraded to 1.0.0-alpha.2
* **@lunora/config:** upgraded to 1.0.0-alpha.387
* **@lunora/runtime:** upgraded to 1.0.0-alpha.226
* **@lunora/server:** upgraded to 1.0.0-alpha.226

## @lunora/auth [1.0.0-alpha.220](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.219...@lunora/auth@1.0.0-alpha.220) (2026-10-20)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.67
* **@lunora/values:** upgraded to 1.0.0-alpha.77
* **@lunora/config:** upgraded to 1.0.0-alpha.386
* **@lunora/runtime:** upgraded to 1.0.0-alpha.225
* **@lunora/server:** upgraded to 1.0.0-alpha.225

## @lunora/auth [1.0.0-alpha.219](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.218...@lunora/auth@1.0.0-alpha.219) (2026-10-20)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.66
* **@lunora/values:** upgraded to 1.0.0-alpha.76
* **@lunora/config:** upgraded to 1.0.0-alpha.385
* **@lunora/runtime:** upgraded to 1.0.0-alpha.224
* **@lunora/server:** upgraded to 1.0.0-alpha.224

## @lunora/auth [1.0.0-alpha.218](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.217...@lunora/auth@1.0.0-alpha.218) (2026-10-19)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.65
* **@lunora/values:** upgraded to 1.0.0-alpha.75
* **@lunora/config:** upgraded to 1.0.0-alpha.383
* **@lunora/runtime:** upgraded to 1.0.0-alpha.222
* **@lunora/server:** upgraded to 1.0.0-alpha.223

## @lunora/auth [1.0.0-alpha.217](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.216...@lunora/auth@1.0.0-alpha.217) (2026-10-19)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.64
* **@lunora/values:** upgraded to 1.0.0-alpha.74
* **@lunora/config:** upgraded to 1.0.0-alpha.382
* **@lunora/runtime:** upgraded to 1.0.0-alpha.221
* **@lunora/server:** upgraded to 1.0.0-alpha.222

## @lunora/auth [1.0.0-alpha.216](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.215...@lunora/auth@1.0.0-alpha.216) (2026-10-19)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.63
* **@lunora/values:** upgraded to 1.0.0-alpha.73
* **@lunora/config:** upgraded to 1.0.0-alpha.380
* **@lunora/runtime:** upgraded to 1.0.0-alpha.220
* **@lunora/server:** upgraded to 1.0.0-alpha.221

## @lunora/auth [1.0.0-alpha.215](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.214...@lunora/auth@1.0.0-alpha.215) (2026-10-18)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.377
* **@lunora/server:** upgraded to 1.0.0-alpha.220

## @lunora/auth [1.0.0-alpha.214](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.213...@lunora/auth@1.0.0-alpha.214) (2026-10-15)

### Performance Improvements

* **wire:** publish the wire codec once instead of inlining it into every package ([#1198](https://github.com/anolilab/lunora/issues/1198)) ([7020e2c](https://github.com/anolilab/lunora/commit/7020e2cec53c3e5c0f28ab8e569b33ee0ae3a55b))

## @lunora/auth [1.0.0-alpha.213](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.212...@lunora/auth@1.0.0-alpha.213) (2026-10-15)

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
* **auth:** load the free-email list only when a caller classifies ([#1193](https://github.com/anolilab/lunora/issues/1193)) ([1ed9abc](https://github.com/anolilab/lunora/commit/1ed9abc2df6aaff8713c51bb15668f16abe397d5))

## @lunora/auth [1.0.0-alpha.212](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.211...@lunora/auth@1.0.0-alpha.212) (2026-10-14)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.348
* **@lunora/runtime:** upgraded to 1.0.0-alpha.198
* **@lunora/server:** upgraded to 1.0.0-alpha.198

## @lunora/auth [1.0.0-alpha.211](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.210...@lunora/auth@1.0.0-alpha.211) (2026-10-14)

### Bug Fixes

* **auth:** bump email lists, harden email guard ([#1159](https://github.com/anolilab/lunora/issues/1159)) ([3e8806f](https://github.com/anolilab/lunora/commit/3e8806fd39d8bae3e98f3982235c04009f8a193c))


### Dependencies

* **@visulima/disposable-email-domains:** 1.1.19 → 1.1.25
* **@visulima/free-email-domains:** 1.0.1 → 1.0.2
* **@visulima/email-verifier:** 1.0.36 → 1.0.42

## @lunora/auth [1.0.0-alpha.210](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.209...@lunora/auth@1.0.0-alpha.210) (2026-10-14)

### Documentation

* **auth:** note that jwt iss/aud default to baseURL ([#1158](https://github.com/anolilab/lunora/issues/1158)) ([a4c988d](https://github.com/anolilab/lunora/commit/a4c988d1db5fa7bf09e8bd0ef60f4be30a5066dc))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.347
* **@lunora/runtime:** upgraded to 1.0.0-alpha.197
* **@lunora/server:** upgraded to 1.0.0-alpha.197

## @lunora/auth [1.0.0-alpha.209](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.208...@lunora/auth@1.0.0-alpha.209) (2026-10-14)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.346
* **@lunora/runtime:** upgraded to 1.0.0-alpha.196
* **@lunora/server:** upgraded to 1.0.0-alpha.196

## @lunora/auth [1.0.0-alpha.208](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.207...@lunora/auth@1.0.0-alpha.208) (2026-10-14)

### Performance Improvements

* **sql-store:** provision .global() tables in a few batches ([#1149](https://github.com/anolilab/lunora/issues/1149)) ([ccfe208](https://github.com/anolilab/lunora/commit/ccfe208bd5a9dc59928da8ea2e83b754e642493a))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.345
* **@lunora/runtime:** upgraded to 1.0.0-alpha.195

## @lunora/auth [1.0.0-alpha.207](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.206...@lunora/auth@1.0.0-alpha.207) (2026-10-14)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.54
* **@lunora/values:** upgraded to 1.0.0-alpha.64
* **@lunora/config:** upgraded to 1.0.0-alpha.344
* **@lunora/runtime:** upgraded to 1.0.0-alpha.194
* **@lunora/server:** upgraded to 1.0.0-alpha.195

## @lunora/auth [1.0.0-alpha.206](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.205...@lunora/auth@1.0.0-alpha.206) (2026-10-13)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.343
* **@lunora/runtime:** upgraded to 1.0.0-alpha.193
* **@lunora/server:** upgraded to 1.0.0-alpha.194

## @lunora/auth [1.0.0-alpha.205](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.204...@lunora/auth@1.0.0-alpha.205) (2026-10-12)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.53
* **@lunora/values:** upgraded to 1.0.0-alpha.63
* **@lunora/config:** upgraded to 1.0.0-alpha.341
* **@lunora/runtime:** upgraded to 1.0.0-alpha.192
* **@lunora/server:** upgraded to 1.0.0-alpha.193

## @lunora/auth [1.0.0-alpha.204](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.203...@lunora/auth@1.0.0-alpha.204) (2026-10-12)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.340
* **@lunora/runtime:** upgraded to 1.0.0-alpha.191
* **@lunora/server:** upgraded to 1.0.0-alpha.192

## @lunora/auth [1.0.0-alpha.203](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.202...@lunora/auth@1.0.0-alpha.203) (2026-10-12)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.339
* **@lunora/runtime:** upgraded to 1.0.0-alpha.190
* **@lunora/server:** upgraded to 1.0.0-alpha.191

## @lunora/auth [1.0.0-alpha.202](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.201...@lunora/auth@1.0.0-alpha.202) (2026-10-10)


### Dependencies

* **@lunora/values:** upgraded to 1.0.0-alpha.62
* **@lunora/config:** upgraded to 1.0.0-alpha.333
* **@lunora/runtime:** upgraded to 1.0.0-alpha.189
* **@lunora/server:** upgraded to 1.0.0-alpha.190

## @lunora/auth [1.0.0-alpha.201](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.200...@lunora/auth@1.0.0-alpha.201) (2026-10-09)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.331
* **@visulima/disposable-email-domains:** 1.1.14 → 1.1.19
* **@visulima/email-verifier:** 1.0.30 → 1.0.36

## @lunora/auth [1.0.0-alpha.200](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.199...@lunora/auth@1.0.0-alpha.200) (2026-10-08)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.324
* **@lunora/runtime:** upgraded to 1.0.0-alpha.187
* **@lunora/server:** upgraded to 1.0.0-alpha.187

## @lunora/auth [1.0.0-alpha.199](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.198...@lunora/auth@1.0.0-alpha.199) (2026-10-08)

### Bug Fixes

* **notify:** errors range, per-message urgency, channel secrets, SW hang ([#1043](https://github.com/anolilab/lunora/issues/1043)) ([f0e6b1c](https://github.com/anolilab/lunora/commit/f0e6b1cea73d9f5f05b793a1ebf79306e159c148))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.52
* **@lunora/values:** upgraded to 1.0.0-alpha.61
* **@lunora/config:** upgraded to 1.0.0-alpha.323
* **@lunora/runtime:** upgraded to 1.0.0-alpha.186
* **@lunora/server:** upgraded to 1.0.0-alpha.186

## @lunora/auth [1.0.0-alpha.198](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.197...@lunora/auth@1.0.0-alpha.198) (2026-10-07)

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

* **@lunora/config:** upgraded to 1.0.0-alpha.319
* **@lunora/runtime:** upgraded to 1.0.0-alpha.185
* **@lunora/server:** upgraded to 1.0.0-alpha.185

## @lunora/auth [1.0.0-alpha.197](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.196...@lunora/auth@1.0.0-alpha.197) (2026-10-07)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.318
* **@lunora/server:** upgraded to 1.0.0-alpha.184

## @lunora/auth [1.0.0-alpha.196](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.195...@lunora/auth@1.0.0-alpha.196) (2026-10-06)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.314
* **@lunora/runtime:** upgraded to 1.0.0-alpha.182
* **@lunora/server:** upgraded to 1.0.0-alpha.182

## @lunora/auth [1.0.0-alpha.195](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.194...@lunora/auth@1.0.0-alpha.195) (2026-10-06)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.313
* **@lunora/runtime:** upgraded to 1.0.0-alpha.181
* **@lunora/server:** upgraded to 1.0.0-alpha.181

## @lunora/auth [1.0.0-alpha.194](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.193...@lunora/auth@1.0.0-alpha.194) (2026-10-06)

### Features

* stabilize the experimental exports of core and stable packages ([#1002](https://github.com/anolilab/lunora/issues/1002)) ([4938687](https://github.com/anolilab/lunora/commit/4938687662d8be5af5a1e138ce7c6a007dc078b4))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.312
* **@lunora/runtime:** upgraded to 1.0.0-alpha.180
* **@lunora/server:** upgraded to 1.0.0-alpha.180

## @lunora/auth [1.0.0-alpha.193](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.192...@lunora/auth@1.0.0-alpha.193) (2026-10-05)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.308
* **@lunora/runtime:** upgraded to 1.0.0-alpha.177
* **@lunora/server:** upgraded to 1.0.0-alpha.178
* **@better-auth/api-key:** 1.7.3 → 1.7.7
* **@better-auth/cimd:** 1.7.3 → 1.7.7
* **@better-auth/mcp:** 1.7.3 → 1.7.7
* **@better-auth/oauth-provider:** 1.7.3 → 1.7.7
* **@better-auth/passkey:** 1.7.3 → 1.7.7
* **@better-auth/scim:** 1.7.3 → 1.7.7
* **@visulima/disposable-email-domains:** 1.1.10 → 1.1.14
* **@visulima/email-verifier:** 1.0.21 → 1.0.30

## @lunora/auth [1.0.0-alpha.192](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.191...@lunora/auth@1.0.0-alpha.192) (2026-10-05)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.307

## @lunora/auth [1.0.0-alpha.191](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.190...@lunora/auth@1.0.0-alpha.191) (2026-10-04)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.306

## @lunora/auth [1.0.0-alpha.190](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.189...@lunora/auth@1.0.0-alpha.190) (2026-10-03)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.301
* **@lunora/server:** upgraded to 1.0.0-alpha.177

## @lunora/auth [1.0.0-alpha.189](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.188...@lunora/auth@1.0.0-alpha.189) (2026-10-03)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.300
* **@lunora/server:** upgraded to 1.0.0-alpha.176

## @lunora/auth [1.0.0-alpha.188](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.187...@lunora/auth@1.0.0-alpha.188) (2026-10-03)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.299
* **@lunora/runtime:** upgraded to 1.0.0-alpha.176
* **@lunora/server:** upgraded to 1.0.0-alpha.175

## @lunora/auth [1.0.0-alpha.187](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.186...@lunora/auth@1.0.0-alpha.187) (2026-10-03)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.297
* **@lunora/runtime:** upgraded to 1.0.0-alpha.175
* **@lunora/server:** upgraded to 1.0.0-alpha.174

## @lunora/auth [1.0.0-alpha.186](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.185...@lunora/auth@1.0.0-alpha.186) (2026-10-03)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.296
* **@lunora/runtime:** upgraded to 1.0.0-alpha.174
* **@lunora/server:** upgraded to 1.0.0-alpha.173

## @lunora/auth [1.0.0-alpha.185](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.184...@lunora/auth@1.0.0-alpha.185) (2026-10-03)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.50
* **@lunora/values:** upgraded to 1.0.0-alpha.60
* **@lunora/config:** upgraded to 1.0.0-alpha.295
* **@lunora/runtime:** upgraded to 1.0.0-alpha.173
* **@lunora/server:** upgraded to 1.0.0-alpha.172

## @lunora/auth [1.0.0-alpha.184](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.183...@lunora/auth@1.0.0-alpha.184) (2026-10-03)

### Features

* cloudflare changelog 2026-10-01/02 parity ([#923](https://github.com/anolilab/lunora/issues/923)) ([23287d9](https://github.com/anolilab/lunora/commit/23287d97c0e041e35d7a000b5b0fbce79fbbb732))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.294
* **@lunora/runtime:** upgraded to 1.0.0-alpha.172
* **@lunora/server:** upgraded to 1.0.0-alpha.171

## @lunora/auth [1.0.0-alpha.183](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.182...@lunora/auth@1.0.0-alpha.183) (2026-10-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.169

## @lunora/auth [1.0.0-alpha.182](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.181...@lunora/auth@1.0.0-alpha.182) (2026-10-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.168

## @lunora/auth [1.0.0-alpha.181](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.180...@lunora/auth@1.0.0-alpha.181) (2026-10-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.167

## @lunora/auth [1.0.0-alpha.180](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.179...@lunora/auth@1.0.0-alpha.180) (2026-10-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.166

## @lunora/auth [1.0.0-alpha.179](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.178...@lunora/auth@1.0.0-alpha.179) (2026-10-01)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.165

## @lunora/auth [1.0.0-alpha.178](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.177...@lunora/auth@1.0.0-alpha.178) (2026-10-01)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.164

## @lunora/auth [1.0.0-alpha.177](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.176...@lunora/auth@1.0.0-alpha.177) (2026-09-30)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.48
* **@lunora/values:** upgraded to 1.0.0-alpha.58
* **@lunora/server:** upgraded to 1.0.0-alpha.163

## @lunora/auth [1.0.0-alpha.176](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.175...@lunora/auth@1.0.0-alpha.176) (2026-09-30)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.162

## @lunora/auth [1.0.0-alpha.175](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.174...@lunora/auth@1.0.0-alpha.175) (2026-09-30)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.161

## @lunora/auth [1.0.0-alpha.174](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.173...@lunora/auth@1.0.0-alpha.174) (2026-09-29)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.160

## @lunora/auth [1.0.0-alpha.173](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.172...@lunora/auth@1.0.0-alpha.173) (2026-09-29)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.159

## @lunora/auth [1.0.0-alpha.172](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.171...@lunora/auth@1.0.0-alpha.172) (2026-09-28)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.158

## @lunora/auth [1.0.0-alpha.171](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.170...@lunora/auth@1.0.0-alpha.171) (2026-09-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.157

## @lunora/auth [1.0.0-alpha.170](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.169...@lunora/auth@1.0.0-alpha.170) (2026-09-27)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.46
* **@lunora/values:** upgraded to 1.0.0-alpha.57
* **@lunora/server:** upgraded to 1.0.0-alpha.156

## @lunora/auth [1.0.0-alpha.169](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.168...@lunora/auth@1.0.0-alpha.169) (2026-09-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.155

## @lunora/auth [1.0.0-alpha.168](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.167...@lunora/auth@1.0.0-alpha.168) (2026-09-27)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.45
* **@lunora/values:** upgraded to 1.0.0-alpha.56
* **@lunora/server:** upgraded to 1.0.0-alpha.154

## @lunora/auth [1.0.0-alpha.167](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.166...@lunora/auth@1.0.0-alpha.167) (2026-09-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.153

## @lunora/auth [1.0.0-alpha.166](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.165...@lunora/auth@1.0.0-alpha.166) (2026-09-26)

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


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.44
* **@lunora/values:** upgraded to 1.0.0-alpha.55
* **@lunora/server:** upgraded to 1.0.0-alpha.152

## @lunora/auth [1.0.0-alpha.165](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.164...@lunora/auth@1.0.0-alpha.165) (2026-09-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.151

## @lunora/auth [1.0.0-alpha.164](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.163...@lunora/auth@1.0.0-alpha.164) (2026-09-26)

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
* **@lunora/values:** upgraded to 1.0.0-alpha.54
* **@lunora/server:** upgraded to 1.0.0-alpha.150

## @lunora/auth [1.0.0-alpha.163](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.162...@lunora/auth@1.0.0-alpha.163) (2026-09-26)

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


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.42
* **@lunora/values:** upgraded to 1.0.0-alpha.53
* **@lunora/server:** upgraded to 1.0.0-alpha.149

## @lunora/auth [1.0.0-alpha.162](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.161...@lunora/auth@1.0.0-alpha.162) (2026-09-26)


### Dependencies

* **@lunora/values:** upgraded to 1.0.0-alpha.52
* **@lunora/server:** upgraded to 1.0.0-alpha.148

## @lunora/auth [1.0.0-alpha.161](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.160...@lunora/auth@1.0.0-alpha.161) (2026-09-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.147

## @lunora/auth [1.0.0-alpha.160](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.159...@lunora/auth@1.0.0-alpha.160) (2026-09-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.146

## @lunora/auth [1.0.0-alpha.159](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.158...@lunora/auth@1.0.0-alpha.159) (2026-09-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.145

## @lunora/auth [1.0.0-alpha.158](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.157...@lunora/auth@1.0.0-alpha.158) (2026-09-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.144

## @lunora/auth [1.0.0-alpha.157](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.156...@lunora/auth@1.0.0-alpha.157) (2026-09-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.143

## @lunora/auth [1.0.0-alpha.156](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.155...@lunora/auth@1.0.0-alpha.156) (2026-09-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.142

## @lunora/auth [1.0.0-alpha.155](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.154...@lunora/auth@1.0.0-alpha.155) (2026-09-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.141

## @lunora/auth [1.0.0-alpha.154](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.153...@lunora/auth@1.0.0-alpha.154) (2026-09-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.140

## @lunora/auth [1.0.0-alpha.153](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.152...@lunora/auth@1.0.0-alpha.153) (2026-09-24)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.41
* **@lunora/values:** upgraded to 1.0.0-alpha.51
* **@lunora/server:** upgraded to 1.0.0-alpha.139

## @lunora/auth [1.0.0-alpha.152](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.151...@lunora/auth@1.0.0-alpha.152) (2026-09-24)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.138

## @lunora/auth [1.0.0-alpha.151](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.150...@lunora/auth@1.0.0-alpha.151) (2026-09-24)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.40
* **@lunora/values:** upgraded to 1.0.0-alpha.50
* **@lunora/server:** upgraded to 1.0.0-alpha.137

## @lunora/auth [1.0.0-alpha.150](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.149...@lunora/auth@1.0.0-alpha.150) (2026-09-23)

### Bug Fixes

* **auth:** qualify the account.issuer column probe ([#798](https://github.com/anolilab/lunora/issues/798)) ([631e727](https://github.com/anolilab/lunora/commit/631e72793268499d0713f9abc9439833aa7e0d09))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.136

## @lunora/auth [1.0.0-alpha.149](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.148...@lunora/auth@1.0.0-alpha.149) (2026-09-23)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.135

## @lunora/auth [1.0.0-alpha.148](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.147...@lunora/auth@1.0.0-alpha.148) (2026-09-22)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.134

## @lunora/auth [1.0.0-alpha.147](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.146...@lunora/auth@1.0.0-alpha.147) (2026-09-22)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.133

## @lunora/auth [1.0.0-alpha.146](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.145...@lunora/auth@1.0.0-alpha.146) (2026-09-21)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.132

## @lunora/auth [1.0.0-alpha.145](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.144...@lunora/auth@1.0.0-alpha.145) (2026-09-19)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.131

## @lunora/auth [1.0.0-alpha.144](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.143...@lunora/auth@1.0.0-alpha.144) (2026-09-19)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.130

## @lunora/auth [1.0.0-alpha.143](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.142...@lunora/auth@1.0.0-alpha.143) (2026-09-13)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.39
* **@lunora/values:** upgraded to 1.0.0-alpha.49
* **@lunora/server:** upgraded to 1.0.0-alpha.129

## @lunora/auth [1.0.0-alpha.142](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.141...@lunora/auth@1.0.0-alpha.142) (2026-09-13)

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


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.38
* **@lunora/values:** upgraded to 1.0.0-alpha.48
* **@lunora/server:** upgraded to 1.0.0-alpha.128

## @lunora/auth [1.0.0-alpha.141](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.140...@lunora/auth@1.0.0-alpha.141) (2026-09-12)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.37
* **@lunora/values:** upgraded to 1.0.0-alpha.47
* **@lunora/server:** upgraded to 1.0.0-alpha.127

## @lunora/auth [1.0.0-alpha.140](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.139...@lunora/auth@1.0.0-alpha.140) (2026-09-12)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.126

## @lunora/auth [1.0.0-alpha.139](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.138...@lunora/auth@1.0.0-alpha.139) (2026-09-12)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.125

## @lunora/auth [1.0.0-alpha.138](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.137...@lunora/auth@1.0.0-alpha.138) (2026-09-12)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.124

## @lunora/auth [1.0.0-alpha.137](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.136...@lunora/auth@1.0.0-alpha.137) (2026-09-12)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.123

## @lunora/auth [1.0.0-alpha.136](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.135...@lunora/auth@1.0.0-alpha.136) (2026-09-12)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.36
* **@lunora/values:** upgraded to 1.0.0-alpha.45
* **@lunora/server:** upgraded to 1.0.0-alpha.121

## @lunora/auth [1.0.0-alpha.135](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.134...@lunora/auth@1.0.0-alpha.135) (2026-09-12)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.120

## @lunora/auth [1.0.0-alpha.134](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.133...@lunora/auth@1.0.0-alpha.134) (2026-09-11)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.119

## @lunora/auth [1.0.0-alpha.133](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.132...@lunora/auth@1.0.0-alpha.133) (2026-09-11)

### Features

* **auth:** check the schema before the first write ([#692](https://github.com/anolilab/lunora/issues/692)) ([82329ea](https://github.com/anolilab/lunora/commit/82329ea7bac0e1002535bfe21b7a56df18929821))


### Dependencies

* **@lunora/values:** upgraded to 1.0.0-alpha.44
* **@lunora/server:** upgraded to 1.0.0-alpha.118

## @lunora/auth [1.0.0-alpha.132](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.131...@lunora/auth@1.0.0-alpha.132) (2026-09-10)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.117

## @lunora/auth [1.0.0-alpha.131](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.130...@lunora/auth@1.0.0-alpha.131) (2026-09-10)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.116

## @lunora/auth [1.0.0-alpha.130](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.129...@lunora/auth@1.0.0-alpha.130) (2026-09-08)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.115

## @lunora/auth [1.0.0-alpha.129](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.128...@lunora/auth@1.0.0-alpha.129) (2026-09-08)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.114

## @lunora/auth [1.0.0-alpha.128](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.127...@lunora/auth@1.0.0-alpha.128) (2026-09-08)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.113

## @lunora/auth [1.0.0-alpha.127](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.126...@lunora/auth@1.0.0-alpha.127) (2026-09-08)

### Bug Fixes

* the five alpha.238 field reports — auth inserts, invite-only, .vectors(), findUnique ([#671](https://github.com/anolilab/lunora/issues/671)) ([34677ef](https://github.com/anolilab/lunora/commit/34677ef5661a487340319de66bd37feaa73e7d71))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.112

## @lunora/auth [1.0.0-alpha.126](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.125...@lunora/auth@1.0.0-alpha.126) (2026-09-08)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.111

## @lunora/auth [1.0.0-alpha.125](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.124...@lunora/auth@1.0.0-alpha.125) (2026-09-08)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.110

## @lunora/auth [1.0.0-alpha.124](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.123...@lunora/auth@1.0.0-alpha.124) (2026-09-07)

### ⚠ BREAKING CHANGES

* **auth:** the `@better-auth/core`, `better-auth` and `@better-auth/sso` peer
ranges narrow from `>=1.7.1` to `>=1.7.3`. Now that no `issuer` is written, installing
against 1.7.1 or 1.7.2 resolves cleanly and then fails at runtime, because those
versions declare the column required.

Verified in a real Durable Object: workerd accepts `ALTER TABLE ... DROP COLUMN`, and
the test fails without the fix rather than passing either way.

### Bug Fixes

* **auth:** remove the reverted account.issuer column on migrate ([#661](https://github.com/anolilab/lunora/issues/661)) ([7d5cda9](https://github.com/anolilab/lunora/commit/7d5cda9a91ea873e8c62ac40930202ce20a0d4ab)), closes [#659](https://github.com/anolilab/lunora/issues/659)
* **deps:** pin the catalog entries that must not float, and repair the sweep ([#658](https://github.com/anolilab/lunora/issues/658)) ([9054697](https://github.com/anolilab/lunora/commit/9054697634d9497101ce8c697bc65fdd09ce8e65))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.109

## @lunora/auth [1.0.0-alpha.123](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.122...@lunora/auth@1.0.0-alpha.123) (2026-09-07)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.35
* **@lunora/values:** upgraded to 1.0.0-alpha.43
* **@lunora/server:** upgraded to 1.0.0-alpha.108

## @lunora/auth [1.0.0-alpha.122](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.121...@lunora/auth@1.0.0-alpha.122) (2026-09-06)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.107

## @lunora/auth [1.0.0-alpha.121](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.120...@lunora/auth@1.0.0-alpha.121) (2026-09-06)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.106

## @lunora/auth [1.0.0-alpha.120](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.119...@lunora/auth@1.0.0-alpha.120) (2026-09-06)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.33
* **@lunora/values:** upgraded to 1.0.0-alpha.41
* **@lunora/server:** upgraded to 1.0.0-alpha.105

## @lunora/auth [1.0.0-alpha.119](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.118...@lunora/auth@1.0.0-alpha.119) (2026-09-05)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.104

## @lunora/auth [1.0.0-alpha.118](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.117...@lunora/auth@1.0.0-alpha.118) (2026-09-05)

### ⚠ BREAKING CHANGES

* **ratelimit,auth:** `accessRoles()` and the `@lunora/cloudflare-access/roles` subpath are removed. Use
`createAccessResolver({ roles })` instead. `AccessRoleMap` now exports from the package root.

Corrects the three places that told a reader the two paths agree: the emit.ts comment claiming
`composeShapeReadWhere` is "exactly the request-time path", the package docs, and the RLS concept
page. The golden `_generated/shard.ts` fixture is regenerated for the emitted comment.

Second fix in the same resolver: a platform identity carrying no usable id suppressed the
configured JWT fallback. `??` falls through on nullish only, and `readPlatformIdentity` returns an
object for any non-null object result, `{}` included — so a caller presenting a valid
Cf-Access-Jwt-Assertion resolved anonymous with nothing verified and `onError` never firing. The
resolver now falls through whenever the platform identity yields no identity, and stays fail-closed
when neither path does. That trigger was reasoned from the code rather than observed — whether
Cloudflare ever returns such an identity is unverified — so the fix is deliberately defensive.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(ratelimit): stop a reserve stranding a key and misreporting retry

Three defects on the reserve path, all reachable through the public API and through
`token-budget.ts`, which clamps an oversized charge to capacity and reserves it.

A fixed window granted exactly one period's `rate` however many periods had elapsed, while the
rejection path persists nothing. A debt of at least `rate` therefore re-projected against that same
lone grant on every later call and the key stayed denied forever, told "retry next window" every
window. The projection now grants one `rate` per elapsed window, the way the token bucket refills
per elapsed millisecond; the existing capacity cap still bounds the result. The old test reserved 2
against rate 5 — a debt smaller than `rate`, which is the case that recovers — so it passed
throughout, and now covers a debt of a full `rate`.

The deny-list was stored verbatim while the incoming key was checked both normalized and raw, under
a comment claiming either form worked. Only a byte-exact repeat of the stored string matched: with
a trim+lowercase normalizer, `denyList: ["Abuse@Example.com"]` admitted a request keyed
`abuse@example.com` that consumed from the same storage bucket, so a banned caller shed the ban by
lower-casing their own email. Entries are now stored in both forms at construction.

A sliding-window reserve derived its `retryAfter` from the pre-reserve count while persisting
`currentCount + count`, so the time it reported was still denied when it arrived and the caller
burned a rejected attempt — a re-queued durable write wakes on that hint verbatim. It is now
derived from the count the call actually stores. The old assertion pinned 1200 under the title
"reports when the pressure clears"; the true clear time is 1334, and the test now re-evaluates at
the reported time to prove it is honoured.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(auth): trust cf-connecting-ip only behind Cloudflare

`resolveIp` in the audit hooks returned `cf-connecting-ip` before consulting `trustProxyHeaders`,
though that option's own docblock promises the opposite: "Defaults to false: off Cloudflare, with
no trusted proxy configured, the audit record's ip is omitted rather than populated from a
spoofable header."

Off Cloudflare nothing overwrites that header, so an attacker setting it per request owned the `ip`
on every sign-in, password-reset and mfa-disable row they generated — rows Studio surfaces through
`getAuthAuditLog`. Forensic impact only: nothing enforces on the audit ip.

It now applies the same `onCloudflareEdge()` gate that `create-auth.ts`'s
`defaultIpAddressHeaders` already applies, so this package's two client-IP resolvers cannot
disagree about who a request came from. `onCloudflareEdge` moves from a file-private const to a
named export of `create-auth.ts`; it is not re-exported from the package index, so the public API
is unchanged.

The existing cases asserting `cf-connecting-ip` did not say which runtime they ran on and passed
under Node's `navigator.userAgent`; they now stub the Cloudflare one explicitly, alongside two new
cases for the off-Cloudflare behaviour.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(runtime): key IP-less REST callers and 403 a deny-list hit

`createRestRateLimit` charged its limit with no key at all when `cf-connecting-ip` was absent,
putting every such caller in that limit's UNKEYED bucket — the same one a deliberately-global
charge of the name uses — so one anonymous caller could drain an app-wide limit. This is the
caller-pooling `@lunora/ratelimit`'s own middleware refuses outright. They now share a named
`no-trusted-ip` bucket, which keeps the blast radius to the IP-less callers themselves and makes
the pooling visible in storage; pass `options.key` to key them properly.

A deny-list hit carries `retryAfter: Infinity` and was mapped to 429 with the header
`Retry-After: Infinity`, inviting a client to keep retrying a denial that never clears. It now
answers 403 FORBIDDEN with no Retry-After, matching what both `@lunora/ratelimit` entry points
produce. `RateLimiterLike` gains the optional `reason` the limiter already returns.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

### Bug Fixes

* **auth,sql-store,codegen:** stop the auth migrator killing the isolate, and the global sweep re-running per request ([#613](https://github.com/anolilab/lunora/issues/613)) ([f170c82](https://github.com/anolilab/lunora/commit/f170c82b07857dad3053660d558a513e484309e8)), closes [#599](https://github.com/anolilab/lunora/issues/599) [#601](https://github.com/anolilab/lunora/issues/601) [#600](https://github.com/anolilab/lunora/issues/600) [#601](https://github.com/anolilab/lunora/issues/601)
* **ratelimit,auth:** unstick a bricked limiter and close the deny-list bypass ([#606](https://github.com/anolilab/lunora/issues/606)) ([fd7d6ad](https://github.com/anolilab/lunora/commit/fd7d6ad78e0b02d76c8e9a4f6807c4b95dda88ac))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.32
* **@lunora/values:** upgraded to 1.0.0-alpha.40
* **@lunora/server:** upgraded to 1.0.0-alpha.103

## @lunora/auth [1.0.0-alpha.117](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.116...@lunora/auth@1.0.0-alpha.117) (2026-09-05)

### Features

* **auth:** put sign-up invitations on the admin plane and in the studio ([#598](https://github.com/anolilab/lunora/issues/598)) ([4e5a38c](https://github.com/anolilab/lunora/commit/4e5a38cb48e5122c682c96dc1bc1c889d1604603)), closes [#602](https://github.com/anolilab/lunora/issues/602)

## @lunora/auth [1.0.0-alpha.116](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.115...@lunora/auth@1.0.0-alpha.116) (2026-09-04)

### Features

* **auth:** add invite-only sign-up ([#593](https://github.com/anolilab/lunora/issues/593)) ([88699b7](https://github.com/anolilab/lunora/commit/88699b7294756152e06721147483d5fa82912e5d))

## @lunora/auth [1.0.0-alpha.115](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.114...@lunora/auth@1.0.0-alpha.115) (2026-09-04)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.31
* **@lunora/values:** upgraded to 1.0.0-alpha.39
* **@lunora/server:** upgraded to 1.0.0-alpha.102

## @lunora/auth [1.0.0-alpha.114](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.113...@lunora/auth@1.0.0-alpha.114) (2026-09-03)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.101

## @lunora/auth [1.0.0-alpha.113](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.112...@lunora/auth@1.0.0-alpha.113) (2026-09-03)

### ⚠ BREAKING CHANGES

* 34 public API changes across mail, storage, payment, replica,
studio, workflow, agent, codegen, cli and the shard runtime. The full list is in

### Bug Fixes

* audit rounds 7-11 ([#579](https://github.com/anolilab/lunora/issues/579)) ([224a42a](https://github.com/anolilab/lunora/commit/224a42a741f524e0110da55917c79fd08c90a885))


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.30
* **@lunora/values:** upgraded to 1.0.0-alpha.38
* **@lunora/server:** upgraded to 1.0.0-alpha.100

## @lunora/auth [1.0.0-alpha.112](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.111...@lunora/auth@1.0.0-alpha.112) (2026-09-02)

### Bug Fixes

* **mail:** align inbound auth verdicts with the From domain ([#546](https://github.com/anolilab/lunora/issues/546)) ([44be01f](https://github.com/anolilab/lunora/commit/44be01f4b69a8ac03aa65c1530a55302c341825f))

## @lunora/auth [1.0.0-alpha.111](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.110...@lunora/auth@1.0.0-alpha.111) (2026-09-02)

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
* **@lunora/values:** upgraded to 1.0.0-alpha.37
* **@lunora/server:** upgraded to 1.0.0-alpha.99

## @lunora/auth [1.0.0-alpha.110](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.109...@lunora/auth@1.0.0-alpha.110) (2026-09-01)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.28
* **@lunora/values:** upgraded to 1.0.0-alpha.36
* **@lunora/server:** upgraded to 1.0.0-alpha.98

## @lunora/auth [1.0.0-alpha.109](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.108...@lunora/auth@1.0.0-alpha.109) (2026-09-01)

### ⚠ BREAKING CHANGES

* **shard-engine:** close round-3 audit findings across the data path, guards, mirrors and tests (#541)

### Bug Fixes

* **shard-engine:** close round-3 audit findings across the data path, guards, mirrors and tests ([#541](https://github.com/anolilab/lunora/issues/541)) ([dfc2d4d](https://github.com/anolilab/lunora/commit/dfc2d4d07bf8f67214122dc7f14d83a9b1533d07))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.97

## @lunora/auth [1.0.0-alpha.108](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.107...@lunora/auth@1.0.0-alpha.108) (2026-09-01)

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
* **@lunora/values:** upgraded to 1.0.0-alpha.35
* **@lunora/server:** upgraded to 1.0.0-alpha.96

## @lunora/auth [1.0.0-alpha.107](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.106...@lunora/auth@1.0.0-alpha.107) (2026-08-31)

### Bug Fixes

* close the silent-success class across all 55 packages ([#536](https://github.com/anolilab/lunora/issues/536)) ([dad6b74](https://github.com/anolilab/lunora/commit/dad6b74b79dd336b13f0b922a6ab32d3345c9657))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.95

## @lunora/auth [1.0.0-alpha.106](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.105...@lunora/auth@1.0.0-alpha.106) (2026-08-30)


### Dependencies

* **@lunora/values:** upgraded to 1.0.0-alpha.34
* **@lunora/server:** upgraded to 1.0.0-alpha.94

## @lunora/auth [1.0.0-alpha.105](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.104...@lunora/auth@1.0.0-alpha.105) (2026-08-29)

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
* **@lunora/values:** upgraded to 1.0.0-alpha.33
* **@lunora/server:** upgraded to 1.0.0-alpha.93

## @lunora/auth [1.0.0-alpha.104](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.103...@lunora/auth@1.0.0-alpha.104) (2026-08-28)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.25
* **@lunora/values:** upgraded to 1.0.0-alpha.32
* **@lunora/server:** upgraded to 1.0.0-alpha.92

## @lunora/auth [1.0.0-alpha.103](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.102...@lunora/auth@1.0.0-alpha.103) (2026-08-28)

### Bug Fixes

* **codegen:** close eight silent-drop gaps in procedure discovery ([#513](https://github.com/anolilab/lunora/issues/513)) ([e393e49](https://github.com/anolilab/lunora/commit/e393e494c0145ad78e0f2b1e27798ed96e7039a3))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.91

## @lunora/auth [1.0.0-alpha.102](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.101...@lunora/auth@1.0.0-alpha.102) (2026-08-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.90

## @lunora/auth [1.0.0-alpha.101](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.100...@lunora/auth@1.0.0-alpha.101) (2026-08-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.89

## @lunora/auth [1.0.0-alpha.100](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.99...@lunora/auth@1.0.0-alpha.100) (2026-08-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.88

## @lunora/auth [1.0.0-alpha.99](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.98...@lunora/auth@1.0.0-alpha.99) (2026-08-26)


### Dependencies

* **@lunora/values:** upgraded to 1.0.0-alpha.31
* **@lunora/server:** upgraded to 1.0.0-alpha.87

## @lunora/auth [1.0.0-alpha.98](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.97...@lunora/auth@1.0.0-alpha.98) (2026-08-26)


### Dependencies

* **@lunora/values:** upgraded to 1.0.0-alpha.30
* **@lunora/server:** upgraded to 1.0.0-alpha.86

## @lunora/auth [1.0.0-alpha.97](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.96...@lunora/auth@1.0.0-alpha.97) (2026-08-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.85

## @lunora/auth [1.0.0-alpha.96](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.95...@lunora/auth@1.0.0-alpha.96) (2026-08-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.24
* **@lunora/values:** upgraded to 1.0.0-alpha.29
* **@lunora/server:** upgraded to 1.0.0-alpha.84

## @lunora/auth [1.0.0-alpha.95](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.94...@lunora/auth@1.0.0-alpha.95) (2026-08-26)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.23
* **@lunora/values:** upgraded to 1.0.0-alpha.28
* **@lunora/server:** upgraded to 1.0.0-alpha.83

## @lunora/auth [1.0.0-alpha.94](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.93...@lunora/auth@1.0.0-alpha.94) (2026-08-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.82

## @lunora/auth [1.0.0-alpha.93](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.92...@lunora/auth@1.0.0-alpha.93) (2026-08-25)

## @lunora/auth [1.0.0-alpha.92](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.91...@lunora/auth@1.0.0-alpha.92) (2026-08-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.81

## @lunora/auth [1.0.0-alpha.91](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.90...@lunora/auth@1.0.0-alpha.91) (2026-08-25)

### Bug Fixes

* **auth:** close silent no-ops in admin paths ([#442](https://github.com/anolilab/lunora/issues/442)) ([68516d0](https://github.com/anolilab/lunora/commit/68516d0e9e189d0c37f2f63af076a293641d0219))

## @lunora/auth [1.0.0-alpha.90](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.89...@lunora/auth@1.0.0-alpha.90) (2026-08-25)

## @lunora/auth [1.0.0-alpha.89](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.88...@lunora/auth@1.0.0-alpha.89) (2026-08-24)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.80

## @lunora/auth [1.0.0-alpha.88](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.87...@lunora/auth@1.0.0-alpha.88) (2026-08-24)

### Features

* **auth:** upgrade better-auth to 1.7.1 and gate MCP on its OAuth ([#472](https://github.com/anolilab/lunora/issues/472)) ([7f17a35](https://github.com/anolilab/lunora/commit/7f17a35ba36d85163dd099e464a560b874190049))

## @lunora/auth [1.0.0-alpha.87](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.86...@lunora/auth@1.0.0-alpha.87) (2026-08-23)

### Build System

* migrate to @cloudflare/vitest-plugin v1 ([#470](https://github.com/anolilab/lunora/issues/470)) ([05c4937](https://github.com/anolilab/lunora/commit/05c49371c30d65907eec8719f27a117f9bcaaefc))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.79

## @lunora/auth [1.0.0-alpha.86](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.85...%40lunora%2Fauth%401.0.0-alpha.86) (2026-08-18)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.78

## @lunora/auth [1.0.0-alpha.85](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.84...%40lunora%2Fauth%401.0.0-alpha.85) (2026-08-18)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.77

## @lunora/auth [1.0.0-alpha.84](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.83...%40lunora%2Fauth%401.0.0-alpha.84) (2026-08-18)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.76

## @lunora/auth [1.0.0-alpha.83](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.82...%40lunora%2Fauth%401.0.0-alpha.83) (2026-08-15)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.75

## @lunora/auth [1.0.0-alpha.82](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.81...%40lunora%2Fauth%401.0.0-alpha.82) (2026-08-14)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.22
* **@lunora/server:** upgraded to 1.0.0-alpha.74
* **@lunora/values:** upgraded to 1.0.0-alpha.27

## @lunora/auth [1.0.0-alpha.81](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.80...%40lunora%2Fauth%401.0.0-alpha.81) (2026-08-12)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.73

## @lunora/auth [1.0.0-alpha.80](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.79...%40lunora%2Fauth%401.0.0-alpha.80) (2026-08-11)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.72

## @lunora/auth [1.0.0-alpha.79](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.78...%40lunora%2Fauth%401.0.0-alpha.79) (2026-08-11)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.21
* **@lunora/server:** upgraded to 1.0.0-alpha.71
* **@lunora/values:** upgraded to 1.0.0-alpha.26

## @lunora/auth [1.0.0-alpha.78](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.77...%40lunora%2Fauth%401.0.0-alpha.78) (2026-08-10)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.70

## @lunora/auth [1.0.0-alpha.77](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.76...%40lunora%2Fauth%401.0.0-alpha.77) (2026-08-09)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.18
* **@lunora/server:** upgraded to 1.0.0-alpha.68
* **@lunora/values:** upgraded to 1.0.0-alpha.23

## @lunora/auth [1.0.0-alpha.76](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.75...%40lunora%2Fauth%401.0.0-alpha.76) (2026-08-09)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.17
* **@lunora/server:** upgraded to 1.0.0-alpha.67
* **@lunora/values:** upgraded to 1.0.0-alpha.22

## @lunora/auth [1.0.0-alpha.75](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.74...%40lunora%2Fauth%401.0.0-alpha.75) (2026-08-07)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.66

## @lunora/auth [1.0.0-alpha.74](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.73...%40lunora%2Fauth%401.0.0-alpha.74) (2026-08-07)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.65

## @lunora/auth [1.0.0-alpha.73](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.72...%40lunora%2Fauth%401.0.0-alpha.73) (2026-08-07)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.16
* **@lunora/server:** upgraded to 1.0.0-alpha.64
* **@lunora/values:** upgraded to 1.0.0-alpha.21

## @lunora/auth [1.0.0-alpha.72](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.71...%40lunora%2Fauth%401.0.0-alpha.72) (2026-08-07)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.15
* **@lunora/server:** upgraded to 1.0.0-alpha.63
* **@lunora/values:** upgraded to 1.0.0-alpha.20

## @lunora/auth [1.0.0-alpha.71](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.70...%40lunora%2Fauth%401.0.0-alpha.71) (2026-08-04)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.14
* **@lunora/server:** upgraded to 1.0.0-alpha.62
* **@lunora/values:** upgraded to 1.0.0-alpha.19

## @lunora/auth [1.0.0-alpha.70](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.69...%40lunora%2Fauth%401.0.0-alpha.70) (2026-08-04)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.61
* **@lunora/values:** upgraded to 1.0.0-alpha.18

## @lunora/auth [1.0.0-alpha.69](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.68...%40lunora%2Fauth%401.0.0-alpha.69) (2026-08-04)

## @lunora/auth [1.0.0-alpha.68](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.67...%40lunora%2Fauth%401.0.0-alpha.68) (2026-08-04)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.13
* **@lunora/server:** upgraded to 1.0.0-alpha.60
* **@lunora/values:** upgraded to 1.0.0-alpha.17

## @lunora/auth [1.0.0-alpha.67](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.66...%40lunora%2Fauth%401.0.0-alpha.67) (2026-08-03)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.59
* **@lunora/values:** upgraded to 1.0.0-alpha.16

## @lunora/auth [1.0.0-alpha.66](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.65...%40lunora%2Fauth%401.0.0-alpha.66) (2026-08-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.58

## @lunora/auth [1.0.0-alpha.65](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.64...%40lunora%2Fauth%401.0.0-alpha.65) (2026-08-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.57

## @lunora/auth [1.0.0-alpha.64](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.63...%40lunora%2Fauth%401.0.0-alpha.64) (2026-07-31)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.56

## @lunora/auth [1.0.0-alpha.63](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.62...%40lunora%2Fauth%401.0.0-alpha.63) (2026-07-31)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.10
* **@lunora/server:** upgraded to 1.0.0-alpha.55
* **@lunora/values:** upgraded to 1.0.0-alpha.13

## @lunora/auth [1.0.0-alpha.62](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.61...%40lunora%2Fauth%401.0.0-alpha.62) (2026-07-31)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.54

## @lunora/auth [1.0.0-alpha.61](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.60...%40lunora%2Fauth%401.0.0-alpha.61) (2026-07-30)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.53

## @lunora/auth [1.0.0-alpha.60](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.59...%40lunora%2Fauth%401.0.0-alpha.60) (2026-07-30)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.52

## @lunora/auth [1.0.0-alpha.59](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.58...%40lunora%2Fauth%401.0.0-alpha.59) (2026-07-29)

## @lunora/auth [1.0.0-alpha.58](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.57...%40lunora%2Fauth%401.0.0-alpha.58) (2026-07-28)

## @lunora/auth [1.0.0-alpha.57](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.56...%40lunora%2Fauth%401.0.0-alpha.57) (2026-07-28)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.9
* **@lunora/server:** upgraded to 1.0.0-alpha.51
* **@lunora/values:** upgraded to 1.0.0-alpha.12

## @lunora/auth [1.0.0-alpha.56](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.55...%40lunora%2Fauth%401.0.0-alpha.56) (2026-07-28)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.50

## @lunora/auth [1.0.0-alpha.55](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.54...%40lunora%2Fauth%401.0.0-alpha.55) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.49

## @lunora/auth [1.0.0-alpha.54](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.53...%40lunora%2Fauth%401.0.0-alpha.54) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.48

## @lunora/auth [1.0.0-alpha.53](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.52...%40lunora%2Fauth%401.0.0-alpha.53) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.47

## @lunora/auth [1.0.0-alpha.52](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.51...%40lunora%2Fauth%401.0.0-alpha.52) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.46

## @lunora/auth [1.0.0-alpha.51](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.50...%40lunora%2Fauth%401.0.0-alpha.51) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.45

## @lunora/auth [1.0.0-alpha.50](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.49...%40lunora%2Fauth%401.0.0-alpha.50) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.44

## @lunora/auth [1.0.0-alpha.49](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.48...%40lunora%2Fauth%401.0.0-alpha.49) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.43

## @lunora/auth [1.0.0-alpha.48](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.47...%40lunora%2Fauth%401.0.0-alpha.48) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.42

## @lunora/auth [1.0.0-alpha.47](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.46...%40lunora%2Fauth%401.0.0-alpha.47) (2026-07-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.41

## @lunora/auth [1.0.0-alpha.46](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.45...%40lunora%2Fauth%401.0.0-alpha.46) (2026-07-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.40

## @lunora/auth [1.0.0-alpha.45](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.44...%40lunora%2Fauth%401.0.0-alpha.45) (2026-07-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.39

## @lunora/auth [1.0.0-alpha.44](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.43...%40lunora%2Fauth%401.0.0-alpha.44) (2026-07-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.38

## @lunora/auth [1.0.0-alpha.43](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.42...%40lunora%2Fauth%401.0.0-alpha.43) (2026-07-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.37

## @lunora/auth [1.0.0-alpha.42](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.41...%40lunora%2Fauth%401.0.0-alpha.42) (2026-07-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.36

## @lunora/auth [1.0.0-alpha.41](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.40...%40lunora%2Fauth%401.0.0-alpha.41) (2026-07-26)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.35

## @lunora/auth [1.0.0-alpha.40](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.39...%40lunora%2Fauth%401.0.0-alpha.40) (2026-07-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.34

## @lunora/auth [1.0.0-alpha.39](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.38...%40lunora%2Fauth%401.0.0-alpha.39) (2026-07-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.33

## @lunora/auth [1.0.0-alpha.38](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.37...%40lunora%2Fauth%401.0.0-alpha.38) (2026-07-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.32

## @lunora/auth [1.0.0-alpha.37](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.36...%40lunora%2Fauth%401.0.0-alpha.37) (2026-07-25)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.8
* **@lunora/server:** upgraded to 1.0.0-alpha.31
* **@lunora/values:** upgraded to 1.0.0-alpha.11

## @lunora/auth [1.0.0-alpha.36](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.35...%40lunora%2Fauth%401.0.0-alpha.36) (2026-07-23)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.30
* **@lunora/values:** upgraded to 1.0.0-alpha.10

## @lunora/auth [1.0.0-alpha.35](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.34...%40lunora%2Fauth%401.0.0-alpha.35) (2026-07-21)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.29

## @lunora/auth [1.0.0-alpha.34](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.33...%40lunora%2Fauth%401.0.0-alpha.34) (2026-07-20)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.6
* **@lunora/server:** upgraded to 1.0.0-alpha.28
* **@lunora/values:** upgraded to 1.0.0-alpha.9

## @lunora/auth [1.0.0-alpha.33](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.32...%40lunora%2Fauth%401.0.0-alpha.33) (2026-07-19)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.27

## @lunora/auth [1.0.0-alpha.32](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.31...%40lunora%2Fauth%401.0.0-alpha.32) (2026-07-18)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.26

## @lunora/auth [1.0.0-alpha.31](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.30...%40lunora%2Fauth%401.0.0-alpha.31) (2026-07-17)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.5
* **@lunora/server:** upgraded to 1.0.0-alpha.25
* **@lunora/values:** upgraded to 1.0.0-alpha.8

## @lunora/auth [1.0.0-alpha.30](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.29...%40lunora%2Fauth%401.0.0-alpha.30) (2026-07-13)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.24

## @lunora/auth [1.0.0-alpha.29](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.28...%40lunora%2Fauth%401.0.0-alpha.29) (2026-07-11)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.4
* **@lunora/server:** upgraded to 1.0.0-alpha.23
* **@lunora/values:** upgraded to 1.0.0-alpha.7

## @lunora/auth [1.0.0-alpha.28](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.27...%40lunora%2Fauth%401.0.0-alpha.28) (2026-07-10)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.22

## @lunora/auth [1.0.0-alpha.27](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.26...%40lunora%2Fauth%401.0.0-alpha.27) (2026-07-08)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.3
* **@lunora/server:** upgraded to 1.0.0-alpha.21
* **@lunora/values:** upgraded to 1.0.0-alpha.6

## @lunora/auth [1.0.0-alpha.26](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.25...%40lunora%2Fauth%401.0.0-alpha.26) (2026-07-08)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.20

## @lunora/auth [1.0.0-alpha.25](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.24...%40lunora%2Fauth%401.0.0-alpha.25) (2026-07-07)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.18

## @lunora/auth [1.0.0-alpha.24](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.23...%40lunora%2Fauth%401.0.0-alpha.24) (2026-07-04)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.2
* **@lunora/server:** upgraded to 1.0.0-alpha.17
* **@lunora/values:** upgraded to 1.0.0-alpha.5

## @lunora/auth [1.0.0-alpha.23](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.22...%40lunora%2Fauth%401.0.0-alpha.23) (2026-07-04)

## @lunora/auth [1.0.0-alpha.22](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.21...%40lunora%2Fauth%401.0.0-alpha.22) (2026-07-04)

## @lunora/auth [1.0.0-alpha.21](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.20...%40lunora%2Fauth%401.0.0-alpha.21) (2026-07-04)

## @lunora/auth [1.0.0-alpha.20](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.19...%40lunora%2Fauth%401.0.0-alpha.20) (2026-07-04)

## @lunora/auth [1.0.0-alpha.19](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.18...%40lunora%2Fauth%401.0.0-alpha.19) (2026-07-04)

## @lunora/auth [1.0.0-alpha.18](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.17...%40lunora%2Fauth%401.0.0-alpha.18) (2026-07-04)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.16

## @lunora/auth [1.0.0-alpha.17](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.16...%40lunora%2Fauth%401.0.0-alpha.17) (2026-07-03)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.15

## @lunora/auth [1.0.0-alpha.16](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.15...%40lunora%2Fauth%401.0.0-alpha.16) (2026-07-03)


### Dependencies

* **@lunora/errors:** upgraded to 1.0.0-alpha.1
* **@lunora/server:** upgraded to 1.0.0-alpha.14
* **@lunora/values:** upgraded to 1.0.0-alpha.4

## @lunora/auth [1.0.0-alpha.15](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.14...%40lunora%2Fauth%401.0.0-alpha.15) (2026-07-03)

## @lunora/auth [1.0.0-alpha.14](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.13...%40lunora%2Fauth%401.0.0-alpha.14) (2026-07-03)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.13

## @lunora/auth [1.0.0-alpha.13](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.12...%40lunora%2Fauth%401.0.0-alpha.13) (2026-07-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.12

## @lunora/auth [1.0.0-alpha.12](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.11...%40lunora%2Fauth%401.0.0-alpha.12) (2026-07-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.11

## @lunora/auth [1.0.0-alpha.11](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.10...%40lunora%2Fauth%401.0.0-alpha.11) (2026-07-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.10

## @lunora/auth [1.0.0-alpha.10](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.9...%40lunora%2Fauth%401.0.0-alpha.10) (2026-07-02)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.9

## @lunora/auth [1.0.0-alpha.9](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.8...%40lunora%2Fauth%401.0.0-alpha.9) (2026-07-01)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.8

## @lunora/auth [1.0.0-alpha.8](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.7...%40lunora%2Fauth%401.0.0-alpha.8) (2026-06-30)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.7

## @lunora/auth [1.0.0-alpha.7](https://github.com/anolilab/lunora/compare/%40lunora%2Fauth%401.0.0-alpha.6...%40lunora%2Fauth%401.0.0-alpha.7) (2026-06-29)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.6

## @lunora/auth [1.0.0-alpha.6](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.5...@lunora/auth@1.0.0-alpha.6) (2026-06-27)

### Features

* **queue:** add queues, pipelines, secrets bindings + studio queues page ([#30](https://github.com/anolilab/lunora/issues/30)) ([131460c](https://github.com/anolilab/lunora/commit/131460c5826f2ef600fa0ef81248ede91835dd0c)), closes [#29](https://github.com/anolilab/lunora/issues/29) [#31](https://github.com/anolilab/lunora/issues/31) [visulima#714](https://github.com/visulima/visulima/issues/714)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.5
* **@lunora/values:** upgraded to 1.0.0-alpha.3

## @lunora/auth [1.0.0-alpha.5](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.4...@lunora/auth@1.0.0-alpha.5) (2026-06-27)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.4

## @lunora/auth [1.0.0-alpha.4](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.3...@lunora/auth@1.0.0-alpha.4) (2026-06-27)

### Miscellaneous Chores

* update our og pacakge image ([63e6811](https://github.com/anolilab/lunora/commit/63e6811e2dfb94bc2cc38c05292b527e884660b5))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.3
* **@lunora/values:** upgraded to 1.0.0-alpha.2

## @lunora/auth [1.0.0-alpha.3](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.2...@lunora/auth@1.0.0-alpha.3) (2026-06-25)


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.2

## @lunora/auth [1.0.0-alpha.2](https://github.com/anolilab/lunora/compare/@lunora/auth@1.0.0-alpha.1...@lunora/auth@1.0.0-alpha.2) (2026-06-24)

### Features

* **r2sql:** typed R2 SQL client with window functions, DISTINCT and set ops ([#26](https://github.com/anolilab/lunora/issues/26)) ([fe9546b](https://github.com/anolilab/lunora/commit/fe9546bb3473875d47939bf93e6fbb81084a07aa))

### Miscellaneous Chores

* **deps:** wire fallow into every package ([896a81d](https://github.com/anolilab/lunora/commit/896a81d39a064293234bba3b734cde1036e81a67))

## @lunora/auth 1.0.0-alpha.1 (2026-06-21)

### Features

* publish all packages publicly for the initial alpha release ([91781b4](https://github.com/anolilab/lunora/commit/91781b485bf7a9891805c6851fe393de5f87ef40))

### Miscellaneous Chores

* lunora start ([786b573](https://github.com/anolilab/lunora/commit/786b5735d986bca4df64ccf642273a085bf7d574))
* normalize package.json key order ([d7a25f0](https://github.com/anolilab/lunora/commit/d7a25f00e0f665dd113ad17e98081b9bd69a1989))


### Dependencies

* **@lunora/server:** upgraded to 1.0.0-alpha.1
* **@lunora/values:** upgraded to 1.0.0-alpha.1
