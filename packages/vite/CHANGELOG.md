## @lunora/vite [1.0.0-alpha.445](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.444...@lunora/vite@1.0.0-alpha.445) (2026-12-22)

- release every package

## @lunora/vite [1.0.0-alpha.444](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.443...@lunora/vite@1.0.0-alpha.444) (2026-12-18)

- fix(vite): read codegen inputs from the named config, skip it under celld (#1913)

## @lunora/vite [1.0.0-alpha.443](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.442...@lunora/vite@1.0.0-alpha.443) (2026-12-17)

- feat(cli): commit lunora dev mutations to deployed shards under --allow-remote-writes (#1930)

## @lunora/vite [1.0.0-alpha.442](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.441...@lunora/vite@1.0.0-alpha.442) (2026-12-17)

- fix(config): check the config a configPath names (#1931)

## @lunora/vite [1.0.0-alpha.441](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.440...@lunora/vite@1.0.0-alpha.441) (2026-12-17)

- feat(studio): show remote-data sessions in Studio and run them under vite (#1928)

## @lunora/vite [1.0.0-alpha.440](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.439...@lunora/vite@1.0.0-alpha.440) (2026-12-16)

- feat(cli)!: add lunora pull to copy deployed shard data into dev (#1899)

## @lunora/vite [1.0.0-alpha.439](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.438...@lunora/vite@1.0.0-alpha.439) (2026-12-16)

- fix(config): harden dev-vars scaffolding against pipes, links and stale state (#1914)
- fix(vite): close the watch bench's servers so no regeneration outlives a row (#1912)
- feat(vite): show a lunora error's docs link in the dev overlay (#1893)
- fix(vite): prepare .dev.vars beside the worker's wrangler config (#1902)
- feat(vite): name the BYO Cloudflare plugin's config (#1897)

## @lunora/vite [1.0.0-alpha.438](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.437...@lunora/vite@1.0.0-alpha.438) (2026-12-15)

- fix(runtime): skip jurisdiction pin in local dev (#1889)

## @lunora/vite [1.0.0-alpha.437](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.436...@lunora/vite@1.0.0-alpha.437) (2026-12-14)

- fix!: close the remaining whisper refusal and join gaps (#1880)

## @lunora/vite [1.0.0-alpha.436](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.435...@lunora/vite@1.0.0-alpha.436) (2026-12-05)

- fix(vite): report new lunora/ files in dev, and log a SIGTERM shutdown (#1851)

## @lunora/vite [1.0.0-alpha.435](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.434...@lunora/vite@1.0.0-alpha.435) (2026-12-04)

- fix(config): read .dev.vars when checking the scheduler origin in dev (#1824)

## @lunora/vite [1.0.0-alpha.434](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.433...@lunora/vite@1.0.0-alpha.434) (2026-12-01)

- deps(test)!: update vitest to 5 and CodSpeed to 6 (#1804)

## @lunora/vite [1.0.0-alpha.433](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.432...@lunora/vite@1.0.0-alpha.433) (2026-11-30)

- perf(vite): skip the worker reload when generated output is unchanged (#1777)

## @lunora/vite [1.0.0-alpha.432](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.431...@lunora/vite@1.0.0-alpha.432) (2026-11-29)

- perf(vite): keep the codegen project after a failed run (#1762)

## @lunora/vite [1.0.0-alpha.431](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.430...@lunora/vite@1.0.0-alpha.431) (2026-11-28)

- fix(cli)!: keep dev crash reports, append to .gitignore, share check-ignore (#1743)

## @lunora/vite [1.0.0-alpha.430](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.429...@lunora/vite@1.0.0-alpha.430) (2026-11-22)

- Republish with the internal dependency ranges the release commit declares. These tarballs were packed from the manifest read before the version step, so they shipped older floors (an existing lockfile could keep a sibling that lacks what the code imports) and some exact pins such as `@lunora/platform@1.0.0-alpha.80` (installs hold a second copy). The release tool now publishes the versioned manifest (#1666).

## @lunora/vite [1.0.0-alpha.429](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.428...@lunora/vite@1.0.0-alpha.429) (2026-11-05)

- feat(vite): dev-loop hints, binding-drift notice and env.ts check (#1494)

## @lunora/vite [1.0.0-alpha.428](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.427...@lunora/vite@1.0.0-alpha.428) (2026-11-05)

- feat(config): security and cache headers for static assets, scoped run_worker_first (#1487)

## @lunora/vite [1.0.0-alpha.427](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.426...@lunora/vite@1.0.0-alpha.427) (2026-11-04)

- Serve the advisor procedure list from a generated sidecar and an opt-in companion Worker instead of the generated worker (#1465, #1473). Breaking on alpha: `__lunora_admin__:getAdvisorProcedures`, `ShardDO.advisorProcedures()` and the `LUNORA_ADVISOR_PROCEDURES` literal are removed; re-run `lunora codegen` after upgrading, or `tsc` fails with TS4113 on the old `_generated/shard.ts`.

## @lunora/vite [1.0.0-alpha.426](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.425...@lunora/vite@1.0.0-alpha.426) (2026-11-04)

- Release 1.0.0-alpha.426. Commit a2f1851 set this version and it was never published, so it is released from HEAD.

## @lunora/vite [1.0.0-alpha.425](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.424...@lunora/vite@1.0.0-alpha.425) (2026-11-03)

### Build System

* **typecheck:** check lint:types with tsrs instead of tsc ([#1450](https://github.com/anolilab/lunora/issues/1450)) ([34dab36](https://github.com/anolilab/lunora/commit/34dab36db2d19fdfa95dcedf470994fa660002b4))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.396
* **@lunora/config:** upgraded to 1.0.0-alpha.452
* **@lunora/studio:** upgraded to 1.0.0-alpha.375

## @lunora/vite [1.0.0-alpha.424](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.423...@lunora/vite@1.0.0-alpha.424) (2026-11-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.395
* **@lunora/config:** upgraded to 1.0.0-alpha.451
* **@lunora/studio:** upgraded to 1.0.0-alpha.374

## @lunora/vite [1.0.0-alpha.423](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.422...@lunora/vite@1.0.0-alpha.423) (2026-11-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.393
* **@lunora/config:** upgraded to 1.0.0-alpha.450

## @lunora/vite [1.0.0-alpha.422](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.421...@lunora/vite@1.0.0-alpha.422) (2026-11-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.392
* **@lunora/config:** upgraded to 1.0.0-alpha.449

## @lunora/vite [1.0.0-alpha.421](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.420...@lunora/vite@1.0.0-alpha.421) (2026-11-02)

### Bug Fixes

* **codegen:** read lazy functions where codegen reads excludes ([#1444](https://github.com/anolilab/lunora/issues/1444)) ([d4f9d49](https://github.com/anolilab/lunora/commit/d4f9d490a7c04cf93a5f451319fef03da7354f4c))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.391
* **@lunora/config:** upgraded to 1.0.0-alpha.448

## @lunora/vite [1.0.0-alpha.420](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.419...@lunora/vite@1.0.0-alpha.420) (2026-11-02)

### ⚠ BREAKING CHANGES

* **codegen:** the `lazyFunctions` option is removed from `lunora()`
(@lunora/vite) and the Rspack/Rsbuild plugin options (@lunora/rspack). Set
`codegen: { lazyFunctions: true }` in lunora.config.ts instead.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(vite): re-read codegen.lazyFunctions on config save

The vite and rspack plugins refuse the removed `lazyFunctions` option with
an error that points at `codegen.lazyFunctions` in lunora.config. Before,
a plugin that still passed it regenerated the eager registry silently.

The codegen watcher now regenerates when a config save flips
`codegen.lazyFunctions`, since that flag decides the shape of _generated/.
Other config saves still do not regenerate.

A non-boolean `codegen.lazyFunctions` warns once per config version, not on
every codegen run.
* **codegen:** the `lazyFunctions` option of the vite and rspack plugins is
removed. Set `codegen: { lazyFunctions: true }` in lunora.config, or pass
--lazy-functions for one run.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

### Bug Fixes

* **codegen:** read lazyFunctions from lunora.config in every entry point ([#1414](https://github.com/anolilab/lunora/issues/1414)) ([485a3d5](https://github.com/anolilab/lunora/commit/485a3d57d596c9b1fbe98cf58e50a274a6148d60))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.390
* **@lunora/config:** upgraded to 1.0.0-alpha.447

## @lunora/vite [1.0.0-alpha.419](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.418...@lunora/vite@1.0.0-alpha.419) (2026-11-02)

### Features

* **runtime:** named, revocable admin tokens ([#1402](https://github.com/anolilab/lunora/issues/1402)) ([6efd702](https://github.com/anolilab/lunora/commit/6efd70285fcfe0dd5525b298494bca771c3f6a8c))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.389
* **@lunora/config:** upgraded to 1.0.0-alpha.446
* **@lunora/studio:** upgraded to 1.0.0-alpha.373

## @lunora/vite [1.0.0-alpha.418](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.417...@lunora/vite@1.0.0-alpha.418) (2026-11-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.388
* **@lunora/config:** upgraded to 1.0.0-alpha.445
* **@lunora/errors:** upgraded to 1.0.0-alpha.84
* **@lunora/studio:** upgraded to 1.0.0-alpha.372

## @lunora/vite [1.0.0-alpha.417](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.416...@lunora/vite@1.0.0-alpha.417) (2026-11-02)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.444
* **@lunora/studio:** upgraded to 1.0.0-alpha.371

## @lunora/vite [1.0.0-alpha.416](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.415...@lunora/vite@1.0.0-alpha.416) (2026-11-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.385
* **@lunora/config:** upgraded to 1.0.0-alpha.442
* **@lunora/errors:** upgraded to 1.0.0-alpha.82
* **@lunora/studio:** upgraded to 1.0.0-alpha.370

## @lunora/vite [1.0.0-alpha.415](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.414...@lunora/vite@1.0.0-alpha.415) (2026-11-01)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.441
* **@lunora/studio:** upgraded to 1.0.0-alpha.369

## @lunora/vite [1.0.0-alpha.414](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.413...@lunora/vite@1.0.0-alpha.414) (2026-10-31)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.440

## @lunora/vite [1.0.0-alpha.413](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.412...@lunora/vite@1.0.0-alpha.413) (2026-10-31)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.384
* **@lunora/config:** upgraded to 1.0.0-alpha.439
* **@lunora/errors:** upgraded to 1.0.0-alpha.81
* **@lunora/studio:** upgraded to 1.0.0-alpha.368

## @lunora/vite [1.0.0-alpha.412](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.411...@lunora/vite@1.0.0-alpha.412) (2026-10-31)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.383
* **@lunora/config:** upgraded to 1.0.0-alpha.438
* **@lunora/studio:** upgraded to 1.0.0-alpha.367

## @lunora/vite [1.0.0-alpha.411](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.410...@lunora/vite@1.0.0-alpha.411) (2026-10-31)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.382
* **@lunora/config:** upgraded to 1.0.0-alpha.437
* **@lunora/studio:** upgraded to 1.0.0-alpha.366

## @lunora/vite [1.0.0-alpha.410](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.409...@lunora/vite@1.0.0-alpha.410) (2026-10-31)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.381
* **@lunora/config:** upgraded to 1.0.0-alpha.436
* **@lunora/errors:** upgraded to 1.0.0-alpha.80
* **@lunora/studio:** upgraded to 1.0.0-alpha.365

## @lunora/vite [1.0.0-alpha.409](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.408...@lunora/vite@1.0.0-alpha.409) (2026-10-31)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.435
* **@lunora/studio:** upgraded to 1.0.0-alpha.364

## @lunora/vite [1.0.0-alpha.408](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.407...@lunora/vite@1.0.0-alpha.408) (2026-10-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.379
* **@lunora/config:** upgraded to 1.0.0-alpha.434
* **@lunora/studio:** upgraded to 1.0.0-alpha.363

## @lunora/vite [1.0.0-alpha.407](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.406...@lunora/vite@1.0.0-alpha.407) (2026-10-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.378
* **@lunora/config:** upgraded to 1.0.0-alpha.433
* **@lunora/studio:** upgraded to 1.0.0-alpha.362

## @lunora/vite [1.0.0-alpha.406](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.405...@lunora/vite@1.0.0-alpha.406) (2026-10-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.377
* **@lunora/config:** upgraded to 1.0.0-alpha.432
* **@lunora/studio:** upgraded to 1.0.0-alpha.361

## @lunora/vite [1.0.0-alpha.405](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.404...@lunora/vite@1.0.0-alpha.405) (2026-10-30)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.431
* **@lunora/studio:** upgraded to 1.0.0-alpha.360

## @lunora/vite [1.0.0-alpha.404](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.403...@lunora/vite@1.0.0-alpha.404) (2026-10-30)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.430
* **@lunora/studio:** upgraded to 1.0.0-alpha.359

## @lunora/vite [1.0.0-alpha.403](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.402...@lunora/vite@1.0.0-alpha.403) (2026-10-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.374
* **@lunora/config:** upgraded to 1.0.0-alpha.429
* **@lunora/studio:** upgraded to 1.0.0-alpha.358

## @lunora/vite [1.0.0-alpha.402](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.401...@lunora/vite@1.0.0-alpha.402) (2026-10-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.373
* **@lunora/config:** upgraded to 1.0.0-alpha.428
* **@lunora/studio:** upgraded to 1.0.0-alpha.357

## @lunora/vite [1.0.0-alpha.401](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.400...@lunora/vite@1.0.0-alpha.401) (2026-10-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.372
* **@lunora/config:** upgraded to 1.0.0-alpha.427

## @lunora/vite [1.0.0-alpha.400](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.399...@lunora/vite@1.0.0-alpha.400) (2026-10-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.371
* **@lunora/config:** upgraded to 1.0.0-alpha.426
* **@lunora/studio:** upgraded to 1.0.0-alpha.356

## @lunora/vite [1.0.0-alpha.399](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.398...@lunora/vite@1.0.0-alpha.399) (2026-10-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.370
* **@lunora/config:** upgraded to 1.0.0-alpha.425
* **@lunora/studio:** upgraded to 1.0.0-alpha.355

## @lunora/vite [1.0.0-alpha.398](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.397...@lunora/vite@1.0.0-alpha.398) (2026-10-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.369
* **@lunora/config:** upgraded to 1.0.0-alpha.424
* **@lunora/studio:** upgraded to 1.0.0-alpha.354

## @lunora/vite [1.0.0-alpha.397](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.396...@lunora/vite@1.0.0-alpha.397) (2026-10-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.368
* **@lunora/config:** upgraded to 1.0.0-alpha.423

## @lunora/vite [1.0.0-alpha.396](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.395...@lunora/vite@1.0.0-alpha.396) (2026-10-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.367
* **@lunora/config:** upgraded to 1.0.0-alpha.422
* **@lunora/studio:** upgraded to 1.0.0-alpha.353

## @lunora/vite [1.0.0-alpha.395](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.394...@lunora/vite@1.0.0-alpha.395) (2026-10-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.366
* **@lunora/config:** upgraded to 1.0.0-alpha.421
* **@lunora/studio:** upgraded to 1.0.0-alpha.352

## @lunora/vite [1.0.0-alpha.394](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.393...@lunora/vite@1.0.0-alpha.394) (2026-10-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.365
* **@lunora/config:** upgraded to 1.0.0-alpha.420
* **@lunora/studio:** upgraded to 1.0.0-alpha.351

## @lunora/vite [1.0.0-alpha.393](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.392...@lunora/vite@1.0.0-alpha.393) (2026-10-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.364
* **@lunora/config:** upgraded to 1.0.0-alpha.419
* **@lunora/studio:** upgraded to 1.0.0-alpha.350

## @lunora/vite [1.0.0-alpha.392](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.391...@lunora/vite@1.0.0-alpha.392) (2026-10-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.363
* **@lunora/config:** upgraded to 1.0.0-alpha.418
* **@lunora/errors:** upgraded to 1.0.0-alpha.73
* **@lunora/studio:** upgraded to 1.0.0-alpha.349

## @lunora/vite [1.0.0-alpha.391](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.390...@lunora/vite@1.0.0-alpha.391) (2026-10-27)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.417

## @lunora/vite [1.0.0-alpha.390](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.389...@lunora/vite@1.0.0-alpha.390) (2026-10-27)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.416
* **@lunora/studio:** upgraded to 1.0.0-alpha.348

## @lunora/vite [1.0.0-alpha.389](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.388...@lunora/vite@1.0.0-alpha.389) (2026-10-26)

### Bug Fixes

* **vite:** stop test:bench rebuilding its dependencies mid-run ([#1354](https://github.com/anolilab/lunora/issues/1354)) ([b88cfdf](https://github.com/anolilab/lunora/commit/b88cfdff4321603236daf07dc35fdfad3abf0d8b))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.361
* **@lunora/config:** upgraded to 1.0.0-alpha.415
* **@lunora/studio:** upgraded to 1.0.0-alpha.347

## @lunora/vite [1.0.0-alpha.388](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.387...@lunora/vite@1.0.0-alpha.388) (2026-10-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.360
* **@lunora/config:** upgraded to 1.0.0-alpha.414

## @lunora/vite [1.0.0-alpha.387](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.386...@lunora/vite@1.0.0-alpha.387) (2026-10-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.359
* **@lunora/config:** upgraded to 1.0.0-alpha.413

## @lunora/vite [1.0.0-alpha.386](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.385...@lunora/vite@1.0.0-alpha.386) (2026-10-26)

### Performance Improvements

* **vite:** stop repeating startup work per build pass and per save ([#1339](https://github.com/anolilab/lunora/issues/1339)) ([aaef949](https://github.com/anolilab/lunora/commit/aaef9498c186af4533789dc826d4ce84ee805691))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.358
* **@lunora/config:** upgraded to 1.0.0-alpha.412
* **@lunora/errors:** upgraded to 1.0.0-alpha.72
* **@lunora/studio:** upgraded to 1.0.0-alpha.346

## @lunora/vite [1.0.0-alpha.385](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.384...@lunora/vite@1.0.0-alpha.385) (2026-10-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.357
* **@lunora/config:** upgraded to 1.0.0-alpha.411
* **@lunora/studio:** upgraded to 1.0.0-alpha.345

## @lunora/vite [1.0.0-alpha.384](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.383...@lunora/vite@1.0.0-alpha.384) (2026-10-26)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.410

## @lunora/vite [1.0.0-alpha.383](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.382...@lunora/vite@1.0.0-alpha.383) (2026-10-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.355
* **@lunora/config:** upgraded to 1.0.0-alpha.409
* **@lunora/studio:** upgraded to 1.0.0-alpha.344

## @lunora/vite [1.0.0-alpha.382](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.381...@lunora/vite@1.0.0-alpha.382) (2026-10-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.354
* **@lunora/config:** upgraded to 1.0.0-alpha.408
* **@lunora/studio:** upgraded to 1.0.0-alpha.343

## @lunora/vite [1.0.0-alpha.381](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.380...@lunora/vite@1.0.0-alpha.381) (2026-10-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.353
* **@lunora/config:** upgraded to 1.0.0-alpha.407
* **@lunora/errors:** upgraded to 1.0.0-alpha.71
* **@lunora/studio:** upgraded to 1.0.0-alpha.342

## @lunora/vite [1.0.0-alpha.380](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.379...@lunora/vite@1.0.0-alpha.380) (2026-10-25)

### Bug Fixes

* **config:** celld audit fixes ([#1283](https://github.com/anolilab/lunora/issues/1283)) ([6fd7854](https://github.com/anolilab/lunora/commit/6fd78547928d41d3569ba71cf94683dac7f49b94))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.352
* **@lunora/config:** upgraded to 1.0.0-alpha.406
* **@lunora/studio:** upgraded to 1.0.0-alpha.341

## @lunora/vite [1.0.0-alpha.379](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.378...@lunora/vite@1.0.0-alpha.379) (2026-10-25)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.405
* **@lunora/studio:** upgraded to 1.0.0-alpha.340

## @lunora/vite [1.0.0-alpha.378](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.377...@lunora/vite@1.0.0-alpha.378) (2026-10-25)

### Bug Fixes

* bug, security and perf fixes from the 2026-10-19 audit ([#1272](https://github.com/anolilab/lunora/issues/1272)) ([7f9d455](https://github.com/anolilab/lunora/commit/7f9d455405fc23686ee253a404b7e231dc5bb702))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.351
* **@lunora/config:** upgraded to 1.0.0-alpha.404
* **@lunora/errors:** upgraded to 1.0.0-alpha.70
* **@lunora/studio:** upgraded to 1.0.0-alpha.339

## @lunora/vite [1.0.0-alpha.377](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.376...@lunora/vite@1.0.0-alpha.377) (2026-10-24)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.350
* **@lunora/config:** upgraded to 1.0.0-alpha.403
* **@lunora/errors:** upgraded to 1.0.0-alpha.69
* **@lunora/studio:** upgraded to 1.0.0-alpha.338

## @lunora/vite [1.0.0-alpha.376](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.375...@lunora/vite@1.0.0-alpha.376) (2026-10-23)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.402
* **@lunora/studio:** upgraded to 1.0.0-alpha.337

## @lunora/vite [1.0.0-alpha.375](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.374...@lunora/vite@1.0.0-alpha.375) (2026-10-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.349
* **@lunora/config:** upgraded to 1.0.0-alpha.401
* **@lunora/studio:** upgraded to 1.0.0-alpha.336

## @lunora/vite [1.0.0-alpha.374](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.373...@lunora/vite@1.0.0-alpha.374) (2026-10-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.348
* **@lunora/config:** upgraded to 1.0.0-alpha.400
* **@lunora/studio:** upgraded to 1.0.0-alpha.335

## @lunora/vite [1.0.0-alpha.373](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.372...@lunora/vite@1.0.0-alpha.373) (2026-10-22)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.347
* **@lunora/config:** upgraded to 1.0.0-alpha.399
* **@lunora/studio:** upgraded to 1.0.0-alpha.334

## @lunora/vite [1.0.0-alpha.372](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.371...@lunora/vite@1.0.0-alpha.372) (2026-10-22)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.398

## @lunora/vite [1.0.0-alpha.371](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.370...@lunora/vite@1.0.0-alpha.371) (2026-10-22)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.345
* **@lunora/config:** upgraded to 1.0.0-alpha.397

## @lunora/vite [1.0.0-alpha.370](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.369...@lunora/vite@1.0.0-alpha.370) (2026-10-22)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.344
* **@lunora/config:** upgraded to 1.0.0-alpha.396

## @lunora/vite [1.0.0-alpha.369](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.368...@lunora/vite@1.0.0-alpha.369) (2026-10-22)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.395

## @lunora/vite [1.0.0-alpha.368](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.367...@lunora/vite@1.0.0-alpha.368) (2026-10-22)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.343
* **@lunora/config:** upgraded to 1.0.0-alpha.394
* **@lunora/studio:** upgraded to 1.0.0-alpha.332

## @lunora/vite [1.0.0-alpha.367](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.366...@lunora/vite@1.0.0-alpha.367) (2026-10-22)

### Features

* **vite:** write the server bundle's metafile for lunora build ([#1290](https://github.com/anolilab/lunora/issues/1290)) ([9f88e40](https://github.com/anolilab/lunora/commit/9f88e407777daaecec07363ddf733219327c7b73))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.393

## @lunora/vite [1.0.0-alpha.366](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.365...@lunora/vite@1.0.0-alpha.366) (2026-10-21)

### Features

* **cli:** run the vite or rsbuild build before lunora build ([#1289](https://github.com/anolilab/lunora/issues/1289)) ([5a93210](https://github.com/anolilab/lunora/commit/5a9321020df6c55a50805745177e903fa90a4570))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.392

## @lunora/vite [1.0.0-alpha.365](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.364...@lunora/vite@1.0.0-alpha.365) (2026-10-20)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.340
* **@lunora/config:** upgraded to 1.0.0-alpha.391
* **@lunora/errors:** upgraded to 1.0.0-alpha.68
* **@lunora/studio:** upgraded to 1.0.0-alpha.331

## @lunora/vite [1.0.0-alpha.364](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.363...@lunora/vite@1.0.0-alpha.364) (2026-10-20)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.339
* **@lunora/config:** upgraded to 1.0.0-alpha.390
* **@lunora/studio:** upgraded to 1.0.0-alpha.330

## @lunora/vite [1.0.0-alpha.363](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.362...@lunora/vite@1.0.0-alpha.363) (2026-10-20)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.389
* **@lunora/studio:** upgraded to 1.0.0-alpha.329

## @lunora/vite [1.0.0-alpha.362](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.361...@lunora/vite@1.0.0-alpha.362) (2026-10-20)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.338
* **@lunora/config:** upgraded to 1.0.0-alpha.388
* **@lunora/studio:** upgraded to 1.0.0-alpha.328

## @lunora/vite [1.0.0-alpha.361](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.360...@lunora/vite@1.0.0-alpha.361) (2026-10-20)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.337
* **@lunora/config:** upgraded to 1.0.0-alpha.387
* **@lunora/studio:** upgraded to 1.0.0-alpha.327

## @lunora/vite [1.0.0-alpha.360](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.359...@lunora/vite@1.0.0-alpha.360) (2026-10-20)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.336
* **@lunora/config:** upgraded to 1.0.0-alpha.386
* **@lunora/errors:** upgraded to 1.0.0-alpha.67
* **@lunora/studio:** upgraded to 1.0.0-alpha.326

## @lunora/vite [1.0.0-alpha.359](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.358...@lunora/vite@1.0.0-alpha.359) (2026-10-20)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.335
* **@lunora/config:** upgraded to 1.0.0-alpha.385
* **@lunora/errors:** upgraded to 1.0.0-alpha.66
* **@lunora/studio:** upgraded to 1.0.0-alpha.325

## @lunora/vite [1.0.0-alpha.358](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.357...@lunora/vite@1.0.0-alpha.358) (2026-10-20)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.384
* **@lunora/studio:** upgraded to 1.0.0-alpha.324

## @lunora/vite [1.0.0-alpha.357](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.356...@lunora/vite@1.0.0-alpha.357) (2026-10-19)

### Bug Fixes

* **rspack:** re-read target when the dev worker starts ([#1279](https://github.com/anolilab/lunora/issues/1279)) ([66e0ee1](https://github.com/anolilab/lunora/commit/66e0ee114e4d444c8291001219c56e5b51de61c5))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.334
* **@lunora/config:** upgraded to 1.0.0-alpha.383
* **@lunora/errors:** upgraded to 1.0.0-alpha.65
* **@lunora/studio:** upgraded to 1.0.0-alpha.323

## @lunora/vite [1.0.0-alpha.356](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.355...@lunora/vite@1.0.0-alpha.356) (2026-10-19)

### Performance Improvements

* **codegen:** seed the type program from lunora/ and its global declarations ([#1259](https://github.com/anolilab/lunora/issues/1259)) ([1003c51](https://github.com/anolilab/lunora/commit/1003c518ef0f2e24660995fe4b9aa22eebb8ec10))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.333
* **@lunora/config:** upgraded to 1.0.0-alpha.382
* **@lunora/errors:** upgraded to 1.0.0-alpha.64
* **@lunora/studio:** upgraded to 1.0.0-alpha.322

## @lunora/vite [1.0.0-alpha.355](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.354...@lunora/vite@1.0.0-alpha.355) (2026-10-19)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.331
* **@lunora/config:** upgraded to 1.0.0-alpha.381
* **@lunora/studio:** upgraded to 1.0.0-alpha.321

## @lunora/vite [1.0.0-alpha.354](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.353...@lunora/vite@1.0.0-alpha.354) (2026-10-19)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.330
* **@lunora/config:** upgraded to 1.0.0-alpha.380
* **@lunora/errors:** upgraded to 1.0.0-alpha.63
* **@lunora/studio:** upgraded to 1.0.0-alpha.320

## @lunora/vite [1.0.0-alpha.353](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.352...@lunora/vite@1.0.0-alpha.353) (2026-10-19)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.329
* **@lunora/config:** upgraded to 1.0.0-alpha.379
* **@lunora/studio:** upgraded to 1.0.0-alpha.319

## @lunora/vite [1.0.0-alpha.352](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.351...@lunora/vite@1.0.0-alpha.352) (2026-10-19)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.328
* **@lunora/config:** upgraded to 1.0.0-alpha.378

## @lunora/vite [1.0.0-alpha.351](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.350...@lunora/vite@1.0.0-alpha.351) (2026-10-18)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.327
* **@lunora/config:** upgraded to 1.0.0-alpha.377
* **@lunora/studio:** upgraded to 1.0.0-alpha.318

## @lunora/vite [1.0.0-alpha.350](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.349...@lunora/vite@1.0.0-alpha.350) (2026-10-18)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.376

## @lunora/vite [1.0.0-alpha.349](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.348...@lunora/vite@1.0.0-alpha.349) (2026-10-18)

### Features

* **cli:** provision KV and Hyperdrive bindings, and serve Hyperdrive from PGlite in dev ([#1242](https://github.com/anolilab/lunora/issues/1242)) ([1b38891](https://github.com/anolilab/lunora/commit/1b388917c15564a88693f41d204d458bfaf0d1b0))
* **codegen:** load procedure modules on demand ([#1236](https://github.com/anolilab/lunora/issues/1236)) ([655247d](https://github.com/anolilab/lunora/commit/655247d2c806433e656aec35ec69e2fa5133071c))
* **config:** write the Artifacts binding and leave it out when logged out ([#1243](https://github.com/anolilab/lunora/issues/1243)) ([5e7f80f](https://github.com/anolilab/lunora/commit/5e7f80fb9b3f28868606455d9f48a05000e45162))

### Bug Fixes

* **codegen:** address review of the lazy function registry ([#1236](https://github.com/anolilab/lunora/issues/1236)) ([#1239](https://github.com/anolilab/lunora/issues/1239)) ([424449a](https://github.com/anolilab/lunora/commit/424449a14263e4714fb19185c323cbb3892ac901))

## @lunora/vite [1.0.0-alpha.348](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.347...@lunora/vite@1.0.0-alpha.348) (2026-10-16)

### Performance Improvements

* **cli:** load commands on demand and keep ts-morph off the light import path ([#1224](https://github.com/anolilab/lunora/issues/1224)) ([695a17d](https://github.com/anolilab/lunora/commit/695a17d5255c650ff20d8618ff92d06ee729de9a))

## @lunora/vite [1.0.0-alpha.347](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.346...@lunora/vite@1.0.0-alpha.347) (2026-10-14)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.349
* **@lunora/studio:** upgraded to 1.0.0-alpha.296

## @lunora/vite [1.0.0-alpha.346](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.345...@lunora/vite@1.0.0-alpha.346) (2026-10-14)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.300
* **@lunora/config:** upgraded to 1.0.0-alpha.348
* **@lunora/studio:** upgraded to 1.0.0-alpha.295

## @lunora/vite [1.0.0-alpha.345](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.344...@lunora/vite@1.0.0-alpha.345) (2026-10-14)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.299
* **@lunora/config:** upgraded to 1.0.0-alpha.347
* **@lunora/studio:** upgraded to 1.0.0-alpha.294

## @lunora/vite [1.0.0-alpha.344](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.343...@lunora/vite@1.0.0-alpha.344) (2026-10-14)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.298
* **@lunora/config:** upgraded to 1.0.0-alpha.346
* **@lunora/studio:** upgraded to 1.0.0-alpha.293

## @lunora/vite [1.0.0-alpha.343](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.342...@lunora/vite@1.0.0-alpha.343) (2026-10-14)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.345
* **@lunora/studio:** upgraded to 1.0.0-alpha.292

## @lunora/vite [1.0.0-alpha.342](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.341...@lunora/vite@1.0.0-alpha.342) (2026-10-14)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.297
* **@lunora/config:** upgraded to 1.0.0-alpha.344
* **@lunora/errors:** upgraded to 1.0.0-alpha.54
* **@lunora/studio:** upgraded to 1.0.0-alpha.291

## @lunora/vite [1.0.0-alpha.341](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.340...@lunora/vite@1.0.0-alpha.341) (2026-10-13)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.296
* **@lunora/config:** upgraded to 1.0.0-alpha.343
* **@lunora/studio:** upgraded to 1.0.0-alpha.290

## @lunora/vite [1.0.0-alpha.340](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.339...@lunora/vite@1.0.0-alpha.340) (2026-10-13)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.295
* **@lunora/config:** upgraded to 1.0.0-alpha.342

## @lunora/vite [1.0.0-alpha.339](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.338...@lunora/vite@1.0.0-alpha.339) (2026-10-12)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.294
* **@lunora/config:** upgraded to 1.0.0-alpha.341
* **@lunora/errors:** upgraded to 1.0.0-alpha.53
* **@lunora/studio:** upgraded to 1.0.0-alpha.289

## @lunora/vite [1.0.0-alpha.338](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.337...@lunora/vite@1.0.0-alpha.338) (2026-10-12)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.293
* **@lunora/config:** upgraded to 1.0.0-alpha.340
* **@lunora/studio:** upgraded to 1.0.0-alpha.288

## @lunora/vite [1.0.0-alpha.337](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.336...@lunora/vite@1.0.0-alpha.337) (2026-10-12)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.292
* **@lunora/config:** upgraded to 1.0.0-alpha.339
* **@lunora/studio:** upgraded to 1.0.0-alpha.287

## @lunora/vite [1.0.0-alpha.336](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.335...@lunora/vite@1.0.0-alpha.336) (2026-10-11)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.338
* **@lunora/studio:** upgraded to 1.0.0-alpha.286

## @lunora/vite [1.0.0-alpha.335](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.334...@lunora/vite@1.0.0-alpha.335) (2026-10-10)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.337
* **@lunora/studio:** upgraded to 1.0.0-alpha.285

## @lunora/vite [1.0.0-alpha.334](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.333...@lunora/vite@1.0.0-alpha.334) (2026-10-10)

### Bug Fixes

* **dev:** drop the ai binding without a cf login ([#1097](https://github.com/anolilab/lunora/issues/1097)) ([2844e76](https://github.com/anolilab/lunora/commit/2844e76e381effe33054018417ae392979a28da2))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.291
* **@lunora/config:** upgraded to 1.0.0-alpha.336

## @lunora/vite [1.0.0-alpha.333](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.332...@lunora/vite@1.0.0-alpha.333) (2026-10-10)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.335

## @lunora/vite [1.0.0-alpha.332](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.331...@lunora/vite@1.0.0-alpha.332) (2026-10-10)

### Features

* **config:** enable upload_source_maps on the cloudflare target ([#1094](https://github.com/anolilab/lunora/issues/1094)) ([4a22914](https://github.com/anolilab/lunora/commit/4a22914343d6464b2c84e9a3b68fd6e3234db006))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.334

## @lunora/vite [1.0.0-alpha.331](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.330...@lunora/vite@1.0.0-alpha.331) (2026-10-10)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.290
* **@lunora/config:** upgraded to 1.0.0-alpha.333
* **@lunora/studio:** upgraded to 1.0.0-alpha.284

## @lunora/vite [1.0.0-alpha.330](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.329...@lunora/vite@1.0.0-alpha.330) (2026-10-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.289
* **@lunora/config:** upgraded to 1.0.0-alpha.332
* **@cloudflare/vite-plugin:** 1.62.5 → 1.63.1

## @lunora/vite [1.0.0-alpha.329](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.328...@lunora/vite@1.0.0-alpha.329) (2026-10-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.287
* **@lunora/config:** upgraded to 1.0.0-alpha.331

## @lunora/vite [1.0.0-alpha.328](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.327...@lunora/vite@1.0.0-alpha.328) (2026-10-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.285
* **@lunora/config:** upgraded to 1.0.0-alpha.330

## @lunora/vite [1.0.0-alpha.327](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.326...@lunora/vite@1.0.0-alpha.327) (2026-10-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.284
* **@lunora/config:** upgraded to 1.0.0-alpha.329

## @lunora/vite [1.0.0-alpha.326](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.325...@lunora/vite@1.0.0-alpha.326) (2026-10-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.283
* **@lunora/config:** upgraded to 1.0.0-alpha.328
* **@lunora/studio:** upgraded to 1.0.0-alpha.281

## @lunora/vite [1.0.0-alpha.325](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.324...@lunora/vite@1.0.0-alpha.325) (2026-10-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.282
* **@lunora/config:** upgraded to 1.0.0-alpha.327
* **@lunora/studio:** upgraded to 1.0.0-alpha.280

## @lunora/vite [1.0.0-alpha.324](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.323...@lunora/vite@1.0.0-alpha.324) (2026-10-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.281
* **@lunora/config:** upgraded to 1.0.0-alpha.326

## @lunora/vite [1.0.0-alpha.323](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.322...@lunora/vite@1.0.0-alpha.323) (2026-10-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.280
* **@lunora/config:** upgraded to 1.0.0-alpha.325
* **@lunora/studio:** upgraded to 1.0.0-alpha.279

## @lunora/vite [1.0.0-alpha.322](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.321...@lunora/vite@1.0.0-alpha.322) (2026-10-08)

### Bug Fixes

* **queue:** route renamed queues, add maxConcurrency, type ctx.queues ([#1041](https://github.com/anolilab/lunora/issues/1041)) ([57c6a86](https://github.com/anolilab/lunora/commit/57c6a867ca68630d8662fe78196c4afa6cf35517))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.279
* **@lunora/config:** upgraded to 1.0.0-alpha.324
* **@lunora/studio:** upgraded to 1.0.0-alpha.278

## @lunora/vite [1.0.0-alpha.321](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.320...@lunora/vite@1.0.0-alpha.321) (2026-10-08)

### Bug Fixes

* **notify:** errors range, per-message urgency, channel secrets, SW hang ([#1043](https://github.com/anolilab/lunora/issues/1043)) ([f0e6b1c](https://github.com/anolilab/lunora/commit/f0e6b1cea73d9f5f05b793a1ebf79306e159c148))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.278
* **@lunora/config:** upgraded to 1.0.0-alpha.323
* **@lunora/errors:** upgraded to 1.0.0-alpha.52
* **@lunora/studio:** upgraded to 1.0.0-alpha.277

## @lunora/vite [1.0.0-alpha.320](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.319...@lunora/vite@1.0.0-alpha.320) (2026-10-08)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.277
* **@lunora/config:** upgraded to 1.0.0-alpha.322
* **@lunora/studio:** upgraded to 1.0.0-alpha.276

## @lunora/vite [1.0.0-alpha.319](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.318...@lunora/vite@1.0.0-alpha.319) (2026-10-07)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.321

## @lunora/vite [1.0.0-alpha.318](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.317...@lunora/vite@1.0.0-alpha.318) (2026-10-07)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.276
* **@lunora/config:** upgraded to 1.0.0-alpha.320
* **@lunora/studio:** upgraded to 1.0.0-alpha.275

## @lunora/vite [1.0.0-alpha.317](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.316...@lunora/vite@1.0.0-alpha.317) (2026-10-07)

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

* **@lunora/codegen:** upgraded to 1.0.0-alpha.275
* **@lunora/config:** upgraded to 1.0.0-alpha.319
* **@lunora/studio:** upgraded to 1.0.0-alpha.274

## @lunora/vite [1.0.0-alpha.316](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.315...@lunora/vite@1.0.0-alpha.316) (2026-10-07)

### Features

* **codegen:** type rpc services from a declaration snapshot ([#1024](https://github.com/anolilab/lunora/issues/1024)) ([6c6e766](https://github.com/anolilab/lunora/commit/6c6e7660fb4a33c48a6c3798254b4c6d91559593))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.274
* **@lunora/config:** upgraded to 1.0.0-alpha.318
* **@lunora/studio:** upgraded to 1.0.0-alpha.273

## @lunora/vite [1.0.0-alpha.315](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.314...@lunora/vite@1.0.0-alpha.315) (2026-10-07)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.273
* **@lunora/config:** upgraded to 1.0.0-alpha.317
* **@lunora/studio:** upgraded to 1.0.0-alpha.272

## @lunora/vite [1.0.0-alpha.314](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.313...@lunora/vite@1.0.0-alpha.314) (2026-10-06)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.272
* **@lunora/config:** upgraded to 1.0.0-alpha.316
* **@lunora/studio:** upgraded to 1.0.0-alpha.271

## @lunora/vite [1.0.0-alpha.313](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.312...@lunora/vite@1.0.0-alpha.313) (2026-10-06)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.271
* **@lunora/config:** upgraded to 1.0.0-alpha.315

## @lunora/vite [1.0.0-alpha.312](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.311...@lunora/vite@1.0.0-alpha.312) (2026-10-06)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.270
* **@lunora/config:** upgraded to 1.0.0-alpha.314
* **@lunora/studio:** upgraded to 1.0.0-alpha.270

## @lunora/vite [1.0.0-alpha.311](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.310...@lunora/vite@1.0.0-alpha.311) (2026-10-06)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.269
* **@lunora/config:** upgraded to 1.0.0-alpha.313
* **@lunora/studio:** upgraded to 1.0.0-alpha.269

## @lunora/vite [1.0.0-alpha.310](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.309...@lunora/vite@1.0.0-alpha.310) (2026-10-06)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.268
* **@lunora/config:** upgraded to 1.0.0-alpha.312
* **@lunora/studio:** upgraded to 1.0.0-alpha.268

## @lunora/vite [1.0.0-alpha.309](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.308...@lunora/vite@1.0.0-alpha.309) (2026-10-06)

### Features

* durable object class budget check and opt-in merged class ([#995](https://github.com/anolilab/lunora/issues/995)) ([fa5a78e](https://github.com/anolilab/lunora/commit/fa5a78ed39f03c5d39c9d209fc83c49f27bdb6f7))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.267
* **@lunora/config:** upgraded to 1.0.0-alpha.311
* **@lunora/studio:** upgraded to 1.0.0-alpha.267

## @lunora/vite [1.0.0-alpha.308](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.307...@lunora/vite@1.0.0-alpha.308) (2026-10-06)

### Bug Fixes

* **codegen:** skip test files and judge ternary owner values by branch ([#993](https://github.com/anolilab/lunora/issues/993)) ([12f3a7a](https://github.com/anolilab/lunora/commit/12f3a7abeb7ff4e79b437b54a9b4530b70a0c3e0))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.266
* **@lunora/config:** upgraded to 1.0.0-alpha.310

## @lunora/vite [1.0.0-alpha.307](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.306...@lunora/vite@1.0.0-alpha.307) (2026-10-05)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.309
* **@lunora/studio:** upgraded to 1.0.0-alpha.266

## @lunora/vite [1.0.0-alpha.306](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.305...@lunora/vite@1.0.0-alpha.306) (2026-10-05)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.265
* **@lunora/config:** upgraded to 1.0.0-alpha.308
* **@lunora/studio:** upgraded to 1.0.0-alpha.265
* **@cloudflare/vite-plugin:** 1.62.4 → 1.62.5
* **@visulima/vite-overlay:** 2.0.32 → 2.0.41

## @lunora/vite [1.0.0-alpha.305](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.304...@lunora/vite@1.0.0-alpha.305) (2026-10-05)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.264
* **@lunora/config:** upgraded to 1.0.0-alpha.307
* **@lunora/studio:** upgraded to 1.0.0-alpha.264

## @lunora/vite [1.0.0-alpha.304](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.303...@lunora/vite@1.0.0-alpha.304) (2026-10-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.263
* **@lunora/config:** upgraded to 1.0.0-alpha.306
* **@lunora/studio:** upgraded to 1.0.0-alpha.263

## @lunora/vite [1.0.0-alpha.303](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.302...@lunora/vite@1.0.0-alpha.303) (2026-10-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.262
* **@lunora/config:** upgraded to 1.0.0-alpha.305
* **@lunora/studio:** upgraded to 1.0.0-alpha.262

## @lunora/vite [1.0.0-alpha.302](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.301...@lunora/vite@1.0.0-alpha.302) (2026-10-04)

### Features

* **cli:** warn when a project has a cloudflare cli config ([#965](https://github.com/anolilab/lunora/issues/965)) ([070d20d](https://github.com/anolilab/lunora/commit/070d20d3d139d012b93410f9d8fb519305e30e38)), closes [#964](https://github.com/anolilab/lunora/issues/964) [#964](https://github.com/anolilab/lunora/issues/964)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.261
* **@lunora/config:** upgraded to 1.0.0-alpha.304
* **@lunora/studio:** upgraded to 1.0.0-alpha.261

## @lunora/vite [1.0.0-alpha.301](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.300...@lunora/vite@1.0.0-alpha.301) (2026-10-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.260
* **@lunora/config:** upgraded to 1.0.0-alpha.303
* **@lunora/studio:** upgraded to 1.0.0-alpha.260

## @lunora/vite [1.0.0-alpha.300](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.299...@lunora/vite@1.0.0-alpha.300) (2026-10-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.259
* **@lunora/config:** upgraded to 1.0.0-alpha.302

## @lunora/vite [1.0.0-alpha.299](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.298...@lunora/vite@1.0.0-alpha.299) (2026-10-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.258
* **@lunora/config:** upgraded to 1.0.0-alpha.301
* **@lunora/studio:** upgraded to 1.0.0-alpha.259

## @lunora/vite [1.0.0-alpha.298](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.297...@lunora/vite@1.0.0-alpha.298) (2026-10-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.257
* **@lunora/config:** upgraded to 1.0.0-alpha.300
* **@lunora/studio:** upgraded to 1.0.0-alpha.258

## @lunora/vite [1.0.0-alpha.297](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.296...@lunora/vite@1.0.0-alpha.297) (2026-10-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.256
* **@lunora/config:** upgraded to 1.0.0-alpha.299
* **@lunora/studio:** upgraded to 1.0.0-alpha.257

## @lunora/vite [1.0.0-alpha.296](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.295...@lunora/vite@1.0.0-alpha.296) (2026-10-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.255
* **@lunora/config:** upgraded to 1.0.0-alpha.298

## @lunora/vite [1.0.0-alpha.295](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.294...@lunora/vite@1.0.0-alpha.295) (2026-10-03)

### Features

* **cli:** add lunora dev --tunnel via cloudflare quick tunnels ([#941](https://github.com/anolilab/lunora/issues/941)) ([1446ad1](https://github.com/anolilab/lunora/commit/1446ad1f290f56f54de54b055d873ae434d3bdd7))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.254
* **@lunora/config:** upgraded to 1.0.0-alpha.297
* **@lunora/studio:** upgraded to 1.0.0-alpha.256

## @lunora/vite [1.0.0-alpha.294](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.293...@lunora/vite@1.0.0-alpha.294) (2026-10-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.253
* **@lunora/config:** upgraded to 1.0.0-alpha.296
* **@lunora/studio:** upgraded to 1.0.0-alpha.255

## @lunora/vite [1.0.0-alpha.293](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.292...@lunora/vite@1.0.0-alpha.293) (2026-10-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.252
* **@lunora/config:** upgraded to 1.0.0-alpha.295
* **@lunora/errors:** upgraded to 1.0.0-alpha.50
* **@lunora/studio:** upgraded to 1.0.0-alpha.254

## @lunora/vite [1.0.0-alpha.292](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.291...@lunora/vite@1.0.0-alpha.292) (2026-10-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.251
* **@lunora/config:** upgraded to 1.0.0-alpha.294
* **@lunora/studio:** upgraded to 1.0.0-alpha.253

## @lunora/vite [1.0.0-alpha.291](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.290...@lunora/vite@1.0.0-alpha.291) (2026-10-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.248
* **@lunora/config:** upgraded to 1.0.0-alpha.293
* **@lunora/studio:** upgraded to 1.0.0-alpha.250

## @lunora/vite [1.0.0-alpha.290](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.289...@lunora/vite@1.0.0-alpha.290) (2026-10-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.247
* **@lunora/config:** upgraded to 1.0.0-alpha.292
* **@lunora/studio:** upgraded to 1.0.0-alpha.249

## @lunora/vite [1.0.0-alpha.289](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.288...@lunora/vite@1.0.0-alpha.289) (2026-10-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.246
* **@lunora/config:** upgraded to 1.0.0-alpha.291
* **@lunora/studio:** upgraded to 1.0.0-alpha.248

## @lunora/vite [1.0.0-alpha.288](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.287...@lunora/vite@1.0.0-alpha.288) (2026-10-02)

### Features

* **codegen:** typed service bindings to sibling workers ([#918](https://github.com/anolilab/lunora/issues/918)) ([e57cf93](https://github.com/anolilab/lunora/commit/e57cf930ea443c21b1d1d6abf2600d031f010c5c))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.245
* **@lunora/config:** upgraded to 1.0.0-alpha.290
* **@lunora/studio:** upgraded to 1.0.0-alpha.247

## @lunora/vite [1.0.0-alpha.287](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.286...@lunora/vite@1.0.0-alpha.287) (2026-10-01)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.244
* **@lunora/config:** upgraded to 1.0.0-alpha.289
* **@lunora/studio:** upgraded to 1.0.0-alpha.246

## @lunora/vite [1.0.0-alpha.286](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.285...@lunora/vite@1.0.0-alpha.286) (2026-10-01)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.243
* **@lunora/config:** upgraded to 1.0.0-alpha.288
* **@lunora/studio:** upgraded to 1.0.0-alpha.245

## @lunora/vite [1.0.0-alpha.285](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.284...@lunora/vite@1.0.0-alpha.285) (2026-09-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.242
* **@lunora/config:** upgraded to 1.0.0-alpha.287
* **@lunora/errors:** upgraded to 1.0.0-alpha.48
* **@lunora/studio:** upgraded to 1.0.0-alpha.244

## @lunora/vite [1.0.0-alpha.284](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.283...@lunora/vite@1.0.0-alpha.284) (2026-09-30)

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
* **@lunora/config:** upgraded to 1.0.0-alpha.286
* **@lunora/studio:** upgraded to 1.0.0-alpha.243

## @lunora/vite [1.0.0-alpha.283](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.282...@lunora/vite@1.0.0-alpha.283) (2026-09-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.240
* **@lunora/config:** upgraded to 1.0.0-alpha.285
* **@lunora/studio:** upgraded to 1.0.0-alpha.242

## @lunora/vite [1.0.0-alpha.282](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.281...@lunora/vite@1.0.0-alpha.282) (2026-09-30)

### Features

* Rsbuild templates (React SPA + TanStack Start) with Studio under @lunora/rspack ([#909](https://github.com/anolilab/lunora/issues/909)) ([2d8b101](https://github.com/anolilab/lunora/commit/2d8b10146738ff8f1c06db9414006af69555b5f0))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.284

## @lunora/vite [1.0.0-alpha.281](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.280...@lunora/vite@1.0.0-alpha.281) (2026-09-29)

### Features

* **platform-celld:** add celld as a platform host ([#359](https://github.com/anolilab/lunora/issues/359)) ([6391cbc](https://github.com/anolilab/lunora/commit/6391cbc295c64e0ffbab2eddf17eb36faa513767))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.238
* **@lunora/config:** upgraded to 1.0.0-alpha.283
* **@lunora/studio:** upgraded to 1.0.0-alpha.241

## @lunora/vite [1.0.0-alpha.280](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.279...@lunora/vite@1.0.0-alpha.280) (2026-09-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.237
* **@lunora/config:** upgraded to 1.0.0-alpha.282
* **@lunora/studio:** upgraded to 1.0.0-alpha.240

## @lunora/vite [1.0.0-alpha.279](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.278...@lunora/vite@1.0.0-alpha.279) (2026-09-29)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.281
* **@lunora/studio:** upgraded to 1.0.0-alpha.239

## @lunora/vite [1.0.0-alpha.278](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.277...@lunora/vite@1.0.0-alpha.278) (2026-09-28)

### Features

* **rspack:** add an Rspack/webpack adapter ([#898](https://github.com/anolilab/lunora/issues/898)) ([79a869f](https://github.com/anolilab/lunora/commit/79a869fb488b7ddaadd284299f3c635d4fcd27d0)), closes [#906](https://github.com/anolilab/lunora/issues/906)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.236
* **@lunora/config:** upgraded to 1.0.0-alpha.280

## @lunora/vite [1.0.0-alpha.277](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.276...@lunora/vite@1.0.0-alpha.277) (2026-09-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.235
* **@lunora/config:** upgraded to 1.0.0-alpha.279
* **@lunora/studio:** upgraded to 1.0.0-alpha.238

## @lunora/vite [1.0.0-alpha.276](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.275...@lunora/vite@1.0.0-alpha.276) (2026-09-28)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.278
* **@lunora/studio:** upgraded to 1.0.0-alpha.237

## @lunora/vite [1.0.0-alpha.275](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.274...@lunora/vite@1.0.0-alpha.275) (2026-09-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.234
* **@lunora/config:** upgraded to 1.0.0-alpha.277
* **@lunora/studio:** upgraded to 1.0.0-alpha.236

## @lunora/vite [1.0.0-alpha.274](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.273...@lunora/vite@1.0.0-alpha.274) (2026-09-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.233
* **@lunora/config:** upgraded to 1.0.0-alpha.276
* **@lunora/errors:** upgraded to 1.0.0-alpha.46
* **@lunora/studio:** upgraded to 1.0.0-alpha.235

## @lunora/vite [1.0.0-alpha.273](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.272...@lunora/vite@1.0.0-alpha.273) (2026-09-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.232
* **@lunora/config:** upgraded to 1.0.0-alpha.275
* **@lunora/studio:** upgraded to 1.0.0-alpha.234

## @lunora/vite [1.0.0-alpha.272](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.271...@lunora/vite@1.0.0-alpha.272) (2026-09-27)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.274
* **@lunora/studio:** upgraded to 1.0.0-alpha.233

## @lunora/vite [1.0.0-alpha.271](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.270...@lunora/vite@1.0.0-alpha.271) (2026-09-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.231
* **@lunora/config:** upgraded to 1.0.0-alpha.273
* **@lunora/studio:** upgraded to 1.0.0-alpha.232

## @lunora/vite [1.0.0-alpha.270](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.269...@lunora/vite@1.0.0-alpha.270) (2026-09-27)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.272
* **@lunora/studio:** upgraded to 1.0.0-alpha.231

## @lunora/vite [1.0.0-alpha.269](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.268...@lunora/vite@1.0.0-alpha.269) (2026-09-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.230
* **@lunora/config:** upgraded to 1.0.0-alpha.271
* **@lunora/studio:** upgraded to 1.0.0-alpha.230

## @lunora/vite [1.0.0-alpha.268](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.267...@lunora/vite@1.0.0-alpha.268) (2026-09-27)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.270
* **@lunora/studio:** upgraded to 1.0.0-alpha.229

## @lunora/vite [1.0.0-alpha.267](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.266...@lunora/vite@1.0.0-alpha.267) (2026-09-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.229
* **@lunora/config:** upgraded to 1.0.0-alpha.269
* **@lunora/errors:** upgraded to 1.0.0-alpha.45
* **@lunora/studio:** upgraded to 1.0.0-alpha.227

## @lunora/vite [1.0.0-alpha.266](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.265...@lunora/vite@1.0.0-alpha.266) (2026-09-27)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.268
* **@lunora/studio:** upgraded to 1.0.0-alpha.226

## @lunora/vite [1.0.0-alpha.265](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.264...@lunora/vite@1.0.0-alpha.265) (2026-09-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.228
* **@lunora/config:** upgraded to 1.0.0-alpha.267
* **@lunora/studio:** upgraded to 1.0.0-alpha.225

## @lunora/vite [1.0.0-alpha.264](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.263...@lunora/vite@1.0.0-alpha.264) (2026-09-26)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.266
* **@lunora/studio:** upgraded to 1.0.0-alpha.224

## @lunora/vite [1.0.0-alpha.263](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.262...@lunora/vite@1.0.0-alpha.263) (2026-09-26)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.265
* **@lunora/studio:** upgraded to 1.0.0-alpha.223

## @lunora/vite [1.0.0-alpha.262](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.261...@lunora/vite@1.0.0-alpha.262) (2026-09-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.227
* **@lunora/config:** upgraded to 1.0.0-alpha.264
* **@lunora/studio:** upgraded to 1.0.0-alpha.222

## @lunora/vite [1.0.0-alpha.261](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.260...@lunora/vite@1.0.0-alpha.261) (2026-09-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.226
* **@lunora/config:** upgraded to 1.0.0-alpha.263
* **@lunora/studio:** upgraded to 1.0.0-alpha.221

## @lunora/vite [1.0.0-alpha.260](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.259...@lunora/vite@1.0.0-alpha.260) (2026-09-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.225
* **@lunora/config:** upgraded to 1.0.0-alpha.262
* **@lunora/studio:** upgraded to 1.0.0-alpha.220

## @lunora/vite [1.0.0-alpha.259](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.258...@lunora/vite@1.0.0-alpha.259) (2026-09-26)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.261
* **@lunora/studio:** upgraded to 1.0.0-alpha.219

## @lunora/vite [1.0.0-alpha.258](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.257...@lunora/vite@1.0.0-alpha.258) (2026-09-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.224
* **@lunora/config:** upgraded to 1.0.0-alpha.260
* **@lunora/errors:** upgraded to 1.0.0-alpha.44
* **@lunora/studio:** upgraded to 1.0.0-alpha.218

## @lunora/vite [1.0.0-alpha.257](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.256...@lunora/vite@1.0.0-alpha.257) (2026-09-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.222
* **@lunora/config:** upgraded to 1.0.0-alpha.259
* **@lunora/errors:** upgraded to 1.0.0-alpha.43
* **@lunora/studio:** upgraded to 1.0.0-alpha.217

## @lunora/vite [1.0.0-alpha.256](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.255...@lunora/vite@1.0.0-alpha.256) (2026-09-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.221
* **@lunora/config:** upgraded to 1.0.0-alpha.258
* **@lunora/errors:** upgraded to 1.0.0-alpha.42
* **@lunora/studio:** upgraded to 1.0.0-alpha.216

## @lunora/vite [1.0.0-alpha.255](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.254...@lunora/vite@1.0.0-alpha.255) (2026-09-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.220
* **@lunora/config:** upgraded to 1.0.0-alpha.257

## @lunora/vite [1.0.0-alpha.254](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.253...@lunora/vite@1.0.0-alpha.254) (2026-09-26)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.256
* **@lunora/studio:** upgraded to 1.0.0-alpha.215

## @lunora/vite [1.0.0-alpha.253](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.252...@lunora/vite@1.0.0-alpha.253) (2026-09-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.216
* **@lunora/config:** upgraded to 1.0.0-alpha.253

## @lunora/vite [1.0.0-alpha.252](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.251...@lunora/vite@1.0.0-alpha.252) (2026-09-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.215
* **@lunora/config:** upgraded to 1.0.0-alpha.252
* **@lunora/studio:** upgraded to 1.0.0-alpha.212

## @lunora/vite [1.0.0-alpha.251](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.250...@lunora/vite@1.0.0-alpha.251) (2026-09-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.214
* **@lunora/config:** upgraded to 1.0.0-alpha.251
* **@lunora/studio:** upgraded to 1.0.0-alpha.211

## @lunora/vite [1.0.0-alpha.250](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.249...@lunora/vite@1.0.0-alpha.250) (2026-09-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.213
* **@lunora/config:** upgraded to 1.0.0-alpha.250
* **@lunora/studio:** upgraded to 1.0.0-alpha.210

## @lunora/vite [1.0.0-alpha.249](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.248...@lunora/vite@1.0.0-alpha.249) (2026-09-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.212
* **@lunora/config:** upgraded to 1.0.0-alpha.249

## @lunora/vite [1.0.0-alpha.248](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.247...@lunora/vite@1.0.0-alpha.248) (2026-09-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.211
* **@lunora/config:** upgraded to 1.0.0-alpha.248
* **@lunora/studio:** upgraded to 1.0.0-alpha.209

## @lunora/vite [1.0.0-alpha.247](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.246...@lunora/vite@1.0.0-alpha.247) (2026-09-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.210
* **@lunora/config:** upgraded to 1.0.0-alpha.247
* **@lunora/studio:** upgraded to 1.0.0-alpha.208

## @lunora/vite [1.0.0-alpha.246](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.245...@lunora/vite@1.0.0-alpha.246) (2026-09-25)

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
* **@lunora/config:** upgraded to 1.0.0-alpha.246
* **@lunora/studio:** upgraded to 1.0.0-alpha.207

## @lunora/vite [1.0.0-alpha.245](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.244...@lunora/vite@1.0.0-alpha.245) (2026-09-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.208
* **@lunora/config:** upgraded to 1.0.0-alpha.245
* **@lunora/studio:** upgraded to 1.0.0-alpha.206

## @lunora/vite [1.0.0-alpha.244](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.243...@lunora/vite@1.0.0-alpha.244) (2026-09-24)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.207
* **@lunora/config:** upgraded to 1.0.0-alpha.244

## @lunora/vite [1.0.0-alpha.243](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.242...@lunora/vite@1.0.0-alpha.243) (2026-09-24)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.206
* **@lunora/config:** upgraded to 1.0.0-alpha.243
* **@lunora/errors:** upgraded to 1.0.0-alpha.41
* **@lunora/studio:** upgraded to 1.0.0-alpha.205

## @lunora/vite [1.0.0-alpha.242](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.241...@lunora/vite@1.0.0-alpha.242) (2026-09-24)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.205
* **@lunora/config:** upgraded to 1.0.0-alpha.242
* **@lunora/studio:** upgraded to 1.0.0-alpha.204

## @lunora/vite [1.0.0-alpha.241](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.240...@lunora/vite@1.0.0-alpha.241) (2026-09-24)

### ⚠ BREAKING CHANGES

* **codegen:** a schema with a table named after a `ctx.db` writer method (`aggregate`,
`count`, `findMany`, `rank`, `restore`, …) is now rejected at discovery. Such a schema was
already broken at runtime; rename the table.

### Bug Fixes

* **codegen:** reserve every ctx.db writer method as a table name ([#807](https://github.com/anolilab/lunora/issues/807)) ([e344e62](https://github.com/anolilab/lunora/commit/e344e62f7a64252e8103d336d063c08a16de982b)), closes [#805](https://github.com/anolilab/lunora/issues/805)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.204
* **@lunora/config:** upgraded to 1.0.0-alpha.241
* **@lunora/errors:** upgraded to 1.0.0-alpha.40
* **@lunora/studio:** upgraded to 1.0.0-alpha.203

## @lunora/vite [1.0.0-alpha.240](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.239...@lunora/vite@1.0.0-alpha.240) (2026-09-23)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.240
* **@lunora/studio:** upgraded to 1.0.0-alpha.202

## @lunora/vite [1.0.0-alpha.239](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.238...@lunora/vite@1.0.0-alpha.239) (2026-09-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.203
* **@lunora/config:** upgraded to 1.0.0-alpha.239
* **@lunora/studio:** upgraded to 1.0.0-alpha.201

## @lunora/vite [1.0.0-alpha.238](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.237...@lunora/vite@1.0.0-alpha.238) (2026-09-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.202
* **@lunora/config:** upgraded to 1.0.0-alpha.238

## @lunora/vite [1.0.0-alpha.237](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.236...@lunora/vite@1.0.0-alpha.237) (2026-09-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.201
* **@lunora/config:** upgraded to 1.0.0-alpha.237
* **@lunora/studio:** upgraded to 1.0.0-alpha.200

## @lunora/vite [1.0.0-alpha.236](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.235...@lunora/vite@1.0.0-alpha.236) (2026-09-23)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.236
* **@lunora/studio:** upgraded to 1.0.0-alpha.199

## @lunora/vite [1.0.0-alpha.235](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.234...@lunora/vite@1.0.0-alpha.235) (2026-09-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.200
* **@lunora/config:** upgraded to 1.0.0-alpha.235
* **@lunora/studio:** upgraded to 1.0.0-alpha.198

## @lunora/vite [1.0.0-alpha.234](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.233...@lunora/vite@1.0.0-alpha.234) (2026-09-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.199
* **@lunora/config:** upgraded to 1.0.0-alpha.234
* **@lunora/studio:** upgraded to 1.0.0-alpha.197

## @lunora/vite [1.0.0-alpha.233](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.232...@lunora/vite@1.0.0-alpha.233) (2026-09-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.198
* **@lunora/config:** upgraded to 1.0.0-alpha.233
* **@lunora/studio:** upgraded to 1.0.0-alpha.196

## @lunora/vite [1.0.0-alpha.232](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.231...@lunora/vite@1.0.0-alpha.232) (2026-09-22)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.197
* **@lunora/config:** upgraded to 1.0.0-alpha.232
* **@lunora/studio:** upgraded to 1.0.0-alpha.195

## @lunora/vite [1.0.0-alpha.231](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.230...@lunora/vite@1.0.0-alpha.231) (2026-09-22)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.196
* **@lunora/config:** upgraded to 1.0.0-alpha.231
* **@lunora/studio:** upgraded to 1.0.0-alpha.194

## @lunora/vite [1.0.0-alpha.230](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.229...@lunora/vite@1.0.0-alpha.230) (2026-09-22)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.194
* **@lunora/config:** upgraded to 1.0.0-alpha.230
* **@lunora/studio:** upgraded to 1.0.0-alpha.193

## @lunora/vite [1.0.0-alpha.229](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.228...@lunora/vite@1.0.0-alpha.229) (2026-09-22)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.229
* **@lunora/studio:** upgraded to 1.0.0-alpha.192

## @lunora/vite [1.0.0-alpha.228](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.227...@lunora/vite@1.0.0-alpha.228) (2026-09-21)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.193
* **@lunora/config:** upgraded to 1.0.0-alpha.228
* **@lunora/studio:** upgraded to 1.0.0-alpha.191

## @lunora/vite [1.0.0-alpha.227](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.226...@lunora/vite@1.0.0-alpha.227) (2026-09-21)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.192
* **@lunora/config:** upgraded to 1.0.0-alpha.227
* **@lunora/studio:** upgraded to 1.0.0-alpha.190

## @lunora/vite [1.0.0-alpha.226](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.225...@lunora/vite@1.0.0-alpha.226) (2026-09-19)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.191
* **@lunora/config:** upgraded to 1.0.0-alpha.226
* **@lunora/studio:** upgraded to 1.0.0-alpha.189

## @lunora/vite [1.0.0-alpha.225](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.224...@lunora/vite@1.0.0-alpha.225) (2026-09-19)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.190
* **@lunora/config:** upgraded to 1.0.0-alpha.225
* **@lunora/studio:** upgraded to 1.0.0-alpha.188

## @lunora/vite [1.0.0-alpha.224](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.223...@lunora/vite@1.0.0-alpha.224) (2026-09-13)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.189
* **@lunora/config:** upgraded to 1.0.0-alpha.224
* **@lunora/studio:** upgraded to 1.0.0-alpha.187

## @lunora/vite [1.0.0-alpha.223](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.222...@lunora/vite@1.0.0-alpha.223) (2026-09-13)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.188
* **@lunora/config:** upgraded to 1.0.0-alpha.223
* **@lunora/errors:** upgraded to 1.0.0-alpha.39
* **@lunora/studio:** upgraded to 1.0.0-alpha.186

## @lunora/vite [1.0.0-alpha.222](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.221...@lunora/vite@1.0.0-alpha.222) (2026-09-13)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.187
* **@lunora/config:** upgraded to 1.0.0-alpha.222
* **@lunora/errors:** upgraded to 1.0.0-alpha.38
* **@lunora/studio:** upgraded to 1.0.0-alpha.185

## @lunora/vite [1.0.0-alpha.221](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.220...@lunora/vite@1.0.0-alpha.221) (2026-09-13)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.186
* **@lunora/config:** upgraded to 1.0.0-alpha.221
* **@lunora/errors:** upgraded to 1.0.0-alpha.37
* **@lunora/studio:** upgraded to 1.0.0-alpha.184

## @lunora/vite [1.0.0-alpha.220](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.219...@lunora/vite@1.0.0-alpha.220) (2026-09-12)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.184
* **@lunora/config:** upgraded to 1.0.0-alpha.220
* **@lunora/studio:** upgraded to 1.0.0-alpha.182

## @lunora/vite [1.0.0-alpha.219](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.218...@lunora/vite@1.0.0-alpha.219) (2026-09-12)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.183
* **@lunora/config:** upgraded to 1.0.0-alpha.219
* **@lunora/studio:** upgraded to 1.0.0-alpha.181

## @lunora/vite [1.0.0-alpha.218](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.217...@lunora/vite@1.0.0-alpha.218) (2026-09-12)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.182
* **@lunora/config:** upgraded to 1.0.0-alpha.218
* **@lunora/studio:** upgraded to 1.0.0-alpha.180

## @lunora/vite [1.0.0-alpha.217](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.216...@lunora/vite@1.0.0-alpha.217) (2026-09-12)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.180
* **@lunora/config:** upgraded to 1.0.0-alpha.217
* **@lunora/studio:** upgraded to 1.0.0-alpha.178

## @lunora/vite [1.0.0-alpha.216](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.215...@lunora/vite@1.0.0-alpha.216) (2026-09-12)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.179
* **@lunora/config:** upgraded to 1.0.0-alpha.216
* **@lunora/errors:** upgraded to 1.0.0-alpha.36
* **@lunora/studio:** upgraded to 1.0.0-alpha.177

## @lunora/vite [1.0.0-alpha.215](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.214...@lunora/vite@1.0.0-alpha.215) (2026-09-12)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.178
* **@lunora/config:** upgraded to 1.0.0-alpha.215
* **@lunora/studio:** upgraded to 1.0.0-alpha.176

## @lunora/vite [1.0.0-alpha.214](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.213...@lunora/vite@1.0.0-alpha.214) (2026-09-11)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.177
* **@lunora/config:** upgraded to 1.0.0-alpha.214
* **@lunora/studio:** upgraded to 1.0.0-alpha.175

## @lunora/vite [1.0.0-alpha.213](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.212...@lunora/vite@1.0.0-alpha.213) (2026-09-11)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.176
* **@lunora/config:** upgraded to 1.0.0-alpha.213
* **@lunora/studio:** upgraded to 1.0.0-alpha.174

## @lunora/vite [1.0.0-alpha.212](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.211...@lunora/vite@1.0.0-alpha.212) (2026-09-10)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.175
* **@lunora/config:** upgraded to 1.0.0-alpha.212
* **@lunora/studio:** upgraded to 1.0.0-alpha.173

## @lunora/vite [1.0.0-alpha.211](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.210...@lunora/vite@1.0.0-alpha.211) (2026-09-10)

### Bug Fixes

* **config,cli,vite:** close the fail-open holes in the entry export check ([#677](https://github.com/anolilab/lunora/issues/677)) ([ccec4b7](https://github.com/anolilab/lunora/commit/ccec4b732fed0c208be896c12ce5fede0203320c)), closes [#653](https://github.com/anolilab/lunora/issues/653) [#652](https://github.com/anolilab/lunora/issues/652) [#678](https://github.com/anolilab/lunora/issues/678)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.174
* **@lunora/config:** upgraded to 1.0.0-alpha.211
* **@lunora/studio:** upgraded to 1.0.0-alpha.172

## @lunora/vite [1.0.0-alpha.210](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.209...@lunora/vite@1.0.0-alpha.210) (2026-09-08)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.173
* **@lunora/config:** upgraded to 1.0.0-alpha.210
* **@lunora/studio:** upgraded to 1.0.0-alpha.171

## @lunora/vite [1.0.0-alpha.209](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.208...@lunora/vite@1.0.0-alpha.209) (2026-09-08)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.172
* **@lunora/config:** upgraded to 1.0.0-alpha.209
* **@lunora/studio:** upgraded to 1.0.0-alpha.170

## @lunora/vite [1.0.0-alpha.208](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.207...@lunora/vite@1.0.0-alpha.208) (2026-09-08)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.171
* **@lunora/config:** upgraded to 1.0.0-alpha.208
* **@lunora/studio:** upgraded to 1.0.0-alpha.169

## @lunora/vite [1.0.0-alpha.207](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.206...@lunora/vite@1.0.0-alpha.207) (2026-09-08)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.170
* **@lunora/config:** upgraded to 1.0.0-alpha.207
* **@lunora/studio:** upgraded to 1.0.0-alpha.168

## @lunora/vite [1.0.0-alpha.206](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.205...@lunora/vite@1.0.0-alpha.206) (2026-09-08)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.169
* **@lunora/config:** upgraded to 1.0.0-alpha.206
* **@lunora/studio:** upgraded to 1.0.0-alpha.167

## @lunora/vite [1.0.0-alpha.205](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.204...@lunora/vite@1.0.0-alpha.205) (2026-09-08)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.168
* **@lunora/config:** upgraded to 1.0.0-alpha.205
* **@lunora/studio:** upgraded to 1.0.0-alpha.166

## @lunora/vite [1.0.0-alpha.204](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.203...@lunora/vite@1.0.0-alpha.204) (2026-09-07)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.167
* **@lunora/config:** upgraded to 1.0.0-alpha.204
* **@lunora/studio:** upgraded to 1.0.0-alpha.165

## @lunora/vite [1.0.0-alpha.203](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.202...@lunora/vite@1.0.0-alpha.203) (2026-09-07)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.166
* **@lunora/config:** upgraded to 1.0.0-alpha.203
* **@lunora/studio:** upgraded to 1.0.0-alpha.164

## @lunora/vite [1.0.0-alpha.202](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.201...@lunora/vite@1.0.0-alpha.202) (2026-09-07)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.202

## @lunora/vite [1.0.0-alpha.201](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.200...@lunora/vite@1.0.0-alpha.201) (2026-09-07)

### Bug Fixes

* **do,shard-engine,runtime,client:** repair four core-path defects ([#649](https://github.com/anolilab/lunora/issues/649)) ([6fb9990](https://github.com/anolilab/lunora/commit/6fb99906617ed2811020d5d2ddeda16b312f8e03))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.165
* **@lunora/config:** upgraded to 1.0.0-alpha.201
* **@lunora/errors:** upgraded to 1.0.0-alpha.35
* **@lunora/studio:** upgraded to 1.0.0-alpha.163

## @lunora/vite [1.0.0-alpha.200](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.199...@lunora/vite@1.0.0-alpha.200) (2026-09-07)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.200
* **@lunora/studio:** upgraded to 1.0.0-alpha.162

## @lunora/vite [1.0.0-alpha.199](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.198...@lunora/vite@1.0.0-alpha.199) (2026-09-06)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.164
* **@lunora/config:** upgraded to 1.0.0-alpha.199
* **@lunora/studio:** upgraded to 1.0.0-alpha.161

## @lunora/vite [1.0.0-alpha.198](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.197...@lunora/vite@1.0.0-alpha.198) (2026-09-06)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.162
* **@lunora/config:** upgraded to 1.0.0-alpha.198
* **@lunora/studio:** upgraded to 1.0.0-alpha.160

## @lunora/vite [1.0.0-alpha.197](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.196...@lunora/vite@1.0.0-alpha.197) (2026-09-06)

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


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.161
* **@lunora/config:** upgraded to 1.0.0-alpha.197
* **@lunora/studio:** upgraded to 1.0.0-alpha.159

## @lunora/vite [1.0.0-alpha.196](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.195...@lunora/vite@1.0.0-alpha.196) (2026-09-06)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.160
* **@lunora/config:** upgraded to 1.0.0-alpha.196
* **@lunora/errors:** upgraded to 1.0.0-alpha.33
* **@lunora/studio:** upgraded to 1.0.0-alpha.158

## @lunora/vite [1.0.0-alpha.195](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.194...@lunora/vite@1.0.0-alpha.195) (2026-09-05)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.159
* **@lunora/config:** upgraded to 1.0.0-alpha.195
* **@lunora/studio:** upgraded to 1.0.0-alpha.157

## @lunora/vite [1.0.0-alpha.194](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.193...@lunora/vite@1.0.0-alpha.194) (2026-09-05)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.194
* **@lunora/studio:** upgraded to 1.0.0-alpha.156

## @lunora/vite [1.0.0-alpha.193](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.192...@lunora/vite@1.0.0-alpha.193) (2026-09-05)

### ⚠ BREAKING CHANGES

* **codegen:** `@lunora/config` no longer exports `ResourceGraph`,
`NamedResource`, `ShardNamespaceResource`, `ProvisionResult` or `DriverContext`,
and `DeployDriver` is now `{ id, name, toolchain? }` — `infer` and `provision`
are gone. `@lunora/bindings/images` no longer exports `DrawOverlay`, and
`TransformOptions` has no `draw` key.


Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

Co-authored-by: Claude Opus 5 (1M context) <noreply@anthropic.com>

### Bug Fixes

* **codegen:** gate on the context binding, not the identifier text ([#609](https://github.com/anolilab/lunora/issues/609)) ([c0bc210](https://github.com/anolilab/lunora/commit/c0bc2105833a32d44b71fec7e05ff503ac94d86d))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.158
* **@lunora/config:** upgraded to 1.0.0-alpha.193
* **@lunora/errors:** upgraded to 1.0.0-alpha.32
* **@lunora/studio:** upgraded to 1.0.0-alpha.155

## @lunora/vite [1.0.0-alpha.192](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.191...@lunora/vite@1.0.0-alpha.192) (2026-09-05)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.192
* **@lunora/studio:** upgraded to 1.0.0-alpha.154

## @lunora/vite [1.0.0-alpha.191](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.190...@lunora/vite@1.0.0-alpha.191) (2026-09-04)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.191

## @lunora/vite [1.0.0-alpha.190](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.189...@lunora/vite@1.0.0-alpha.190) (2026-09-04)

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
* **@lunora/config:** upgraded to 1.0.0-alpha.190
* **@lunora/studio:** upgraded to 1.0.0-alpha.153

## @lunora/vite [1.0.0-alpha.189](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.188...@lunora/vite@1.0.0-alpha.189) (2026-09-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.156
* **@lunora/config:** upgraded to 1.0.0-alpha.189
* **@lunora/studio:** upgraded to 1.0.0-alpha.152

## @lunora/vite [1.0.0-alpha.188](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.187...@lunora/vite@1.0.0-alpha.188) (2026-09-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.154
* **@lunora/config:** upgraded to 1.0.0-alpha.188
* **@lunora/studio:** upgraded to 1.0.0-alpha.150

## @lunora/vite [1.0.0-alpha.187](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.186...@lunora/vite@1.0.0-alpha.187) (2026-09-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.153
* **@lunora/config:** upgraded to 1.0.0-alpha.187
* **@lunora/studio:** upgraded to 1.0.0-alpha.149

## @lunora/vite [1.0.0-alpha.186](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.185...@lunora/vite@1.0.0-alpha.186) (2026-09-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.152
* **@lunora/config:** upgraded to 1.0.0-alpha.186
* **@lunora/studio:** upgraded to 1.0.0-alpha.148

## @lunora/vite [1.0.0-alpha.185](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.184...@lunora/vite@1.0.0-alpha.185) (2026-09-03)

### ⚠ BREAKING CHANGES

* 34 public API changes across mail, storage, payment, replica,
studio, workflow, agent, codegen, cli and the shard runtime. The full list is in

### Bug Fixes

* audit rounds 7-11 ([#579](https://github.com/anolilab/lunora/issues/579)) ([224a42a](https://github.com/anolilab/lunora/commit/224a42a741f524e0110da55917c79fd08c90a885))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.151
* **@lunora/config:** upgraded to 1.0.0-alpha.185
* **@lunora/errors:** upgraded to 1.0.0-alpha.30
* **@lunora/studio:** upgraded to 1.0.0-alpha.147

## @lunora/vite [1.0.0-alpha.184](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.183...@lunora/vite@1.0.0-alpha.184) (2026-09-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.150
* **@lunora/config:** upgraded to 1.0.0-alpha.184
* **@lunora/studio:** upgraded to 1.0.0-alpha.146

## @lunora/vite [1.0.0-alpha.183](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.182...@lunora/vite@1.0.0-alpha.183) (2026-09-02)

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

* **@lunora/codegen:** upgraded to 1.0.0-alpha.149
* **@lunora/config:** upgraded to 1.0.0-alpha.183
* **@lunora/errors:** upgraded to 1.0.0-alpha.29
* **@lunora/studio:** upgraded to 1.0.0-alpha.145

## @lunora/vite [1.0.0-alpha.182](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.181...@lunora/vite@1.0.0-alpha.182) (2026-09-01)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.148
* **@lunora/config:** upgraded to 1.0.0-alpha.182
* **@lunora/errors:** upgraded to 1.0.0-alpha.28
* **@lunora/studio:** upgraded to 1.0.0-alpha.144

## @lunora/vite [1.0.0-alpha.181](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.180...@lunora/vite@1.0.0-alpha.181) (2026-09-01)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.147
* **@lunora/config:** upgraded to 1.0.0-alpha.181
* **@lunora/studio:** upgraded to 1.0.0-alpha.143

## @lunora/vite [1.0.0-alpha.180](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.179...@lunora/vite@1.0.0-alpha.180) (2026-09-01)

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
* **@lunora/config:** upgraded to 1.0.0-alpha.180
* **@lunora/errors:** upgraded to 1.0.0-alpha.27
* **@lunora/studio:** upgraded to 1.0.0-alpha.142

## @lunora/vite [1.0.0-alpha.179](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.178...@lunora/vite@1.0.0-alpha.179) (2026-08-31)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.145
* **@lunora/config:** upgraded to 1.0.0-alpha.179

## @lunora/vite [1.0.0-alpha.178](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.177...@lunora/vite@1.0.0-alpha.178) (2026-08-31)

### Bug Fixes

* close the silent-success class across all 55 packages ([#536](https://github.com/anolilab/lunora/issues/536)) ([dad6b74](https://github.com/anolilab/lunora/commit/dad6b74b79dd336b13f0b922a6ab32d3345c9657))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.144
* **@lunora/config:** upgraded to 1.0.0-alpha.178
* **@lunora/studio:** upgraded to 1.0.0-alpha.141

## @lunora/vite [1.0.0-alpha.177](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.176...@lunora/vite@1.0.0-alpha.177) (2026-08-30)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.177
* **@lunora/studio:** upgraded to 1.0.0-alpha.140

## @lunora/vite [1.0.0-alpha.176](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.175...@lunora/vite@1.0.0-alpha.176) (2026-08-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.143
* **@lunora/config:** upgraded to 1.0.0-alpha.176
* **@lunora/studio:** upgraded to 1.0.0-alpha.139

## @lunora/vite [1.0.0-alpha.175](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.174...@lunora/vite@1.0.0-alpha.175) (2026-08-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.142
* **@lunora/config:** upgraded to 1.0.0-alpha.175

## @lunora/vite [1.0.0-alpha.174](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.173...@lunora/vite@1.0.0-alpha.174) (2026-08-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.141
* **@lunora/config:** upgraded to 1.0.0-alpha.174
* **@lunora/studio:** upgraded to 1.0.0-alpha.138

## @lunora/vite [1.0.0-alpha.173](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.172...@lunora/vite@1.0.0-alpha.173) (2026-08-29)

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
* **@lunora/config:** upgraded to 1.0.0-alpha.173
* **@lunora/errors:** upgraded to 1.0.0-alpha.26
* **@lunora/studio:** upgraded to 1.0.0-alpha.137

## @lunora/vite [1.0.0-alpha.172](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.171...@lunora/vite@1.0.0-alpha.172) (2026-08-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.139
* **@lunora/config:** upgraded to 1.0.0-alpha.172
* **@lunora/studio:** upgraded to 1.0.0-alpha.136

## @lunora/vite [1.0.0-alpha.171](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.170...@lunora/vite@1.0.0-alpha.171) (2026-08-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.138
* **@lunora/config:** upgraded to 1.0.0-alpha.171
* **@lunora/errors:** upgraded to 1.0.0-alpha.25
* **@lunora/studio:** upgraded to 1.0.0-alpha.135

## @lunora/vite [1.0.0-alpha.170](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.169...@lunora/vite@1.0.0-alpha.170) (2026-08-28)

### Bug Fixes

* **cli,docs:** close three gaps in codegen's contract with the build ([#521](https://github.com/anolilab/lunora/issues/521)) ([b38067a](https://github.com/anolilab/lunora/commit/b38067a82f1931a2e1d9fecd399ad091d25a161c))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.170

## @lunora/vite [1.0.0-alpha.169](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.168...@lunora/vite@1.0.0-alpha.169) (2026-08-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.137
* **@lunora/config:** upgraded to 1.0.0-alpha.169
* **@lunora/studio:** upgraded to 1.0.0-alpha.134

## @lunora/vite [1.0.0-alpha.168](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.167...@lunora/vite@1.0.0-alpha.168) (2026-08-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.136
* **@lunora/config:** upgraded to 1.0.0-alpha.168

## @lunora/vite [1.0.0-alpha.167](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.166...@lunora/vite@1.0.0-alpha.167) (2026-08-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.135
* **@lunora/config:** upgraded to 1.0.0-alpha.167

## @lunora/vite [1.0.0-alpha.166](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.165...@lunora/vite@1.0.0-alpha.166) (2026-08-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.134
* **@lunora/config:** upgraded to 1.0.0-alpha.166
* **@lunora/studio:** upgraded to 1.0.0-alpha.133

## @lunora/vite [1.0.0-alpha.165](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.164...@lunora/vite@1.0.0-alpha.165) (2026-08-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.133
* **@lunora/config:** upgraded to 1.0.0-alpha.165
* **@lunora/studio:** upgraded to 1.0.0-alpha.132

## @lunora/vite [1.0.0-alpha.164](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.163...@lunora/vite@1.0.0-alpha.164) (2026-08-27)

### Bug Fixes

* **codegen,cli:** generated output that compiles, refinements that don't abort the run, and a --no-codegen that takes effect ([#500](https://github.com/anolilab/lunora/issues/500)) ([8500289](https://github.com/anolilab/lunora/commit/85002899c3de93d87e0741869115d89199dfca97))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.132
* **@lunora/config:** upgraded to 1.0.0-alpha.164

## @lunora/vite [1.0.0-alpha.163](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.162...@lunora/vite@1.0.0-alpha.163) (2026-08-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.131
* **@lunora/config:** upgraded to 1.0.0-alpha.163
* **@lunora/studio:** upgraded to 1.0.0-alpha.131

## @lunora/vite [1.0.0-alpha.162](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.161...@lunora/vite@1.0.0-alpha.162) (2026-08-26)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.162
* **@lunora/studio:** upgraded to 1.0.0-alpha.130

## @lunora/vite [1.0.0-alpha.161](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.160...@lunora/vite@1.0.0-alpha.161) (2026-08-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.130
* **@lunora/config:** upgraded to 1.0.0-alpha.161
* **@lunora/studio:** upgraded to 1.0.0-alpha.129

## @lunora/vite [1.0.0-alpha.160](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.159...@lunora/vite@1.0.0-alpha.160) (2026-08-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.129
* **@lunora/config:** upgraded to 1.0.0-alpha.160
* **@lunora/studio:** upgraded to 1.0.0-alpha.128

## @lunora/vite [1.0.0-alpha.159](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.158...@lunora/vite@1.0.0-alpha.159) (2026-08-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.128
* **@lunora/config:** upgraded to 1.0.0-alpha.159
* **@lunora/studio:** upgraded to 1.0.0-alpha.127

## @lunora/vite [1.0.0-alpha.158](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.157...@lunora/vite@1.0.0-alpha.158) (2026-08-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.127
* **@lunora/config:** upgraded to 1.0.0-alpha.158
* **@lunora/studio:** upgraded to 1.0.0-alpha.126

## @lunora/vite [1.0.0-alpha.157](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.156...@lunora/vite@1.0.0-alpha.157) (2026-08-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.126
* **@lunora/config:** upgraded to 1.0.0-alpha.157
* **@lunora/errors:** upgraded to 1.0.0-alpha.24
* **@lunora/studio:** upgraded to 1.0.0-alpha.125

## @lunora/vite [1.0.0-alpha.156](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.155...@lunora/vite@1.0.0-alpha.156) (2026-08-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.125
* **@lunora/config:** upgraded to 1.0.0-alpha.156
* **@lunora/errors:** upgraded to 1.0.0-alpha.23
* **@lunora/studio:** upgraded to 1.0.0-alpha.124

## @lunora/vite [1.0.0-alpha.155](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.154...@lunora/vite@1.0.0-alpha.155) (2026-08-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.124
* **@lunora/config:** upgraded to 1.0.0-alpha.155
* **@lunora/studio:** upgraded to 1.0.0-alpha.123

## @lunora/vite [1.0.0-alpha.154](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.153...@lunora/vite@1.0.0-alpha.154) (2026-08-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.123
* **@lunora/config:** upgraded to 1.0.0-alpha.154

## @lunora/vite [1.0.0-alpha.153](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.152...@lunora/vite@1.0.0-alpha.153) (2026-08-25)

### Bug Fixes

* **config:** parse .dev.vars like wrangler ([#461](https://github.com/anolilab/lunora/issues/461)) ([258fbb7](https://github.com/anolilab/lunora/commit/258fbb70b3c39aec9d33a5254ef384258acc0cfa))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.122
* **@lunora/config:** upgraded to 1.0.0-alpha.153
* **@lunora/studio:** upgraded to 1.0.0-alpha.122

## @lunora/vite [1.0.0-alpha.152](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.151...@lunora/vite@1.0.0-alpha.152) (2026-08-24)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.121
* **@lunora/config:** upgraded to 1.0.0-alpha.152
* **@lunora/studio:** upgraded to 1.0.0-alpha.120

## @lunora/vite [1.0.0-alpha.151](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.150...@lunora/vite@1.0.0-alpha.151) (2026-08-24)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.120
* **@lunora/config:** upgraded to 1.0.0-alpha.151

## @lunora/vite [1.0.0-alpha.150](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.149...@lunora/vite@1.0.0-alpha.150) (2026-08-23)

### Bug Fixes

* **cli:** guard sdk vendoring and imports ([#443](https://github.com/anolilab/lunora/issues/443)) ([981a0fa](https://github.com/anolilab/lunora/commit/981a0fabfd9ffd2d6c1d14604694ea8881f15e78))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.119
* **@lunora/config:** upgraded to 1.0.0-alpha.150
* **@lunora/studio:** upgraded to 1.0.0-alpha.119

## @lunora/vite [1.0.0-alpha.149](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.148...@lunora/vite@1.0.0-alpha.149) (2026-08-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.118
* **@lunora/config:** upgraded to 1.0.0-alpha.149
* **@lunora/studio:** upgraded to 1.0.0-alpha.118

## @lunora/vite [1.0.0-alpha.148](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.147...@lunora/vite@1.0.0-alpha.148) (2026-08-22)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.148
* **@lunora/studio:** upgraded to 1.0.0-alpha.117

## @lunora/vite [1.0.0-alpha.147](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.146...%40lunora%2Fvite%401.0.0-alpha.147) (2026-08-19)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.117
* **@lunora/config:** upgraded to 1.0.0-alpha.147
* **@lunora/studio:** upgraded to 1.0.0-alpha.116

## @lunora/vite [1.0.0-alpha.146](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.145...%40lunora%2Fvite%401.0.0-alpha.146) (2026-08-18)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.116
* **@lunora/config:** upgraded to 1.0.0-alpha.146
* **@lunora/studio:** upgraded to 1.0.0-alpha.115

## @lunora/vite [1.0.0-alpha.145](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.144...%40lunora%2Fvite%401.0.0-alpha.145) (2026-08-18)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.115
* **@lunora/config:** upgraded to 1.0.0-alpha.145
* **@lunora/studio:** upgraded to 1.0.0-alpha.114

## @lunora/vite [1.0.0-alpha.144](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.143...%40lunora%2Fvite%401.0.0-alpha.144) (2026-08-18)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.114
* **@lunora/config:** upgraded to 1.0.0-alpha.144
* **@lunora/studio:** upgraded to 1.0.0-alpha.113

## @lunora/vite [1.0.0-alpha.143](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.142...%40lunora%2Fvite%401.0.0-alpha.143) (2026-08-18)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.113
* **@lunora/config:** upgraded to 1.0.0-alpha.143
* **@lunora/studio:** upgraded to 1.0.0-alpha.112

## @lunora/vite [1.0.0-alpha.142](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.141...%40lunora%2Fvite%401.0.0-alpha.142) (2026-08-18)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.142
* **@lunora/studio:** upgraded to 1.0.0-alpha.111

## @lunora/vite [1.0.0-alpha.141](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.140...%40lunora%2Fvite%401.0.0-alpha.141) (2026-08-15)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.112
* **@lunora/config:** upgraded to 1.0.0-alpha.141
* **@lunora/studio:** upgraded to 1.0.0-alpha.110

## @lunora/vite [1.0.0-alpha.140](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.139...%40lunora%2Fvite%401.0.0-alpha.140) (2026-08-14)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.111
* **@lunora/config:** upgraded to 1.0.0-alpha.140

## @lunora/vite [1.0.0-alpha.139](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.138...%40lunora%2Fvite%401.0.0-alpha.139) (2026-08-14)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.110
* **@lunora/config:** upgraded to 1.0.0-alpha.139
* **@lunora/errors:** upgraded to 1.0.0-alpha.22
* **@lunora/studio:** upgraded to 1.0.0-alpha.109

## @lunora/vite [1.0.0-alpha.138](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.137...%40lunora%2Fvite%401.0.0-alpha.138) (2026-08-12)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.109
* **@lunora/config:** upgraded to 1.0.0-alpha.138
* **@lunora/studio:** upgraded to 1.0.0-alpha.108

## @lunora/vite [1.0.0-alpha.137](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.136...%40lunora%2Fvite%401.0.0-alpha.137) (2026-08-11)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.108
* **@lunora/config:** upgraded to 1.0.0-alpha.137
* **@lunora/studio:** upgraded to 1.0.0-alpha.107

## @lunora/vite [1.0.0-alpha.136](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.135...%40lunora%2Fvite%401.0.0-alpha.136) (2026-08-11)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.107
* **@lunora/config:** upgraded to 1.0.0-alpha.136
* **@lunora/studio:** upgraded to 1.0.0-alpha.106

## @lunora/vite [1.0.0-alpha.135](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.134...%40lunora%2Fvite%401.0.0-alpha.135) (2026-08-11)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.106
* **@lunora/config:** upgraded to 1.0.0-alpha.135
* **@lunora/errors:** upgraded to 1.0.0-alpha.21
* **@lunora/studio:** upgraded to 1.0.0-alpha.105

## @lunora/vite [1.0.0-alpha.134](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.133...%40lunora%2Fvite%401.0.0-alpha.134) (2026-08-11)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.105
* **@lunora/config:** upgraded to 1.0.0-alpha.134

## @lunora/vite [1.0.0-alpha.133](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.132...%40lunora%2Fvite%401.0.0-alpha.133) (2026-08-11)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.104
* **@lunora/config:** upgraded to 1.0.0-alpha.133

## @lunora/vite [1.0.0-alpha.132](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.131...%40lunora%2Fvite%401.0.0-alpha.132) (2026-08-10)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.103
* **@lunora/config:** upgraded to 1.0.0-alpha.132
* **@lunora/studio:** upgraded to 1.0.0-alpha.104

## @lunora/vite [1.0.0-alpha.131](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.130...%40lunora%2Fvite%401.0.0-alpha.131) (2026-08-10)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.102
* **@lunora/config:** upgraded to 1.0.0-alpha.131
* **@lunora/studio:** upgraded to 1.0.0-alpha.103

## @lunora/vite [1.0.0-alpha.130](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.129...%40lunora%2Fvite%401.0.0-alpha.130) (2026-08-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.101
* **@lunora/config:** upgraded to 1.0.0-alpha.130
* **@lunora/errors:** upgraded to 1.0.0-alpha.18
* **@lunora/studio:** upgraded to 1.0.0-alpha.102

## @lunora/vite [1.0.0-alpha.129](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.128...%40lunora%2Fvite%401.0.0-alpha.129) (2026-08-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.100
* **@lunora/config:** upgraded to 1.0.0-alpha.129
* **@lunora/studio:** upgraded to 1.0.0-alpha.101

## @lunora/vite [1.0.0-alpha.128](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.127...%40lunora%2Fvite%401.0.0-alpha.128) (2026-08-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.99
* **@lunora/config:** upgraded to 1.0.0-alpha.128
* **@lunora/errors:** upgraded to 1.0.0-alpha.17
* **@lunora/studio:** upgraded to 1.0.0-alpha.100

## @lunora/vite [1.0.0-alpha.127](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.126...%40lunora%2Fvite%401.0.0-alpha.127) (2026-08-08)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.98
* **@lunora/config:** upgraded to 1.0.0-alpha.127

## @lunora/vite [1.0.0-alpha.126](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.125...%40lunora%2Fvite%401.0.0-alpha.126) (2026-08-08)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.97
* **@lunora/config:** upgraded to 1.0.0-alpha.126

## @lunora/vite [1.0.0-alpha.125](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.124...%40lunora%2Fvite%401.0.0-alpha.125) (2026-08-07)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.96
* **@lunora/config:** upgraded to 1.0.0-alpha.125
* **@lunora/studio:** upgraded to 1.0.0-alpha.99

## @lunora/vite [1.0.0-alpha.124](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.123...%40lunora%2Fvite%401.0.0-alpha.124) (2026-08-07)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.95
* **@lunora/config:** upgraded to 1.0.0-alpha.124
* **@lunora/studio:** upgraded to 1.0.0-alpha.98

## @lunora/vite [1.0.0-alpha.123](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.122...%40lunora%2Fvite%401.0.0-alpha.123) (2026-08-07)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.94
* **@lunora/config:** upgraded to 1.0.0-alpha.123
* **@lunora/errors:** upgraded to 1.0.0-alpha.16
* **@lunora/studio:** upgraded to 1.0.0-alpha.97

## @lunora/vite [1.0.0-alpha.122](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.121...%40lunora%2Fvite%401.0.0-alpha.122) (2026-08-07)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.93
* **@lunora/config:** upgraded to 1.0.0-alpha.122
* **@lunora/errors:** upgraded to 1.0.0-alpha.15
* **@lunora/studio:** upgraded to 1.0.0-alpha.96

## @lunora/vite [1.0.0-alpha.121](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.120...%40lunora%2Fvite%401.0.0-alpha.121) (2026-08-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.92
* **@lunora/config:** upgraded to 1.0.0-alpha.121

## @lunora/vite [1.0.0-alpha.120](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.119...%40lunora%2Fvite%401.0.0-alpha.120) (2026-08-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.91
* **@lunora/config:** upgraded to 1.0.0-alpha.120

## @lunora/vite [1.0.0-alpha.119](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.118...%40lunora%2Fvite%401.0.0-alpha.119) (2026-08-04)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.119

## @lunora/vite [1.0.0-alpha.118](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.117...%40lunora%2Fvite%401.0.0-alpha.118) (2026-08-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.90
* **@lunora/config:** upgraded to 1.0.0-alpha.118
* **@lunora/errors:** upgraded to 1.0.0-alpha.14
* **@lunora/studio:** upgraded to 1.0.0-alpha.95

## @lunora/vite [1.0.0-alpha.117](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.116...%40lunora%2Fvite%401.0.0-alpha.117) (2026-08-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.89
* **@lunora/config:** upgraded to 1.0.0-alpha.117
* **@lunora/studio:** upgraded to 1.0.0-alpha.94

## @lunora/vite [1.0.0-alpha.116](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.115...%40lunora%2Fvite%401.0.0-alpha.116) (2026-08-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.88
* **@lunora/config:** upgraded to 1.0.0-alpha.116
* **@lunora/studio:** upgraded to 1.0.0-alpha.93

## @lunora/vite [1.0.0-alpha.115](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.114...%40lunora%2Fvite%401.0.0-alpha.115) (2026-08-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.87
* **@lunora/config:** upgraded to 1.0.0-alpha.115
* **@lunora/errors:** upgraded to 1.0.0-alpha.13
* **@lunora/studio:** upgraded to 1.0.0-alpha.92

## @lunora/vite [1.0.0-alpha.114](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.113...%40lunora%2Fvite%401.0.0-alpha.114) (2026-08-04)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.114
* **@lunora/studio:** upgraded to 1.0.0-alpha.91

## @lunora/vite [1.0.0-alpha.113](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.112...%40lunora%2Fvite%401.0.0-alpha.113) (2026-08-03)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.113
* **@lunora/studio:** upgraded to 1.0.0-alpha.90

## @lunora/vite [1.0.0-alpha.112](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.111...%40lunora%2Fvite%401.0.0-alpha.112) (2026-08-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.86
* **@lunora/config:** upgraded to 1.0.0-alpha.112
* **@lunora/studio:** upgraded to 1.0.0-alpha.89

## @lunora/vite [1.0.0-alpha.111](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.110...%40lunora%2Fvite%401.0.0-alpha.111) (2026-08-03)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.111
* **@lunora/studio:** upgraded to 1.0.0-alpha.88

## @lunora/vite [1.0.0-alpha.110](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.109...%40lunora%2Fvite%401.0.0-alpha.110) (2026-08-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.85
* **@lunora/config:** upgraded to 1.0.0-alpha.110
* **@lunora/studio:** upgraded to 1.0.0-alpha.87

## @lunora/vite [1.0.0-alpha.109](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.108...%40lunora%2Fvite%401.0.0-alpha.109) (2026-08-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.84
* **@lunora/config:** upgraded to 1.0.0-alpha.109

## @lunora/vite [1.0.0-alpha.108](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.107...%40lunora%2Fvite%401.0.0-alpha.108) (2026-08-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.83
* **@lunora/config:** upgraded to 1.0.0-alpha.108
* **@lunora/studio:** upgraded to 1.0.0-alpha.86

## @lunora/vite [1.0.0-alpha.107](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.106...%40lunora%2Fvite%401.0.0-alpha.107) (2026-07-31)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.82
* **@lunora/config:** upgraded to 1.0.0-alpha.107
* **@lunora/studio:** upgraded to 1.0.0-alpha.85

## @lunora/vite [1.0.0-alpha.106](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.105...%40lunora%2Fvite%401.0.0-alpha.106) (2026-07-31)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.81
* **@lunora/config:** upgraded to 1.0.0-alpha.106
* **@lunora/errors:** upgraded to 1.0.0-alpha.10
* **@lunora/studio:** upgraded to 1.0.0-alpha.84

## @lunora/vite [1.0.0-alpha.105](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.104...%40lunora%2Fvite%401.0.0-alpha.105) (2026-07-31)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.80
* **@lunora/config:** upgraded to 1.0.0-alpha.105
* **@lunora/studio:** upgraded to 1.0.0-alpha.83

## @lunora/vite [1.0.0-alpha.104](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.103...%40lunora%2Fvite%401.0.0-alpha.104) (2026-07-30)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.104
* **@lunora/studio:** upgraded to 1.0.0-alpha.82

## @lunora/vite [1.0.0-alpha.103](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.102...%40lunora%2Fvite%401.0.0-alpha.103) (2026-07-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.77
* **@lunora/config:** upgraded to 1.0.0-alpha.103
* **@lunora/studio:** upgraded to 1.0.0-alpha.81

## @lunora/vite [1.0.0-alpha.102](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.101...%40lunora%2Fvite%401.0.0-alpha.102) (2026-07-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.76
* **@lunora/config:** upgraded to 1.0.0-alpha.102
* **@lunora/studio:** upgraded to 1.0.0-alpha.80

## @lunora/vite [1.0.0-alpha.101](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.100...%40lunora%2Fvite%401.0.0-alpha.101) (2026-07-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.75
* **@lunora/config:** upgraded to 1.0.0-alpha.101
* **@lunora/errors:** upgraded to 1.0.0-alpha.9
* **@lunora/studio:** upgraded to 1.0.0-alpha.79

## @lunora/vite [1.0.0-alpha.100](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.99...%40lunora%2Fvite%401.0.0-alpha.100) (2026-07-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.74
* **@lunora/config:** upgraded to 1.0.0-alpha.100
* **@lunora/studio:** upgraded to 1.0.0-alpha.78

## @lunora/vite [1.0.0-alpha.99](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.98...%40lunora%2Fvite%401.0.0-alpha.99) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.73
* **@lunora/config:** upgraded to 1.0.0-alpha.99
* **@lunora/studio:** upgraded to 1.0.0-alpha.77

## @lunora/vite [1.0.0-alpha.98](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.97...%40lunora%2Fvite%401.0.0-alpha.98) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.72
* **@lunora/config:** upgraded to 1.0.0-alpha.98
* **@lunora/studio:** upgraded to 1.0.0-alpha.76

## @lunora/vite [1.0.0-alpha.97](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.96...%40lunora%2Fvite%401.0.0-alpha.97) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.71
* **@lunora/config:** upgraded to 1.0.0-alpha.97
* **@lunora/studio:** upgraded to 1.0.0-alpha.75

## @lunora/vite [1.0.0-alpha.96](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.95...%40lunora%2Fvite%401.0.0-alpha.96) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.70
* **@lunora/config:** upgraded to 1.0.0-alpha.96
* **@lunora/studio:** upgraded to 1.0.0-alpha.74

## @lunora/vite [1.0.0-alpha.95](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.94...%40lunora%2Fvite%401.0.0-alpha.95) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.69
* **@lunora/config:** upgraded to 1.0.0-alpha.95
* **@lunora/studio:** upgraded to 1.0.0-alpha.73

## @lunora/vite [1.0.0-alpha.94](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.93...%40lunora%2Fvite%401.0.0-alpha.94) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.68
* **@lunora/config:** upgraded to 1.0.0-alpha.94
* **@lunora/studio:** upgraded to 1.0.0-alpha.72

## @lunora/vite [1.0.0-alpha.93](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.92...%40lunora%2Fvite%401.0.0-alpha.93) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.67
* **@lunora/config:** upgraded to 1.0.0-alpha.93
* **@lunora/studio:** upgraded to 1.0.0-alpha.71

## @lunora/vite [1.0.0-alpha.92](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.91...%40lunora%2Fvite%401.0.0-alpha.92) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.66
* **@lunora/config:** upgraded to 1.0.0-alpha.92
* **@lunora/studio:** upgraded to 1.0.0-alpha.70

## @lunora/vite [1.0.0-alpha.91](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.90...%40lunora%2Fvite%401.0.0-alpha.91) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.65
* **@lunora/config:** upgraded to 1.0.0-alpha.91
* **@lunora/studio:** upgraded to 1.0.0-alpha.69

## @lunora/vite [1.0.0-alpha.90](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.89...%40lunora%2Fvite%401.0.0-alpha.90) (2026-07-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.64
* **@lunora/config:** upgraded to 1.0.0-alpha.90
* **@lunora/studio:** upgraded to 1.0.0-alpha.68

## @lunora/vite [1.0.0-alpha.89](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.88...%40lunora%2Fvite%401.0.0-alpha.89) (2026-07-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.63
* **@lunora/config:** upgraded to 1.0.0-alpha.89
* **@lunora/studio:** upgraded to 1.0.0-alpha.67

## @lunora/vite [1.0.0-alpha.88](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.87...%40lunora%2Fvite%401.0.0-alpha.88) (2026-07-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.62
* **@lunora/config:** upgraded to 1.0.0-alpha.88
* **@lunora/studio:** upgraded to 1.0.0-alpha.66

## @lunora/vite [1.0.0-alpha.87](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.86...%40lunora%2Fvite%401.0.0-alpha.87) (2026-07-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.61
* **@lunora/config:** upgraded to 1.0.0-alpha.87
* **@lunora/studio:** upgraded to 1.0.0-alpha.65

## @lunora/vite [1.0.0-alpha.86](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.85...%40lunora%2Fvite%401.0.0-alpha.86) (2026-07-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.60
* **@lunora/config:** upgraded to 1.0.0-alpha.86
* **@lunora/studio:** upgraded to 1.0.0-alpha.64

## @lunora/vite [1.0.0-alpha.85](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.84...%40lunora%2Fvite%401.0.0-alpha.85) (2026-07-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.59
* **@lunora/config:** upgraded to 1.0.0-alpha.85
* **@lunora/studio:** upgraded to 1.0.0-alpha.63

## @lunora/vite [1.0.0-alpha.84](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.83...%40lunora%2Fvite%401.0.0-alpha.84) (2026-07-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.58
* **@lunora/config:** upgraded to 1.0.0-alpha.84
* **@lunora/studio:** upgraded to 1.0.0-alpha.62

## @lunora/vite [1.0.0-alpha.83](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.82...%40lunora%2Fvite%401.0.0-alpha.83) (2026-07-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.57
* **@lunora/config:** upgraded to 1.0.0-alpha.83
* **@lunora/studio:** upgraded to 1.0.0-alpha.61

## @lunora/vite [1.0.0-alpha.82](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.81...%40lunora%2Fvite%401.0.0-alpha.82) (2026-07-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.56
* **@lunora/config:** upgraded to 1.0.0-alpha.82
* **@lunora/studio:** upgraded to 1.0.0-alpha.60

## @lunora/vite [1.0.0-alpha.81](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.80...%40lunora%2Fvite%401.0.0-alpha.81) (2026-07-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.55
* **@lunora/config:** upgraded to 1.0.0-alpha.81

## @lunora/vite [1.0.0-alpha.80](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.79...%40lunora%2Fvite%401.0.0-alpha.80) (2026-07-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.54
* **@lunora/config:** upgraded to 1.0.0-alpha.80
* **@lunora/errors:** upgraded to 1.0.0-alpha.8
* **@lunora/studio:** upgraded to 1.0.0-alpha.59

## @lunora/vite [1.0.0-alpha.79](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.78...%40lunora%2Fvite%401.0.0-alpha.79) (2026-07-24)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.53
* **@lunora/config:** upgraded to 1.0.0-alpha.79

## @lunora/vite [1.0.0-alpha.78](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.77...%40lunora%2Fvite%401.0.0-alpha.78) (2026-07-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.52
* **@lunora/config:** upgraded to 1.0.0-alpha.78
* **@lunora/studio:** upgraded to 1.0.0-alpha.58

## @lunora/vite [1.0.0-alpha.77](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.76...%40lunora%2Fvite%401.0.0-alpha.77) (2026-07-22)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.51
* **@lunora/config:** upgraded to 1.0.0-alpha.77

## @lunora/vite [1.0.0-alpha.76](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.75...%40lunora%2Fvite%401.0.0-alpha.76) (2026-07-22)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.50
* **@lunora/config:** upgraded to 1.0.0-alpha.76

## @lunora/vite [1.0.0-alpha.75](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.74...%40lunora%2Fvite%401.0.0-alpha.75) (2026-07-21)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.49
* **@lunora/config:** upgraded to 1.0.0-alpha.75

## @lunora/vite [1.0.0-alpha.74](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.73...%40lunora%2Fvite%401.0.0-alpha.74) (2026-07-21)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.74
* **@lunora/studio:** upgraded to 1.0.0-alpha.57

## @lunora/vite [1.0.0-alpha.73](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.72...%40lunora%2Fvite%401.0.0-alpha.73) (2026-07-21)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.73
* **@lunora/studio:** upgraded to 1.0.0-alpha.56

## @lunora/vite [1.0.0-alpha.72](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.71...%40lunora%2Fvite%401.0.0-alpha.72) (2026-07-21)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.48
* **@lunora/config:** upgraded to 1.0.0-alpha.72
* **@lunora/studio:** upgraded to 1.0.0-alpha.55

## @lunora/vite [1.0.0-alpha.71](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.70...%40lunora%2Fvite%401.0.0-alpha.71) (2026-07-20)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.47
* **@lunora/config:** upgraded to 1.0.0-alpha.71
* **@lunora/errors:** upgraded to 1.0.0-alpha.6
* **@lunora/studio:** upgraded to 1.0.0-alpha.54

## @lunora/vite [1.0.0-alpha.70](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.69...%40lunora%2Fvite%401.0.0-alpha.70) (2026-07-19)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.46
* **@lunora/config:** upgraded to 1.0.0-alpha.70
* **@lunora/studio:** upgraded to 1.0.0-alpha.53

## @lunora/vite [1.0.0-alpha.69](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.68...%40lunora%2Fvite%401.0.0-alpha.69) (2026-07-18)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.45
* **@lunora/config:** upgraded to 1.0.0-alpha.69
* **@lunora/studio:** upgraded to 1.0.0-alpha.52

## @lunora/vite [1.0.0-alpha.68](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.67...%40lunora%2Fvite%401.0.0-alpha.68) (2026-07-17)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.44
* **@lunora/config:** upgraded to 1.0.0-alpha.68
* **@lunora/errors:** upgraded to 1.0.0-alpha.5
* **@lunora/studio:** upgraded to 1.0.0-alpha.51

## @lunora/vite [1.0.0-alpha.67](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.66...%40lunora%2Fvite%401.0.0-alpha.67) (2026-07-13)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.67
* **@lunora/studio:** upgraded to 1.0.0-alpha.50

## @lunora/vite [1.0.0-alpha.66](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.65...%40lunora%2Fvite%401.0.0-alpha.66) (2026-07-13)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.43
* **@lunora/config:** upgraded to 1.0.0-alpha.66
* **@lunora/studio:** upgraded to 1.0.0-alpha.49

## @lunora/vite [1.0.0-alpha.65](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.64...%40lunora%2Fvite%401.0.0-alpha.65) (2026-07-12)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.42
* **@lunora/config:** upgraded to 1.0.0-alpha.65

## @lunora/vite [1.0.0-alpha.64](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.63...%40lunora%2Fvite%401.0.0-alpha.64) (2026-07-12)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.64
* **@lunora/studio:** upgraded to 1.0.0-alpha.48

## @lunora/vite [1.0.0-alpha.63](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.62...%40lunora%2Fvite%401.0.0-alpha.63) (2026-07-11)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.41
* **@lunora/config:** upgraded to 1.0.0-alpha.63

## @lunora/vite [1.0.0-alpha.62](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.61...%40lunora%2Fvite%401.0.0-alpha.62) (2026-07-11)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.40
* **@lunora/config:** upgraded to 1.0.0-alpha.62
* **@lunora/errors:** upgraded to 1.0.0-alpha.4
* **@lunora/studio:** upgraded to 1.0.0-alpha.47

## @lunora/vite [1.0.0-alpha.61](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.60...%40lunora%2Fvite%401.0.0-alpha.61) (2026-07-10)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.39
* **@lunora/config:** upgraded to 1.0.0-alpha.61
* **@lunora/studio:** upgraded to 1.0.0-alpha.46

## @lunora/vite [1.0.0-alpha.60](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.59...%40lunora%2Fvite%401.0.0-alpha.60) (2026-07-08)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.38
* **@lunora/config:** upgraded to 1.0.0-alpha.60
* **@lunora/errors:** upgraded to 1.0.0-alpha.3
* **@lunora/studio:** upgraded to 1.0.0-alpha.45

## @lunora/vite [1.0.0-alpha.59](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.58...%40lunora%2Fvite%401.0.0-alpha.59) (2026-07-08)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.37
* **@lunora/config:** upgraded to 1.0.0-alpha.59
* **@lunora/studio:** upgraded to 1.0.0-alpha.44

## @lunora/vite [1.0.0-alpha.58](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.57...%40lunora%2Fvite%401.0.0-alpha.58) (2026-07-07)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.36
* **@lunora/config:** upgraded to 1.0.0-alpha.58
* **@lunora/studio:** upgraded to 1.0.0-alpha.43

## @lunora/vite [1.0.0-alpha.57](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.56...%40lunora%2Fvite%401.0.0-alpha.57) (2026-07-06)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.35
* **@lunora/config:** upgraded to 1.0.0-alpha.57
* **@lunora/studio:** upgraded to 1.0.0-alpha.42

## @lunora/vite [1.0.0-alpha.56](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.55...%40lunora%2Fvite%401.0.0-alpha.56) (2026-07-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.34
* **@lunora/config:** upgraded to 1.0.0-alpha.56
* **@lunora/errors:** upgraded to 1.0.0-alpha.2
* **@lunora/studio:** upgraded to 1.0.0-alpha.41

## @lunora/vite [1.0.0-alpha.55](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.54...%40lunora%2Fvite%401.0.0-alpha.55) (2026-07-04)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.55
* **@lunora/studio:** upgraded to 1.0.0-alpha.40

## @lunora/vite [1.0.0-alpha.54](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.53...%40lunora%2Fvite%401.0.0-alpha.54) (2026-07-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.33
* **@lunora/config:** upgraded to 1.0.0-alpha.54
* **@lunora/studio:** upgraded to 1.0.0-alpha.39

## @lunora/vite [1.0.0-alpha.53](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.52...%40lunora%2Fvite%401.0.0-alpha.53) (2026-07-04)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.53
* **@lunora/studio:** upgraded to 1.0.0-alpha.38

## @lunora/vite [1.0.0-alpha.52](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.51...%40lunora%2Fvite%401.0.0-alpha.52) (2026-07-04)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.52
* **@lunora/studio:** upgraded to 1.0.0-alpha.37

## @lunora/vite [1.0.0-alpha.51](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.50...%40lunora%2Fvite%401.0.0-alpha.51) (2026-07-04)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.51
* **@lunora/studio:** upgraded to 1.0.0-alpha.36

## @lunora/vite [1.0.0-alpha.50](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.49...%40lunora%2Fvite%401.0.0-alpha.50) (2026-07-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.32
* **@lunora/config:** upgraded to 1.0.0-alpha.50
* **@lunora/studio:** upgraded to 1.0.0-alpha.35

## @lunora/vite [1.0.0-alpha.49](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.48...%40lunora%2Fvite%401.0.0-alpha.49) (2026-07-03)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.49
* **@lunora/studio:** upgraded to 1.0.0-alpha.34

## @lunora/vite [1.0.0-alpha.48](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.47...%40lunora%2Fvite%401.0.0-alpha.48) (2026-07-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.30
* **@lunora/config:** upgraded to 1.0.0-alpha.48
* **@lunora/studio:** upgraded to 1.0.0-alpha.33

## @lunora/vite [1.0.0-alpha.47](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.46...%40lunora%2Fvite%401.0.0-alpha.47) (2026-07-03)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.47

## @lunora/vite [1.0.0-alpha.46](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.45...%40lunora%2Fvite%401.0.0-alpha.46) (2026-07-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.29
* **@lunora/config:** upgraded to 1.0.0-alpha.46
* **@lunora/errors:** upgraded to 1.0.0-alpha.1
* **@lunora/studio:** upgraded to 1.0.0-alpha.32

## @lunora/vite [1.0.0-alpha.45](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.44...%40lunora%2Fvite%401.0.0-alpha.45) (2026-07-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.28
* **@lunora/config:** upgraded to 1.0.0-alpha.45
* **@lunora/studio:** upgraded to 1.0.0-alpha.31

## @lunora/vite [1.0.0-alpha.44](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.43...%40lunora%2Fvite%401.0.0-alpha.44) (2026-07-03)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.44
* **@lunora/studio:** upgraded to 1.0.0-alpha.30

## @lunora/vite [1.0.0-alpha.43](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.42...%40lunora%2Fvite%401.0.0-alpha.43) (2026-07-03)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.43
* **@lunora/studio:** upgraded to 1.0.0-alpha.29

## @lunora/vite [1.0.0-alpha.42](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.41...%40lunora%2Fvite%401.0.0-alpha.42) (2026-07-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.27
* **@lunora/config:** upgraded to 1.0.0-alpha.42
* **@lunora/studio:** upgraded to 1.0.0-alpha.28

## @lunora/vite [1.0.0-alpha.41](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.40...%40lunora%2Fvite%401.0.0-alpha.41) (2026-07-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.26
* **@lunora/config:** upgraded to 1.0.0-alpha.41
* **@lunora/studio:** upgraded to 1.0.0-alpha.27

## @lunora/vite [1.0.0-alpha.40](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.39...%40lunora%2Fvite%401.0.0-alpha.40) (2026-07-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.25
* **@lunora/config:** upgraded to 1.0.0-alpha.40
* **@lunora/studio:** upgraded to 1.0.0-alpha.26

## @lunora/vite [1.0.0-alpha.39](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.38...%40lunora%2Fvite%401.0.0-alpha.39) (2026-07-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.24
* **@lunora/config:** upgraded to 1.0.0-alpha.39
* **@lunora/studio:** upgraded to 1.0.0-alpha.25

## @lunora/vite [1.0.0-alpha.38](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.37...%40lunora%2Fvite%401.0.0-alpha.38) (2026-07-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.23
* **@lunora/config:** upgraded to 1.0.0-alpha.38
* **@lunora/studio:** upgraded to 1.0.0-alpha.24

## @lunora/vite [1.0.0-alpha.37](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.36...%40lunora%2Fvite%401.0.0-alpha.37) (2026-07-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.22
* **@lunora/config:** upgraded to 1.0.0-alpha.37
* **@lunora/studio:** upgraded to 1.0.0-alpha.23

## @lunora/vite [1.0.0-alpha.36](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.35...%40lunora%2Fvite%401.0.0-alpha.36) (2026-07-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.21
* **@lunora/config:** upgraded to 1.0.0-alpha.36
* **@lunora/studio:** upgraded to 1.0.0-alpha.22

## @lunora/vite [1.0.0-alpha.35](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.34...%40lunora%2Fvite%401.0.0-alpha.35) (2026-07-01)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.35
* **@lunora/studio:** upgraded to 1.0.0-alpha.21

## @lunora/vite [1.0.0-alpha.34](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.33...%40lunora%2Fvite%401.0.0-alpha.34) (2026-07-01)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.20
* **@lunora/config:** upgraded to 1.0.0-alpha.34
* **@lunora/studio:** upgraded to 1.0.0-alpha.20

## @lunora/vite [1.0.0-alpha.33](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.32...%40lunora%2Fvite%401.0.0-alpha.33) (2026-06-30)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.33
* **@lunora/studio:** upgraded to 1.0.0-alpha.19

## @lunora/vite [1.0.0-alpha.32](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.31...%40lunora%2Fvite%401.0.0-alpha.32) (2026-06-30)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.32
* **@lunora/studio:** upgraded to 1.0.0-alpha.18

## @lunora/vite [1.0.0-alpha.31](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.30...%40lunora%2Fvite%401.0.0-alpha.31) (2026-06-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.19
* **@lunora/config:** upgraded to 1.0.0-alpha.31
* **@lunora/studio:** upgraded to 1.0.0-alpha.17

## @lunora/vite [1.0.0-alpha.30](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.29...%40lunora%2Fvite%401.0.0-alpha.30) (2026-06-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.18
* **@lunora/config:** upgraded to 1.0.0-alpha.30

## @lunora/vite [1.0.0-alpha.29](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.28...%40lunora%2Fvite%401.0.0-alpha.29) (2026-06-30)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.29
* **@lunora/studio:** upgraded to 1.0.0-alpha.16

## @lunora/vite [1.0.0-alpha.28](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.27...%40lunora%2Fvite%401.0.0-alpha.28) (2026-06-30)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.28
* **@lunora/studio:** upgraded to 1.0.0-alpha.15

## @lunora/vite [1.0.0-alpha.27](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.26...%40lunora%2Fvite%401.0.0-alpha.27) (2026-06-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.17
* **@lunora/config:** upgraded to 1.0.0-alpha.27
* **@lunora/studio:** upgraded to 1.0.0-alpha.14

## @lunora/vite [1.0.0-alpha.26](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.25...%40lunora%2Fvite%401.0.0-alpha.26) (2026-06-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.16
* **@lunora/config:** upgraded to 1.0.0-alpha.26

## @lunora/vite [1.0.0-alpha.25](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.24...%40lunora%2Fvite%401.0.0-alpha.25) (2026-06-29)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.25
* **@lunora/studio:** upgraded to 1.0.0-alpha.13

## @lunora/vite [1.0.0-alpha.24](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.23...%40lunora%2Fvite%401.0.0-alpha.24) (2026-06-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.15
* **@lunora/config:** upgraded to 1.0.0-alpha.24
* **@lunora/studio:** upgraded to 1.0.0-alpha.12

## @lunora/vite [1.0.0-alpha.23](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.22...%40lunora%2Fvite%401.0.0-alpha.23) (2026-06-29)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.23
* **@lunora/studio:** upgraded to 1.0.0-alpha.11

## @lunora/vite [1.0.0-alpha.22](https://github.com/anolilab/lunora/compare/%40lunora%2Fvite%401.0.0-alpha.21...%40lunora%2Fvite%401.0.0-alpha.22) (2026-06-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.14
* **@lunora/config:** upgraded to 1.0.0-alpha.22
* **@lunora/studio:** upgraded to 1.0.0-alpha.10

## @lunora/vite [1.0.0-alpha.21](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.20...@lunora/vite@1.0.0-alpha.21) (2026-06-28)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.21
* **@lunora/studio:** upgraded to 1.0.0-alpha.9

## @lunora/vite [1.0.0-alpha.20](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.19...@lunora/vite@1.0.0-alpha.20) (2026-06-28)

### Features

* **vite:** error-overlay solution finders ([#42](https://github.com/anolilab/lunora/issues/42)) ([33097e2](https://github.com/anolilab/lunora/commit/33097e2d5638b3e924c506eb5e161e9a20ea6f6f))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.13
* **@lunora/config:** upgraded to 1.0.0-alpha.20

## @lunora/vite [1.0.0-alpha.19](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.18...@lunora/vite@1.0.0-alpha.19) (2026-06-28)

### Features

* **config:** stream dev container logs to terminal ([#38](https://github.com/anolilab/lunora/issues/38)) ([c34dbc6](https://github.com/anolilab/lunora/commit/c34dbc6f40f9e31ce291dbd31c6c4d9e596b4127))

### Code Refactoring

* **vite:** drop Vite<6 module-graph fallback ([#39](https://github.com/anolilab/lunora/issues/39)) ([de7ad15](https://github.com/anolilab/lunora/commit/de7ad15c6fcbfc03297cadf21d593bbbfbfa8d4f))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.19

## @lunora/vite [1.0.0-alpha.18](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.17...@lunora/vite@1.0.0-alpha.18) (2026-06-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.12
* **@lunora/config:** upgraded to 1.0.0-alpha.18

## @lunora/vite [1.0.0-alpha.17](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.16...@lunora/vite@1.0.0-alpha.17) (2026-06-27)

### Features

* **queue:** add queues, pipelines, secrets bindings + studio queues page ([#30](https://github.com/anolilab/lunora/issues/30)) ([131460c](https://github.com/anolilab/lunora/commit/131460c5826f2ef600fa0ef81248ede91835dd0c)), closes [#29](https://github.com/anolilab/lunora/issues/29) [#31](https://github.com/anolilab/lunora/issues/31) [visulima#714](https://github.com/visulima/visulima/issues/714)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.11
* **@lunora/config:** upgraded to 1.0.0-alpha.17
* **@lunora/studio:** upgraded to 1.0.0-alpha.8

## @lunora/vite [1.0.0-alpha.16](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.15...@lunora/vite@1.0.0-alpha.16) (2026-06-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.10
* **@lunora/config:** upgraded to 1.0.0-alpha.16
* **@lunora/studio:** upgraded to 1.0.0-alpha.7

## @lunora/vite [1.0.0-alpha.15](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.14...@lunora/vite@1.0.0-alpha.15) (2026-06-27)

### Miscellaneous Chores

* update our og pacakge image ([63e6811](https://github.com/anolilab/lunora/commit/63e6811e2dfb94bc2cc38c05292b527e884660b5))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.9
* **@lunora/config:** upgraded to 1.0.0-alpha.15
* **@lunora/studio:** upgraded to 1.0.0-alpha.6

## @lunora/vite [1.0.0-alpha.14](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.13...@lunora/vite@1.0.0-alpha.14) (2026-06-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.8
* **@lunora/config:** upgraded to 1.0.0-alpha.14

## @lunora/vite [1.0.0-alpha.13](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.12...@lunora/vite@1.0.0-alpha.13) (2026-06-25)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.13

## @lunora/vite [1.0.0-alpha.12](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.11...@lunora/vite@1.0.0-alpha.12) (2026-06-25)

### Features

* **config:** generate empty dev secrets + admin token on dev ([c4f729f](https://github.com/anolilab/lunora/commit/c4f729f51bc0a68a356e2750ce49cc7a1edbf9a2))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.12

## @lunora/vite [1.0.0-alpha.11](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.10...@lunora/vite@1.0.0-alpha.11) (2026-06-25)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.11
* **@lunora/studio:** upgraded to 1.0.0-alpha.5

## @lunora/vite [1.0.0-alpha.10](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.9...@lunora/vite@1.0.0-alpha.10) (2026-06-25)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.10

## @lunora/vite [1.0.0-alpha.9](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.8...@lunora/vite@1.0.0-alpha.9) (2026-06-25)

### Bug Fixes

* **vite:** forward warn to the error overlay by default ([cf7dda2](https://github.com/anolilab/lunora/commit/cf7dda2d682ebc675dddfec7fc9d8397dbff5ac2))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.7
* **@lunora/config:** upgraded to 1.0.0-alpha.9

## @lunora/vite [1.0.0-alpha.8](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.7...@lunora/vite@1.0.0-alpha.8) (2026-06-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.6
* **@lunora/config:** upgraded to 1.0.0-alpha.8

## @lunora/vite [1.0.0-alpha.7](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.6...@lunora/vite@1.0.0-alpha.7) (2026-06-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.5
* **@lunora/config:** upgraded to 1.0.0-alpha.7

## @lunora/vite [1.0.0-alpha.6](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.5...@lunora/vite@1.0.0-alpha.6) (2026-06-25)

### Bug Fixes

* **vite:** brand schema-advisory log output ([f9ed146](https://github.com/anolilab/lunora/commit/f9ed14629bc2b042d92b3ed53fd2bcf0587aee48))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.4
* **@lunora/config:** upgraded to 1.0.0-alpha.6
* **@lunora/studio:** upgraded to 1.0.0-alpha.4

## @lunora/vite [1.0.0-alpha.5](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.4...@lunora/vite@1.0.0-alpha.5) (2026-06-25)

### Bug Fixes

* **vite:** import runtime via umbrella subpath ([84f8be2](https://github.com/anolilab/lunora/commit/84f8be25aa0eb5f91d2aaa369b5526335fe9c536))

## @lunora/vite [1.0.0-alpha.4](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.3...@lunora/vite@1.0.0-alpha.4) (2026-06-25)

### Features

* **cli:** rebuild init DX in create-astro style ([36638dc](https://github.com/anolilab/lunora/commit/36638dc6b08978509da90861f3b9292205c10300))
* **vite:** unify plugin logging with the shared lunora line style ([4f6890f](https://github.com/anolilab/lunora/commit/4f6890f65adb6755fee8bc8b47d64474706658db))

### Bug Fixes

* **vite:** align the agent-rules hint with the other lunora log lines ([815604f](https://github.com/anolilab/lunora/commit/815604fdfb2615580eda791a5e7172ee3a017fd5))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.5

## @lunora/vite [1.0.0-alpha.3](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.2...@lunora/vite@1.0.0-alpha.3) (2026-06-24)

### Miscellaneous Chores

* **deps:** wire fallow into every package ([896a81d](https://github.com/anolilab/lunora/commit/896a81d39a064293234bba3b734cde1036e81a67))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.3
* **@lunora/config:** upgraded to 1.0.0-alpha.4
* **@lunora/studio:** upgraded to 1.0.0-alpha.3

## @lunora/vite [1.0.0-alpha.2](https://github.com/anolilab/lunora/compare/@lunora/vite@1.0.0-alpha.1...@lunora/vite@1.0.0-alpha.2) (2026-06-22)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.2
* **@lunora/config:** upgraded to 1.0.0-alpha.2

## @lunora/vite 1.0.0-alpha.1 (2026-06-21)

### Features

* publish all packages publicly for the initial alpha release ([91781b4](https://github.com/anolilab/lunora/commit/91781b485bf7a9891805c6851fe393de5f87ef40))

### Miscellaneous Chores

* lunora start ([786b573](https://github.com/anolilab/lunora/commit/786b5735d986bca4df64ccf642273a085bf7d574))
* normalize package.json key order ([d7a25f0](https://github.com/anolilab/lunora/commit/d7a25f00e0f665dd113ad17e98081b9bd69a1989))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.1
* **@lunora/config:** upgraded to 1.0.0-alpha.1
* **@lunora/studio:** upgraded to 1.0.0-alpha.1
