## @lunora/cli [1.0.0-alpha.564](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.563...@lunora/cli@1.0.0-alpha.564) (2026-12-22)

- fix(config): write wrangler configs that deploy and read the whole schema (#2108)

## @lunora/cli [1.0.0-alpha.563](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.562...@lunora/cli@1.0.0-alpha.563) (2026-12-22)

- build(deps)!: update dependencies and fix all audit findings (#2113)
- fix(seed)!: seed tables with bigint, bytes, geo and unique boolean columns (#2080)

## @lunora/cli [1.0.0-alpha.562](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.561...@lunora/cli@1.0.0-alpha.562) (2026-12-22)

- fix(cli)!: honour the plugin's schemaDir in every command (#2091)

## @lunora/cli [1.0.0-alpha.561](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.560...@lunora/cli@1.0.0-alpha.561) (2026-12-22)

- fix: close the review findings left open on service identity and named databases (#2079)

## @lunora/cli [1.0.0-alpha.560](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.559...@lunora/cli@1.0.0-alpha.560) (2026-12-22)

- release every package

## @lunora/cli [1.0.0-alpha.559](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.558...@lunora/cli@1.0.0-alpha.559) (2026-12-22)

- feat(server): let a global table live in a named D1 database (#2066)

## @lunora/cli [1.0.0-alpha.558](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.557...@lunora/cli@1.0.0-alpha.558) (2026-12-22)

- feat(server): let a service call prove which app is calling (#2063)

## @lunora/cli [1.0.0-alpha.557](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.556...@lunora/cli@1.0.0-alpha.557) (2026-12-22)

- fix(cli): fail a dev watcher run on an error-level platform diagnostic (#2068)

## @lunora/cli [1.0.0-alpha.556](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.555...@lunora/cli@1.0.0-alpha.556) (2026-12-21)

- fix(cli): match the export-gap reuse path to how discovery builds it (#2062)

## @lunora/cli [1.0.0-alpha.555](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.554...@lunora/cli@1.0.0-alpha.555) (2026-12-21)

- perf(cli,config): stop rediscovering project facts in doctor and codegen (#2061)

## @lunora/cli [1.0.0-alpha.554](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.553...@lunora/cli@1.0.0-alpha.554) (2026-12-21)

- fix(config): refuse an assets directory that is the project root (#2053)

## @lunora/cli [1.0.0-alpha.553](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.552...@lunora/cli@1.0.0-alpha.553) (2026-12-21)

- fix(do)!: give a refused socket frame its own TOO_MANY_FRAMES code (#2044)

## @lunora/cli [1.0.0-alpha.552](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.551...@lunora/cli@1.0.0-alpha.552) (2026-12-21)

- feat(mcp): keep the digest handshake on request and take callTool options as a bag (#2021)

## @lunora/cli [1.0.0-alpha.551](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.550...@lunora/cli@1.0.0-alpha.551) (2026-12-20)

- fix(live): stop a client choosing its replay window and fix the retained-topic replay path (#2007)

## @lunora/cli [1.0.0-alpha.550](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.549...@lunora/cli@1.0.0-alpha.550) (2026-12-20)

- feat(live): keep recent messages on opt-in topics (#1988)

## @lunora/cli [1.0.0-alpha.549](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.548...@lunora/cli@1.0.0-alpha.549) (2026-12-20)

- feat(schema): rename a table or column in place with .renamedFrom() (#1986)

## @lunora/cli [1.0.0-alpha.548](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.547...@lunora/cli@1.0.0-alpha.548) (2026-12-20)

- feat(mcp): ask the person through the client to approve a write (#1983)

## @lunora/cli [1.0.0-alpha.547](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.546...@lunora/cli@1.0.0-alpha.547) (2026-12-19)

- fix(cli)!: fail a deploy whose _headers or _redirects is over Cloudflare's limits (#1971)

## @lunora/cli [1.0.0-alpha.546](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.545...@lunora/cli@1.0.0-alpha.546) (2026-12-19)

- feat(live)!: add ctx.live.revoke to end a user's open subscriptions (#1968)

## @lunora/cli [1.0.0-alpha.545](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.544...@lunora/cli@1.0.0-alpha.545) (2026-12-19)

- fix(cli): check required secrets before building container images (#1964)

## @lunora/cli [1.0.0-alpha.544](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.543...@lunora/cli@1.0.0-alpha.544) (2026-12-18)

- feat(runtime): let a named token open the live connection (#1950)

## @lunora/cli [1.0.0-alpha.543](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.542...@lunora/cli@1.0.0-alpha.543) (2026-12-18)

- fix(shard-engine): replay remote-write updates as the rows the mirror stored (#1939)

## @lunora/cli [1.0.0-alpha.542](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.541...@lunora/cli@1.0.0-alpha.542) (2026-12-17)

- feat(cli): commit lunora dev mutations to deployed shards under --allow-remote-writes (#1930)

## @lunora/cli [1.0.0-alpha.541](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.540...@lunora/cli@1.0.0-alpha.541) (2026-12-17)

- fix(runtime): keep a rotated admin token ended after a restore (#1933)

## @lunora/cli [1.0.0-alpha.540](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.539...@lunora/cli@1.0.0-alpha.540) (2026-12-17)

- fix(do): run a client's mutations on a shard in the order it sent them (#1923)
- fix(cli)!: stop the secrets gate asking for keys the app does not use (#1919)

## @lunora/cli [1.0.0-alpha.539](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.538...@lunora/cli@1.0.0-alpha.539) (2026-12-17)

- feat(studio): show remote-data sessions in Studio and run them under vite (#1928)

## @lunora/cli [1.0.0-alpha.538](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.537...@lunora/cli@1.0.0-alpha.538) (2026-12-17)

- feat(cli): follow deployed shard data live under lunora dev --remote-data (#1927)

## @lunora/cli [1.0.0-alpha.537](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.536...@lunora/cli@1.0.0-alpha.537) (2026-12-16)

- fix(cli): stop a first deploy failing after it has already published (#1920)

## @lunora/cli [1.0.0-alpha.536](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.535...@lunora/cli@1.0.0-alpha.536) (2026-12-16)

- feat(studio)!: switch between named deployments and host the Studio safely (#1921)

## @lunora/cli [1.0.0-alpha.535](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.534...@lunora/cli@1.0.0-alpha.535) (2026-12-16)

- feat(server): add typed application events (#1898)
- feat(cli)!: add lunora pull to copy deployed shard data into dev (#1899)

## @lunora/cli [1.0.0-alpha.534](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.533...@lunora/cli@1.0.0-alpha.534) (2026-12-16)

- feat(server): add forbid() policies and nudge towards rls("required") (#1901)
- feat(cli)!: app secrets in the gate, `doctor --strict` replaces `env doctor`, `alchemy init` (#1881)
- feat: explain an RLS decision from Studio, MCP and the CLI (#1895)
- feat(mail)!: add localized email templates (#1900)
- fix(vite): prepare .dev.vars beside the worker's wrangler config (#1902)

## @lunora/cli [1.0.0-alpha.533](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.532...@lunora/cli@1.0.0-alpha.533) (2026-12-15)

- fix(runtime): skip jurisdiction pin in local dev (#1889)

## @lunora/cli [1.0.0-alpha.532](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.531...@lunora/cli@1.0.0-alpha.532) (2026-12-14)

- fix!: close the remaining whisper refusal and join gaps (#1880)

## @lunora/cli [1.0.0-alpha.531](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.530...@lunora/cli@1.0.0-alpha.531) (2026-12-13)

- fix(config)!: carry jurisdiction and current-beta imports into the Alchemy program (#1877)

## @lunora/cli [1.0.0-alpha.530](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.529...@lunora/cli@1.0.0-alpha.530) (2026-12-11)

- fix!: count only files as skills, report whisper refusals (#1874)
- fix(cli): say --prod falls back to the production link (#1875)
- Release 1.0.0-alpha.530. Commit 5b9586c set this version and it was never published, so it is released from HEAD.

## @lunora/cli [1.0.0-alpha.529](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.528...@lunora/cli@1.0.0-alpha.529) (2026-12-10)

- feat!: add migrate and report-bug skills, default error docsUrl (#1869)

## @lunora/cli [1.0.0-alpha.528](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.527...@lunora/cli@1.0.0-alpha.528) (2026-12-04)

- fix(cli): add better-auth plugins at the app's own better-auth version (#1839)

## @lunora/cli [1.0.0-alpha.527](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.526...@lunora/cli@1.0.0-alpha.527) (2026-12-04)

- feat(payment)!: gate the dev provider on the shared dev rule (#1841)

## @lunora/cli [1.0.0-alpha.526](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.525...@lunora/cli@1.0.0-alpha.526) (2026-12-04)

- feat(payment): add an offline dev payment provider (#1838)

## @lunora/cli [1.0.0-alpha.525](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.524...@lunora/cli@1.0.0-alpha.525) (2026-12-04)

- fix(config): read .dev.vars when checking the scheduler origin in dev (#1824)

## @lunora/cli [1.0.0-alpha.524](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.523...@lunora/cli@1.0.0-alpha.524) (2026-12-04)

- fix(auth): mock the new plugin in the cli test and guard the audit key (#1834)

## @lunora/cli [1.0.0-alpha.523](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.522...@lunora/cli@1.0.0-alpha.523) (2026-12-02)

- feat(auth): idempotent ensureUser on the admin plane and lunora auth seed (#1786)

## @lunora/cli [1.0.0-alpha.522](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.521...@lunora/cli@1.0.0-alpha.522) (2026-12-01)

- refactor(ai)!: move off the deprecated workers-ai-provider (#1805)

## @lunora/cli [1.0.0-alpha.521](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.520...@lunora/cli@1.0.0-alpha.521) (2026-12-01)

- deps(test)!: update vitest to 5 and CodSpeed to 6 (#1804)

## @lunora/cli [1.0.0-alpha.520](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.519...@lunora/cli@1.0.0-alpha.520) (2026-12-01)

- fix: close the review findings left open on merged pull requests (#1798)

## @lunora/cli [1.0.0-alpha.519](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.518...@lunora/cli@1.0.0-alpha.519) (2026-11-30)

- perf(cli): warn about export gaps without the capability scan (#1782)

## @lunora/cli [1.0.0-alpha.518](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.517...@lunora/cli@1.0.0-alpha.518) (2026-11-30)

- perf(cli): print help without loading the sdk generators (#1779)

## @lunora/cli [1.0.0-alpha.517](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.516...@lunora/cli@1.0.0-alpha.517) (2026-11-30)

- perf(platform-node)!: close idle shards beyond a configurable cap (#1774)

## @lunora/cli [1.0.0-alpha.516](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.515...@lunora/cli@1.0.0-alpha.516) (2026-11-29)

- perf(cli): keep light commands and dev status off the codegen and deploy graphs (#1772)

## @lunora/cli [1.0.0-alpha.515](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.514...@lunora/cli@1.0.0-alpha.515) (2026-11-29)

- perf(cli): keep a large backend's dev start within the default heap (#1752)

## @lunora/cli [1.0.0-alpha.514](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.513...@lunora/cli@1.0.0-alpha.514) (2026-11-29)

- perf(cli): stop probing for package managers on every run (#1755)

## @lunora/cli [1.0.0-alpha.513](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.512...@lunora/cli@1.0.0-alpha.513) (2026-11-28)

- fix(cli)!: keep dev crash reports, append to .gitignore, share check-ignore (#1743)

## @lunora/cli [1.0.0-alpha.512](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.511...@lunora/cli@1.0.0-alpha.512) (2026-11-28)

- fix(cli): make background lunora dev startup reliable and honest (#1733)

## @lunora/cli [1.0.0-alpha.511](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.510...@lunora/cli@1.0.0-alpha.511) (2026-11-27)

- fix: address review findings on the dispute, audit and sdk-stamp changes (#1724)

## @lunora/cli [1.0.0-alpha.510](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.509...@lunora/cli@1.0.0-alpha.510) (2026-11-24)

- security(cli)!: keep env push from uploading dev secrets to production (#1662)

## @lunora/cli [1.0.0-alpha.509](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.508...@lunora/cli@1.0.0-alpha.509) (2026-11-23)

- fix: keep migrate generate from overwriting, make presence follow room changes (#1643)

## @lunora/cli [1.0.0-alpha.508](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.507...@lunora/cli@1.0.0-alpha.508) (2026-11-23)

- security(runtime)!: require the root token to export or import auth tables (#1658)

## @lunora/cli [1.0.0-alpha.507](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.506...@lunora/cli@1.0.0-alpha.507) (2026-11-23)

- fix(cli): fail deploy --migrate when migrations cannot be discovered (#1642)

## @lunora/cli [1.0.0-alpha.506](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.505...@lunora/cli@1.0.0-alpha.506) (2026-11-22)

- Republish with the internal dependency ranges the release commit declares. These tarballs were packed from the manifest read before the version step, so they shipped older floors (an existing lockfile could keep a sibling that lacks what the code imports) and some exact pins such as `@lunora/platform@1.0.0-alpha.80` (installs hold a second copy). The release tool now publishes the versioned manifest (#1666).

## @lunora/cli [1.0.0-alpha.505](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.504...@lunora/cli@1.0.0-alpha.505) (2026-11-20)

- feat(cloud)!: lunora cloud control plane on workers for platforms (#85)

## @lunora/cli [1.0.0-alpha.504](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.503...@lunora/cli@1.0.0-alpha.504) (2026-11-20)

- feat(cli): run lunora dev on the Node target (#1551) (#1621)

## @lunora/cli [1.0.0-alpha.503](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.502...@lunora/cli@1.0.0-alpha.503) (2026-11-20)

- feat(platform-node): deliver mail on the Node target (#1551) (#1624)

## @lunora/cli [1.0.0-alpha.502](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.501...@lunora/cli@1.0.0-alpha.502) (2026-11-18)

- feat(cli): deploy a Node app as a container (#1551) (#1625)

## @lunora/cli [1.0.0-alpha.501](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.500...@lunora/cli@1.0.0-alpha.501) (2026-11-18)

- feat(platform-node): run crons, secrets and Hyperdrive on the Node target (#1551) (#1618)

## @lunora/cli [1.0.0-alpha.500](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.499...@lunora/cli@1.0.0-alpha.500) (2026-11-17)

- fix: studio asset follow-ups from #1499 (#1609)

## @lunora/cli [1.0.0-alpha.499](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.498...@lunora/cli@1.0.0-alpha.499) (2026-11-16)

- perf(codegen)!: load studio documents on their routes and ship them as static assets (#1499)

## @lunora/cli [1.0.0-alpha.498](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.497...@lunora/cli@1.0.0-alpha.498) (2026-11-16)

- fix(cli): remove sdk files a regeneration no longer produces (#1575)

## @lunora/cli [1.0.0-alpha.497](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.496...@lunora/cli@1.0.0-alpha.497) (2026-11-16)

- fix(cli): resolve sdk generate refs against a custom --source (#1561)

## @lunora/cli [1.0.0-alpha.496](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.495...@lunora/cli@1.0.0-alpha.496) (2026-11-14)

- feat(advisor): suppress one finding at one site with an inline directive (#1587)

## @lunora/cli [1.0.0-alpha.495](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.494...@lunora/cli@1.0.0-alpha.495) (2026-11-14)

- fix(cli): refuse convex values the import would change (#1585)
- fix(cli): refuse non-finite doubles and _id fields in Firestore imports (#1560)
- fix: land five small audit fixes (#1538)
- fix(cli): size analyze modules from the esbuild metafile (#1570)
- fix(cli): write ai-gateway vars into the chosen wrangler env (#1568)
- fix(cli): stop promising a safe import re-run for rows without _id (#1559)

## @lunora/cli [1.0.0-alpha.494](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.493...@lunora/cli@1.0.0-alpha.494) (2026-11-14)

- security(storage): add authorizeSignedGet for serveStorageObject (#1542)

## @lunora/cli [1.0.0-alpha.493](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.492...@lunora/cli@1.0.0-alpha.493) (2026-11-13)

- security(cli): keep convex table reads inside the snapshot directory (#1543)

## @lunora/cli [1.0.0-alpha.492](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.491...@lunora/cli@1.0.0-alpha.492) (2026-11-13)

- security(payment)!: owner-checked subscription changes, replace the raw adapter with provider (#1544)

## @lunora/cli [1.0.0-alpha.491](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.490...@lunora/cli@1.0.0-alpha.491) (2026-11-13)

- fix(cli): loosen the jiti range and align versions across pnpm catalogs (#1590)

## @lunora/cli [1.0.0-alpha.490](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.489...@lunora/cli@1.0.0-alpha.490) (2026-11-09)

- feat(cli): apply generated SQL migrations per stage (#1516)

## @lunora/cli [1.0.0-alpha.489](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.488...@lunora/cli@1.0.0-alpha.489) (2026-11-05)

- feat(vite): dev-loop hints, binding-drift notice and env.ts check (#1494)

## @lunora/cli [1.0.0-alpha.488](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.487...@lunora/cli@1.0.0-alpha.488) (2026-11-05)

- feat(d1): refuse unconfirmed destructive migration sql; fix the add-column race (#1489)

## @lunora/cli [1.0.0-alpha.487](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.486...@lunora/cli@1.0.0-alpha.487) (2026-11-05)

- feat(codegen): validate lunora.config; Access-aware health probe; env queue warning (#1492)

## @lunora/cli [1.0.0-alpha.486](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.485...@lunora/cli@1.0.0-alpha.486) (2026-11-05)

- fix(mail): bound sends, dedupe on idempotency keys, guard inbound size (#1483)

## @lunora/cli [1.0.0-alpha.485](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.484...@lunora/cli@1.0.0-alpha.485) (2026-11-05)

- fix(runtime): scope the rest edge cache by worker version (#1484)
- fix: resolve registry and saas kit defects found reviewing the bench (#1481)

## @lunora/cli [1.0.0-alpha.484](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.483...@lunora/cli@1.0.0-alpha.484) (2026-11-04)

- feat(config): ask an fcm channel with its own token only for FCM_PROJECT_ID (#1479)

## @lunora/cli [1.0.0-alpha.483](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.482...@lunora/cli@1.0.0-alpha.483) (2026-11-04)

- fix(notify): mint FCM access tokens from a service-account key (#1471)

## @lunora/cli [1.0.0-alpha.482](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.481...@lunora/cli@1.0.0-alpha.482) (2026-11-04)

- Serve the advisor procedure list from a generated sidecar and an opt-in companion Worker instead of the generated worker (#1465, #1473). Breaking on alpha: `__lunora_admin__:getAdvisorProcedures`, `ShardDO.advisorProcedures()` and the `LUNORA_ADVISOR_PROCEDURES` literal are removed; re-run `lunora codegen` after upgrading, or `tsc` fails with TS4113 on the old `_generated/shard.ts`.

## @lunora/cli [1.0.0-alpha.481](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.480...@lunora/cli@1.0.0-alpha.481) (2026-11-03)

- fix(ci): mark test fixtures so the secrets scan passes (#1470)

## @lunora/cli [1.0.0-alpha.480](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.479...@lunora/cli@1.0.0-alpha.480) (2026-11-03)

- fix: resolve open review defects across agent, client, codegen and SDKs (#1460)
- fix(cli): report a smoke tree taskkill did not end, on exit and on stop (#1458)

## @lunora/cli 1.0.0-alpha.480 (2026-11-03)

- fix: resolve open review defects across agent, client, codegen and SDKs (#1460)
- fix(cli): report a smoke tree taskkill did not end, on exit and on stop (#1458)

## @lunora/cli [1.0.0-alpha.479](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.478...@lunora/cli@1.0.0-alpha.479) (2026-11-03)

### Bug Fixes

* **cli:** check and provision the config a service deploys ([#1462](https://github.com/anolilab/lunora/issues/1462)) ([d654016](https://github.com/anolilab/lunora/commit/d654016cb20c1b0c262e09ef420dae582884b4be))

## @lunora/cli [1.0.0-alpha.478](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.477...@lunora/cli@1.0.0-alpha.478) (2026-11-03)

### Bug Fixes

* **cli:** run binding checks and Hyperdrive provisioning for services ([#1459](https://github.com/anolilab/lunora/issues/1459)) ([5178c97](https://github.com/anolilab/lunora/commit/5178c97b45016f3f5bb0d16d9af9a3cdf0866628))

## @lunora/cli [1.0.0-alpha.477](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.476...@lunora/cli@1.0.0-alpha.477) (2026-11-03)

### Features

* **cli:** smoke-load deferred modules for eager builds ([#1410](https://github.com/anolilab/lunora/issues/1410)) ([49f4baa](https://github.com/anolilab/lunora/commit/49f4baab2bb810cda980afba28f24d1493b09530))

### Build System

* **lint:** add oxlint and switch formatting to oxfmt ([#1322](https://github.com/anolilab/lunora/issues/1322)) ([f59a03f](https://github.com/anolilab/lunora/commit/f59a03ffeae9227f4aa258b8c0b82e12b663c6c3))

## @lunora/cli [1.0.0-alpha.476](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.475...@lunora/cli@1.0.0-alpha.476) (2026-11-03)

### Build System

* **typecheck:** check lint:types with tsrs instead of tsc ([#1450](https://github.com/anolilab/lunora/issues/1450)) ([34dab36](https://github.com/anolilab/lunora/commit/34dab36db2d19fdfa95dcedf470994fa660002b4))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.286
* **@lunora/codegen:** upgraded to 1.0.0-alpha.396
* **@lunora/config:** upgraded to 1.0.0-alpha.452
* **@lunora/d1:** upgraded to 1.0.0-alpha.232
* **@lunora/mcp:** upgraded to 1.0.0-alpha.290
* **@lunora/runtime:** upgraded to 1.0.0-alpha.275
* **@lunora/seed:** upgraded to 1.0.0-alpha.281
* **@lunora/testing:** upgraded to 1.0.0-alpha.332

## @lunora/cli [1.0.0-alpha.475](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.474...@lunora/cli@1.0.0-alpha.475) (2026-11-03)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.285
* **@lunora/bindings:** upgraded to 1.0.0-alpha.151
* **@lunora/codegen:** upgraded to 1.0.0-alpha.395
* **@lunora/config:** upgraded to 1.0.0-alpha.451
* **@lunora/d1:** upgraded to 1.0.0-alpha.231
* **@lunora/mcp:** upgraded to 1.0.0-alpha.289
* **@lunora/runtime:** upgraded to 1.0.0-alpha.274
* **@lunora/seed:** upgraded to 1.0.0-alpha.280
* **@lunora/testing:** upgraded to 1.0.0-alpha.331

## @lunora/cli [1.0.0-alpha.474](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.473...@lunora/cli@1.0.0-alpha.474) (2026-11-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.393
* **@lunora/config:** upgraded to 1.0.0-alpha.450

## @lunora/cli [1.0.0-alpha.473](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.472...@lunora/cli@1.0.0-alpha.473) (2026-11-02)

### Bug Fixes

* **cli,codegen:** restore doc comments and treat an empty config as a change ([#1447](https://github.com/anolilab/lunora/issues/1447)) ([4d29823](https://github.com/anolilab/lunora/commit/4d29823c41883c73fd0528f37ad38e3f43c65c19))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.392
* **@lunora/config:** upgraded to 1.0.0-alpha.449

## @lunora/cli [1.0.0-alpha.472](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.471...@lunora/cli@1.0.0-alpha.472) (2026-11-02)

### Bug Fixes

* **codegen:** read lazy functions where codegen reads excludes ([#1444](https://github.com/anolilab/lunora/issues/1444)) ([d4f9d49](https://github.com/anolilab/lunora/commit/d4f9d490a7c04cf93a5f451319fef03da7354f4c))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.391
* **@lunora/config:** upgraded to 1.0.0-alpha.448
* **@lunora/seed:** upgraded to 1.0.0-alpha.279
* **@lunora/testing:** upgraded to 1.0.0-alpha.329

## @lunora/cli [1.0.0-alpha.471](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.470...@lunora/cli@1.0.0-alpha.471) (2026-11-02)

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

## @lunora/cli [1.0.0-alpha.470](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.469...@lunora/cli@1.0.0-alpha.470) (2026-11-02)

### Features

* **cli:** warn when the built worker nears the startup cpu limit ([#1412](https://github.com/anolilab/lunora/issues/1412)) ([7d5ef6b](https://github.com/anolilab/lunora/commit/7d5ef6b6f870d06dac2c420908a2cc65f5bb0aa4))
* **runtime:** named, revocable admin tokens ([#1402](https://github.com/anolilab/lunora/issues/1402)) ([6efd702](https://github.com/anolilab/lunora/commit/6efd70285fcfe0dd5525b298494bca771c3f6a8c))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.389
* **@lunora/config:** upgraded to 1.0.0-alpha.446
* **@lunora/mcp:** upgraded to 1.0.0-alpha.288

## @lunora/cli [1.0.0-alpha.469](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.468...@lunora/cli@1.0.0-alpha.469) (2026-11-02)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.283
* **@lunora/bindings:** upgraded to 1.0.0-alpha.149
* **@lunora/codegen:** upgraded to 1.0.0-alpha.388
* **@lunora/config:** upgraded to 1.0.0-alpha.445
* **@lunora/container:** upgraded to 1.0.0-alpha.107
* **@lunora/d1:** upgraded to 1.0.0-alpha.230
* **@lunora/errors:** upgraded to 1.0.0-alpha.84
* **@lunora/mcp:** upgraded to 1.0.0-alpha.287
* **@lunora/runtime:** upgraded to 1.0.0-alpha.271
* **@lunora/seed:** upgraded to 1.0.0-alpha.278
* **@lunora/testing:** upgraded to 1.0.0-alpha.328

## @lunora/cli [1.0.0-alpha.468](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.467...@lunora/cli@1.0.0-alpha.468) (2026-11-02)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.444
* **@lunora/mcp:** upgraded to 1.0.0-alpha.286

## @lunora/cli [1.0.0-alpha.467](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.466...@lunora/cli@1.0.0-alpha.467) (2026-11-02)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.281
* **@lunora/bindings:** upgraded to 1.0.0-alpha.147
* **@lunora/codegen:** upgraded to 1.0.0-alpha.385
* **@lunora/config:** upgraded to 1.0.0-alpha.442
* **@lunora/container:** upgraded to 1.0.0-alpha.105
* **@lunora/d1:** upgraded to 1.0.0-alpha.228
* **@lunora/errors:** upgraded to 1.0.0-alpha.82
* **@lunora/mcp:** upgraded to 1.0.0-alpha.285
* **@lunora/runtime:** upgraded to 1.0.0-alpha.269
* **@lunora/seed:** upgraded to 1.0.0-alpha.277
* **@lunora/testing:** upgraded to 1.0.0-alpha.326

## @lunora/cli [1.0.0-alpha.466](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.465...@lunora/cli@1.0.0-alpha.466) (2026-11-01)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.441
* **@lunora/mcp:** upgraded to 1.0.0-alpha.284
* **@lunora/runtime:** upgraded to 1.0.0-alpha.268

## @lunora/cli [1.0.0-alpha.465](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.464...@lunora/cli@1.0.0-alpha.465) (2026-10-31)

### Features

* **cli:** isolated per-PR preview deployments ([#1400](https://github.com/anolilab/lunora/issues/1400)) ([2d08947](https://github.com/anolilab/lunora/commit/2d089479c64ec240817ccfa95128159572664ecf))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.440

## @lunora/cli [1.0.0-alpha.464](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.463...@lunora/cli@1.0.0-alpha.464) (2026-10-31)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.280
* **@lunora/bindings:** upgraded to 1.0.0-alpha.146
* **@lunora/codegen:** upgraded to 1.0.0-alpha.384
* **@lunora/config:** upgraded to 1.0.0-alpha.439
* **@lunora/container:** upgraded to 1.0.0-alpha.104
* **@lunora/d1:** upgraded to 1.0.0-alpha.227
* **@lunora/errors:** upgraded to 1.0.0-alpha.81
* **@lunora/mcp:** upgraded to 1.0.0-alpha.283
* **@lunora/runtime:** upgraded to 1.0.0-alpha.267
* **@lunora/seed:** upgraded to 1.0.0-alpha.276
* **@lunora/testing:** upgraded to 1.0.0-alpha.325

## @lunora/cli [1.0.0-alpha.463](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.462...@lunora/cli@1.0.0-alpha.463) (2026-10-31)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.279
* **@lunora/codegen:** upgraded to 1.0.0-alpha.383
* **@lunora/config:** upgraded to 1.0.0-alpha.438
* **@lunora/d1:** upgraded to 1.0.0-alpha.226
* **@lunora/mcp:** upgraded to 1.0.0-alpha.282
* **@lunora/runtime:** upgraded to 1.0.0-alpha.266
* **@lunora/seed:** upgraded to 1.0.0-alpha.275
* **@lunora/testing:** upgraded to 1.0.0-alpha.324

## @lunora/cli [1.0.0-alpha.462](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.461...@lunora/cli@1.0.0-alpha.462) (2026-10-31)

### Performance Improvements

* **codegen:** defer queues, email agents, workflows and agents in lazy mode ([#1408](https://github.com/anolilab/lunora/issues/1408)) ([e11e8c2](https://github.com/anolilab/lunora/commit/e11e8c26302de22af4995f0905ca5648e8dc6f8e)), closes [#1166](https://github.com/anolilab/lunora/issues/1166)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.382
* **@lunora/config:** upgraded to 1.0.0-alpha.437
* **@lunora/mcp:** upgraded to 1.0.0-alpha.281
* **@lunora/runtime:** upgraded to 1.0.0-alpha.265
* **@lunora/seed:** upgraded to 1.0.0-alpha.274
* **@lunora/testing:** upgraded to 1.0.0-alpha.323

## @lunora/cli [1.0.0-alpha.461](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.460...@lunora/cli@1.0.0-alpha.461) (2026-10-31)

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
* **sql-store:** atomic .global() writes, statement deadlines, fewer round trips ([#1395](https://github.com/anolilab/lunora/issues/1395)) ([1d7524c](https://github.com/anolilab/lunora/commit/1d7524c8bc1a2b3b5bec345cfab861c4bd310f68))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.278
* **@lunora/bindings:** upgraded to 1.0.0-alpha.145
* **@lunora/codegen:** upgraded to 1.0.0-alpha.381
* **@lunora/config:** upgraded to 1.0.0-alpha.436
* **@lunora/container:** upgraded to 1.0.0-alpha.103
* **@lunora/d1:** upgraded to 1.0.0-alpha.225
* **@lunora/errors:** upgraded to 1.0.0-alpha.80
* **@lunora/mcp:** upgraded to 1.0.0-alpha.280
* **@lunora/runtime:** upgraded to 1.0.0-alpha.264
* **@lunora/seed:** upgraded to 1.0.0-alpha.273
* **@lunora/testing:** upgraded to 1.0.0-alpha.322

## @lunora/cli [1.0.0-alpha.460](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.459...@lunora/cli@1.0.0-alpha.460) (2026-10-31)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.435

## @lunora/cli [1.0.0-alpha.459](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.458...@lunora/cli@1.0.0-alpha.459) (2026-10-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.379
* **@lunora/config:** upgraded to 1.0.0-alpha.434
* **@lunora/mcp:** upgraded to 1.0.0-alpha.279
* **@lunora/runtime:** upgraded to 1.0.0-alpha.262

## @lunora/cli [1.0.0-alpha.458](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.457...@lunora/cli@1.0.0-alpha.458) (2026-10-30)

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

* **@lunora/codegen:** upgraded to 1.0.0-alpha.378
* **@lunora/config:** upgraded to 1.0.0-alpha.433
* **@lunora/d1:** upgraded to 1.0.0-alpha.224
* **@lunora/seed:** upgraded to 1.0.0-alpha.272
* **@lunora/testing:** upgraded to 1.0.0-alpha.321

## @lunora/cli [1.0.0-alpha.457](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.456...@lunora/cli@1.0.0-alpha.457) (2026-10-30)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.275
* **@lunora/codegen:** upgraded to 1.0.0-alpha.377
* **@lunora/config:** upgraded to 1.0.0-alpha.432
* **@lunora/d1:** upgraded to 1.0.0-alpha.223
* **@lunora/mcp:** upgraded to 1.0.0-alpha.278
* **@lunora/runtime:** upgraded to 1.0.0-alpha.259
* **@lunora/seed:** upgraded to 1.0.0-alpha.271
* **@lunora/testing:** upgraded to 1.0.0-alpha.320

## @lunora/cli [1.0.0-alpha.456](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.455...@lunora/cli@1.0.0-alpha.456) (2026-10-30)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.431
* **@lunora/mcp:** upgraded to 1.0.0-alpha.277
* **@lunora/runtime:** upgraded to 1.0.0-alpha.258

## @lunora/cli [1.0.0-alpha.455](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.454...@lunora/cli@1.0.0-alpha.455) (2026-10-30)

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
* **deps:** pin every wire dependent to the workspace version ([#1432](https://github.com/anolilab/lunora/issues/1432)) ([07eaf13](https://github.com/anolilab/lunora/commit/07eaf13f4f4e65319cbcf9089d5def29f431ead3))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.430
* **@lunora/mcp:** upgraded to 1.0.0-alpha.276
* **@lunora/seed:** upgraded to 1.0.0-alpha.270
* **@lunora/testing:** upgraded to 1.0.0-alpha.319

## @lunora/cli [1.0.0-alpha.454](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.453...@lunora/cli@1.0.0-alpha.454) (2026-10-30)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.272
* **@lunora/codegen:** upgraded to 1.0.0-alpha.374
* **@lunora/config:** upgraded to 1.0.0-alpha.429
* **@lunora/d1:** upgraded to 1.0.0-alpha.220
* **@lunora/mcp:** upgraded to 1.0.0-alpha.275
* **@lunora/runtime:** upgraded to 1.0.0-alpha.255
* **@lunora/seed:** upgraded to 1.0.0-alpha.269
* **@lunora/testing:** upgraded to 1.0.0-alpha.318

## @lunora/cli [1.0.0-alpha.453](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.452...@lunora/cli@1.0.0-alpha.453) (2026-10-29)

### Bug Fixes

* **registry:** scope presence rooms to the caller's tenant ([#1419](https://github.com/anolilab/lunora/issues/1419)) ([cb3a4f5](https://github.com/anolilab/lunora/commit/cb3a4f567aa9c06956a136d1d03968065dd574e2))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.271
* **@lunora/codegen:** upgraded to 1.0.0-alpha.373
* **@lunora/config:** upgraded to 1.0.0-alpha.428
* **@lunora/d1:** upgraded to 1.0.0-alpha.219
* **@lunora/mcp:** upgraded to 1.0.0-alpha.274
* **@lunora/runtime:** upgraded to 1.0.0-alpha.254
* **@lunora/seed:** upgraded to 1.0.0-alpha.268
* **@lunora/testing:** upgraded to 1.0.0-alpha.317

## @lunora/cli [1.0.0-alpha.452](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.451...@lunora/cli@1.0.0-alpha.452) (2026-10-29)

### Features

* **saas-ui,templates:** add the admin users and subscriptions views to the kit ([#1418](https://github.com/anolilab/lunora/issues/1418)) ([3159b3d](https://github.com/anolilab/lunora/commit/3159b3d6854c4997cdfe2c5f25f20cfaf428ae74))

## @lunora/cli [1.0.0-alpha.451](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.450...@lunora/cli@1.0.0-alpha.451) (2026-10-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.372
* **@lunora/config:** upgraded to 1.0.0-alpha.427

## @lunora/cli [1.0.0-alpha.450](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.449...@lunora/cli@1.0.0-alpha.450) (2026-10-29)

### Features

* **saas-ui,templates:** add the composed SaaS kit ([#761](https://github.com/anolilab/lunora/issues/761)) ([35f662d](https://github.com/anolilab/lunora/commit/35f662d24e5992e606a86f989f55bda210dfdd11))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.270
* **@lunora/bindings:** upgraded to 1.0.0-alpha.141
* **@lunora/codegen:** upgraded to 1.0.0-alpha.371
* **@lunora/config:** upgraded to 1.0.0-alpha.426
* **@lunora/d1:** upgraded to 1.0.0-alpha.218
* **@lunora/mcp:** upgraded to 1.0.0-alpha.273
* **@lunora/runtime:** upgraded to 1.0.0-alpha.253
* **@lunora/seed:** upgraded to 1.0.0-alpha.267
* **@lunora/testing:** upgraded to 1.0.0-alpha.316

## @lunora/cli [1.0.0-alpha.449](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.448...@lunora/cli@1.0.0-alpha.449) (2026-10-29)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.269
* **@lunora/codegen:** upgraded to 1.0.0-alpha.370
* **@lunora/config:** upgraded to 1.0.0-alpha.425
* **@lunora/d1:** upgraded to 1.0.0-alpha.217
* **@lunora/mcp:** upgraded to 1.0.0-alpha.272
* **@lunora/runtime:** upgraded to 1.0.0-alpha.252
* **@lunora/seed:** upgraded to 1.0.0-alpha.266
* **@lunora/testing:** upgraded to 1.0.0-alpha.315

## @lunora/cli [1.0.0-alpha.448](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.447...@lunora/cli@1.0.0-alpha.448) (2026-10-29)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.268
* **@lunora/codegen:** upgraded to 1.0.0-alpha.369
* **@lunora/config:** upgraded to 1.0.0-alpha.424
* **@lunora/d1:** upgraded to 1.0.0-alpha.216
* **@lunora/mcp:** upgraded to 1.0.0-alpha.271
* **@lunora/runtime:** upgraded to 1.0.0-alpha.251
* **@lunora/seed:** upgraded to 1.0.0-alpha.265
* **@lunora/testing:** upgraded to 1.0.0-alpha.314

## @lunora/cli [1.0.0-alpha.447](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.446...@lunora/cli@1.0.0-alpha.447) (2026-10-29)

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
* **@lunora/config:** upgraded to 1.0.0-alpha.423
* **@lunora/d1:** upgraded to 1.0.0-alpha.215

## @lunora/cli [1.0.0-alpha.446](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.445...@lunora/cli@1.0.0-alpha.446) (2026-10-28)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.267
* **@lunora/codegen:** upgraded to 1.0.0-alpha.367
* **@lunora/config:** upgraded to 1.0.0-alpha.422
* **@lunora/mcp:** upgraded to 1.0.0-alpha.270
* **@lunora/runtime:** upgraded to 1.0.0-alpha.250
* **@lunora/seed:** upgraded to 1.0.0-alpha.264
* **@lunora/testing:** upgraded to 1.0.0-alpha.313

## @lunora/cli [1.0.0-alpha.445](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.444...@lunora/cli@1.0.0-alpha.445) (2026-10-28)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.266
* **@lunora/codegen:** upgraded to 1.0.0-alpha.366
* **@lunora/config:** upgraded to 1.0.0-alpha.421
* **@lunora/mcp:** upgraded to 1.0.0-alpha.269
* **@lunora/runtime:** upgraded to 1.0.0-alpha.249
* **@lunora/seed:** upgraded to 1.0.0-alpha.263
* **@lunora/testing:** upgraded to 1.0.0-alpha.312

## @lunora/cli [1.0.0-alpha.444](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.443...@lunora/cli@1.0.0-alpha.444) (2026-10-28)

### ⚠ BREAKING CHANGES

* **hyperdrive:** `runMigrateToHyperdriveCommand` is now `runMigrateBackendCommand`
and requires a `direction`.
* **hyperdrive:** ImportShardResult and the global ImportResult gain a required
`replaced` count; `streamingImport` takes an `onConflict` argument.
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
* **hyperdrive:** wire the admin global plane, add replace imports and migrate hyperdrive-to-d1 ([#1360](https://github.com/anolilab/lunora/issues/1360)) ([f25b400](https://github.com/anolilab/lunora/commit/f25b400a13fbf76d19e5e587f4d20f00242a7ece)), closes [#1274](https://github.com/anolilab/lunora/issues/1274)

### Performance Improvements

* **errors:** keep catalog hints out of browser bundles ([#1366](https://github.com/anolilab/lunora/issues/1366)) ([7d1953f](https://github.com/anolilab/lunora/commit/7d1953f35ae8c04fd471913fa48467ce928fb493))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.265
* **@lunora/codegen:** upgraded to 1.0.0-alpha.365
* **@lunora/config:** upgraded to 1.0.0-alpha.420
* **@lunora/d1:** upgraded to 1.0.0-alpha.214
* **@lunora/mcp:** upgraded to 1.0.0-alpha.268
* **@lunora/runtime:** upgraded to 1.0.0-alpha.248
* **@lunora/seed:** upgraded to 1.0.0-alpha.262
* **@lunora/testing:** upgraded to 1.0.0-alpha.311

## @lunora/cli [1.0.0-alpha.443](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.442...@lunora/cli@1.0.0-alpha.443) (2026-10-27)

### Miscellaneous Chores

* **deps:** link @lunora/wire from the workspace again ([#1379](https://github.com/anolilab/lunora/issues/1379)) ([2de853f](https://github.com/anolilab/lunora/commit/2de853f620e92153da77c2fda4419c7355b92c42))
* **registry:** generate vendored ratelimit copies from the registry item ([#1357](https://github.com/anolilab/lunora/issues/1357)) ([5a9b159](https://github.com/anolilab/lunora/commit/5a9b15944a0f627e1a1c5d13b48f5bac083f4ca1)), closes [#1274](https://github.com/anolilab/lunora/issues/1274)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.263
* **@lunora/codegen:** upgraded to 1.0.0-alpha.364
* **@lunora/config:** upgraded to 1.0.0-alpha.419
* **@lunora/d1:** upgraded to 1.0.0-alpha.213
* **@lunora/mcp:** upgraded to 1.0.0-alpha.267
* **@lunora/runtime:** upgraded to 1.0.0-alpha.246
* **@lunora/seed:** upgraded to 1.0.0-alpha.261
* **@lunora/testing:** upgraded to 1.0.0-alpha.310

## @lunora/cli [1.0.0-alpha.442](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.441...@lunora/cli@1.0.0-alpha.442) (2026-10-27)

### Bug Fixes

* **server:** reject nested-path index fields with a coded error ([#1364](https://github.com/anolilab/lunora/issues/1364)) ([b2c3be9](https://github.com/anolilab/lunora/commit/b2c3be9f456208e1aa514bff1d1baf38f2371e54))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.262
* **@lunora/bindings:** upgraded to 1.0.0-alpha.137
* **@lunora/codegen:** upgraded to 1.0.0-alpha.363
* **@lunora/config:** upgraded to 1.0.0-alpha.418
* **@lunora/container:** upgraded to 1.0.0-alpha.94
* **@lunora/d1:** upgraded to 1.0.0-alpha.212
* **@lunora/errors:** upgraded to 1.0.0-alpha.73
* **@lunora/mcp:** upgraded to 1.0.0-alpha.266
* **@lunora/runtime:** upgraded to 1.0.0-alpha.245
* **@lunora/seed:** upgraded to 1.0.0-alpha.260
* **@lunora/testing:** upgraded to 1.0.0-alpha.309

## @lunora/cli [1.0.0-alpha.441](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.440...@lunora/cli@1.0.0-alpha.441) (2026-10-27)

### Features

* first-class external auth (Clerk, WorkOS, any OIDC JWT) ([#1356](https://github.com/anolilab/lunora/issues/1356)) ([8833879](https://github.com/anolilab/lunora/commit/883387960f8352f70d07edfa3e0c0c5d560ef7bc))

### Performance Improvements

* **config:** compress studio assets the dev hosts serve ([#1368](https://github.com/anolilab/lunora/issues/1368)) ([b978a84](https://github.com/anolilab/lunora/commit/b978a844e4df769d8c04f63b2b216eb2dea79fec))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.417

## @lunora/cli [1.0.0-alpha.440](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.439...@lunora/cli@1.0.0-alpha.440) (2026-10-27)

### Features

* **server:** require the table for ctx.db by-id reads and writes ([#1344](https://github.com/anolilab/lunora/issues/1344)) ([97244c5](https://github.com/anolilab/lunora/commit/97244c5eae27fb0c9ab19a71e7e0b50b02b13782))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.416

## @lunora/cli [1.0.0-alpha.439](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.438...@lunora/cli@1.0.0-alpha.439) (2026-10-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.361
* **@lunora/config:** upgraded to 1.0.0-alpha.415
* **@lunora/seed:** upgraded to 1.0.0-alpha.259
* **@lunora/testing:** upgraded to 1.0.0-alpha.307
* **@visulima/cerebro:** 3.1.2 → 4.0.1
* **@visulima/fs:** 6.0.29 → 7.0.0
* **@visulima/pail:** 5.0.0 → 6.0.0
* **@visulima/path:** 4.0.0 → 5.0.0
* **@visulima/tui:** 4.0.29 → 5.0.0
* **@visulima/tui-kit:** 1.0.32 → 1.0.34

## @lunora/cli [1.0.0-alpha.438](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.437...@lunora/cli@1.0.0-alpha.438) (2026-10-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.360
* **@lunora/config:** upgraded to 1.0.0-alpha.414

## @lunora/cli [1.0.0-alpha.437](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.436...@lunora/cli@1.0.0-alpha.437) (2026-10-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.359
* **@lunora/config:** upgraded to 1.0.0-alpha.413

## @lunora/cli [1.0.0-alpha.436](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.435...@lunora/cli@1.0.0-alpha.436) (2026-10-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.260
* **@lunora/bindings:** upgraded to 1.0.0-alpha.136
* **@lunora/codegen:** upgraded to 1.0.0-alpha.358
* **@lunora/config:** upgraded to 1.0.0-alpha.412
* **@lunora/container:** upgraded to 1.0.0-alpha.93
* **@lunora/d1:** upgraded to 1.0.0-alpha.210
* **@lunora/errors:** upgraded to 1.0.0-alpha.72
* **@lunora/mcp:** upgraded to 1.0.0-alpha.265
* **@lunora/runtime:** upgraded to 1.0.0-alpha.242
* **@lunora/seed:** upgraded to 1.0.0-alpha.258
* **@lunora/testing:** upgraded to 1.0.0-alpha.306

## @lunora/cli [1.0.0-alpha.435](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.434...@lunora/cli@1.0.0-alpha.435) (2026-10-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.357
* **@lunora/config:** upgraded to 1.0.0-alpha.411

## @lunora/cli [1.0.0-alpha.434](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.433...@lunora/cli@1.0.0-alpha.434) (2026-10-26)

### Features

* **server:** require the table in ctx.db.get(table, id) ([#1342](https://github.com/anolilab/lunora/issues/1342)) ([92cca06](https://github.com/anolilab/lunora/commit/92cca0604d33fc93db2ad49530572e8b99508f3b))

### Performance Improvements

* **cli:** cut codegen and ts-morph from the startup path ([#1338](https://github.com/anolilab/lunora/issues/1338)) ([c4d6061](https://github.com/anolilab/lunora/commit/c4d60616455fa86a6d668e247f6223774f352db5))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.410

## @lunora/cli [1.0.0-alpha.433](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.432...@lunora/cli@1.0.0-alpha.433) (2026-10-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.258
* **@lunora/codegen:** upgraded to 1.0.0-alpha.355
* **@lunora/config:** upgraded to 1.0.0-alpha.409
* **@lunora/d1:** upgraded to 1.0.0-alpha.208
* **@lunora/mcp:** upgraded to 1.0.0-alpha.264
* **@lunora/runtime:** upgraded to 1.0.0-alpha.240
* **@lunora/seed:** upgraded to 1.0.0-alpha.257
* **@lunora/testing:** upgraded to 1.0.0-alpha.304

## @lunora/cli [1.0.0-alpha.432](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.431...@lunora/cli@1.0.0-alpha.432) (2026-10-26)

### Bug Fixes

* **seed:** validator bounds, unique indexes and dangling FKs ([#1284](https://github.com/anolilab/lunora/issues/1284)) ([8ede8ab](https://github.com/anolilab/lunora/commit/8ede8abc2e7434bc71443ad95388315ff4ec7dee))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.354
* **@lunora/config:** upgraded to 1.0.0-alpha.408
* **@lunora/seed:** upgraded to 1.0.0-alpha.256
* **@lunora/testing:** upgraded to 1.0.0-alpha.303

## @lunora/cli [1.0.0-alpha.431](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.430...@lunora/cli@1.0.0-alpha.431) (2026-10-26)

### Features

* **studio:** import a CSV file into a table ([#1321](https://github.com/anolilab/lunora/issues/1321)) ([360930a](https://github.com/anolilab/lunora/commit/360930a9edc00a56f90c5cdf6a9d3218e428aeea))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.257
* **@lunora/bindings:** upgraded to 1.0.0-alpha.135
* **@lunora/codegen:** upgraded to 1.0.0-alpha.353
* **@lunora/config:** upgraded to 1.0.0-alpha.407
* **@lunora/container:** upgraded to 1.0.0-alpha.92
* **@lunora/d1:** upgraded to 1.0.0-alpha.207
* **@lunora/errors:** upgraded to 1.0.0-alpha.71
* **@lunora/mcp:** upgraded to 1.0.0-alpha.263
* **@lunora/runtime:** upgraded to 1.0.0-alpha.239
* **@lunora/seed:** upgraded to 1.0.0-alpha.255
* **@lunora/testing:** upgraded to 1.0.0-alpha.302

## @lunora/cli [1.0.0-alpha.430](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.429...@lunora/cli@1.0.0-alpha.430) (2026-10-25)

### Bug Fixes

* **config:** celld audit fixes ([#1283](https://github.com/anolilab/lunora/issues/1283)) ([6fd7854](https://github.com/anolilab/lunora/commit/6fd78547928d41d3569ba71cf94683dac7f49b94))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.256
* **@lunora/bindings:** upgraded to 1.0.0-alpha.134
* **@lunora/codegen:** upgraded to 1.0.0-alpha.352
* **@lunora/config:** upgraded to 1.0.0-alpha.406
* **@lunora/d1:** upgraded to 1.0.0-alpha.206
* **@lunora/mcp:** upgraded to 1.0.0-alpha.262
* **@lunora/runtime:** upgraded to 1.0.0-alpha.238
* **@lunora/seed:** upgraded to 1.0.0-alpha.254
* **@lunora/testing:** upgraded to 1.0.0-alpha.301

## @lunora/cli [1.0.0-alpha.429](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.428...@lunora/cli@1.0.0-alpha.429) (2026-10-25)

### Bug Fixes

* **cli:** type the codegen-watch fs mock so lint passes ([#1335](https://github.com/anolilab/lunora/issues/1335)) ([f6be37c](https://github.com/anolilab/lunora/commit/f6be37cc4a23d5d995cd9f11c5ae09e3e41dd260))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.405
* **@lunora/mcp:** upgraded to 1.0.0-alpha.261
* **@lunora/runtime:** upgraded to 1.0.0-alpha.237

## @lunora/cli [1.0.0-alpha.428](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.427...@lunora/cli@1.0.0-alpha.428) (2026-10-25)

### Bug Fixes

* bug, security and perf fixes from the 2026-10-19 audit ([#1272](https://github.com/anolilab/lunora/issues/1272)) ([7f9d455](https://github.com/anolilab/lunora/commit/7f9d455405fc23686ee253a404b7e231dc5bb702))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.255
* **@lunora/bindings:** upgraded to 1.0.0-alpha.133
* **@lunora/codegen:** upgraded to 1.0.0-alpha.351
* **@lunora/config:** upgraded to 1.0.0-alpha.404
* **@lunora/container:** upgraded to 1.0.0-alpha.91
* **@lunora/d1:** upgraded to 1.0.0-alpha.205
* **@lunora/errors:** upgraded to 1.0.0-alpha.70
* **@lunora/mcp:** upgraded to 1.0.0-alpha.260
* **@lunora/runtime:** upgraded to 1.0.0-alpha.236
* **@lunora/seed:** upgraded to 1.0.0-alpha.253
* **@lunora/testing:** upgraded to 1.0.0-alpha.300

## @lunora/cli [1.0.0-alpha.427](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.426...@lunora/cli@1.0.0-alpha.427) (2026-10-24)

### Features

* **mcp:** serve each app function as an MCP tool, with progress for streams ([#1315](https://github.com/anolilab/lunora/issues/1315)) ([5202bfb](https://github.com/anolilab/lunora/commit/5202bfb2f4508d7e03f64cd96e0edd20aa58dab5))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.254
* **@lunora/bindings:** upgraded to 1.0.0-alpha.132
* **@lunora/codegen:** upgraded to 1.0.0-alpha.350
* **@lunora/config:** upgraded to 1.0.0-alpha.403
* **@lunora/container:** upgraded to 1.0.0-alpha.90
* **@lunora/d1:** upgraded to 1.0.0-alpha.204
* **@lunora/errors:** upgraded to 1.0.0-alpha.69
* **@lunora/mcp:** upgraded to 1.0.0-alpha.259
* **@lunora/runtime:** upgraded to 1.0.0-alpha.235
* **@lunora/seed:** upgraded to 1.0.0-alpha.252
* **@lunora/testing:** upgraded to 1.0.0-alpha.299

## @lunora/cli [1.0.0-alpha.426](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.425...@lunora/cli@1.0.0-alpha.426) (2026-10-23)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.402

## @lunora/cli [1.0.0-alpha.425](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.424...@lunora/cli@1.0.0-alpha.425) (2026-10-23)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.253
* **@lunora/codegen:** upgraded to 1.0.0-alpha.349
* **@lunora/config:** upgraded to 1.0.0-alpha.401
* **@lunora/d1:** upgraded to 1.0.0-alpha.203
* **@lunora/mcp:** upgraded to 1.0.0-alpha.258
* **@lunora/runtime:** upgraded to 1.0.0-alpha.234
* **@lunora/seed:** upgraded to 1.0.0-alpha.251
* **@lunora/testing:** upgraded to 1.0.0-alpha.298

## @lunora/cli [1.0.0-alpha.424](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.423...@lunora/cli@1.0.0-alpha.424) (2026-10-23)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.252
* **@lunora/codegen:** upgraded to 1.0.0-alpha.348
* **@lunora/config:** upgraded to 1.0.0-alpha.400
* **@lunora/mcp:** upgraded to 1.0.0-alpha.257
* **@lunora/runtime:** upgraded to 1.0.0-alpha.233
* **@lunora/seed:** upgraded to 1.0.0-alpha.250
* **@lunora/testing:** upgraded to 1.0.0-alpha.297

## @lunora/cli [1.0.0-alpha.423](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.422...@lunora/cli@1.0.0-alpha.423) (2026-10-22)

### Performance Improvements

* **cli:** reuse the codegen project across watch runs ([#1300](https://github.com/anolilab/lunora/issues/1300)) ([9a1e612](https://github.com/anolilab/lunora/commit/9a1e612b1b6de6c7834d4a5a3fdfc327d197cf50))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.251
* **@lunora/codegen:** upgraded to 1.0.0-alpha.347
* **@lunora/config:** upgraded to 1.0.0-alpha.399
* **@lunora/d1:** upgraded to 1.0.0-alpha.202
* **@lunora/mcp:** upgraded to 1.0.0-alpha.256
* **@lunora/runtime:** upgraded to 1.0.0-alpha.232
* **@lunora/seed:** upgraded to 1.0.0-alpha.249
* **@lunora/testing:** upgraded to 1.0.0-alpha.296

## @lunora/cli [1.0.0-alpha.422](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.421...@lunora/cli@1.0.0-alpha.422) (2026-10-22)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.398

## @lunora/cli [1.0.0-alpha.421](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.420...@lunora/cli@1.0.0-alpha.421) (2026-10-22)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.345
* **@lunora/config:** upgraded to 1.0.0-alpha.397

## @lunora/cli [1.0.0-alpha.420](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.419...@lunora/cli@1.0.0-alpha.420) (2026-10-22)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.344
* **@lunora/config:** upgraded to 1.0.0-alpha.396

## @lunora/cli [1.0.0-alpha.419](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.418...@lunora/cli@1.0.0-alpha.419) (2026-10-22)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.395

## @lunora/cli [1.0.0-alpha.418](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.417...@lunora/cli@1.0.0-alpha.418) (2026-10-22)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.249
* **@lunora/bindings:** upgraded to 1.0.0-alpha.131
* **@lunora/codegen:** upgraded to 1.0.0-alpha.343
* **@lunora/config:** upgraded to 1.0.0-alpha.394
* **@lunora/d1:** upgraded to 1.0.0-alpha.200
* **@lunora/mcp:** upgraded to 1.0.0-alpha.255
* **@lunora/runtime:** upgraded to 1.0.0-alpha.230
* **@lunora/seed:** upgraded to 1.0.0-alpha.247
* **@lunora/testing:** upgraded to 1.0.0-alpha.294

## @lunora/cli [1.0.0-alpha.417](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.416...@lunora/cli@1.0.0-alpha.417) (2026-10-22)

### Features

* **vite:** write the server bundle's metafile for lunora build ([#1290](https://github.com/anolilab/lunora/issues/1290)) ([9f88e40](https://github.com/anolilab/lunora/commit/9f88e407777daaecec07363ddf733219327c7b73))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.393

## @lunora/cli [1.0.0-alpha.416](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.415...@lunora/cli@1.0.0-alpha.416) (2026-10-21)

### Features

* **cli:** run the vite or rsbuild build before lunora build ([#1289](https://github.com/anolilab/lunora/issues/1289)) ([5a93210](https://github.com/anolilab/lunora/commit/5a9321020df6c55a50805745177e903fa90a4570))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.392

## @lunora/cli [1.0.0-alpha.415](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.414...@lunora/cli@1.0.0-alpha.415) (2026-10-20)

### Bug Fixes

* **client:** read body-less SSE stream responses via text() ([#1285](https://github.com/anolilab/lunora/issues/1285)) ([dc4979b](https://github.com/anolilab/lunora/commit/dc4979b52d3ea0290618955b2562b88ec81a5609))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.247
* **@lunora/bindings:** upgraded to 1.0.0-alpha.130
* **@lunora/codegen:** upgraded to 1.0.0-alpha.340
* **@lunora/config:** upgraded to 1.0.0-alpha.391
* **@lunora/container:** upgraded to 1.0.0-alpha.89
* **@lunora/d1:** upgraded to 1.0.0-alpha.198
* **@lunora/errors:** upgraded to 1.0.0-alpha.68
* **@lunora/mcp:** upgraded to 1.0.0-alpha.254
* **@lunora/runtime:** upgraded to 1.0.0-alpha.228
* **@lunora/seed:** upgraded to 1.0.0-alpha.246
* **@lunora/testing:** upgraded to 1.0.0-alpha.291

## @lunora/cli [1.0.0-alpha.414](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.413...@lunora/cli@1.0.0-alpha.414) (2026-10-20)

### Bug Fixes

* **auth-ui,templates,cli:** captcha reset, resend cooldown, single app definition, open-shard deploy gate ([#1278](https://github.com/anolilab/lunora/issues/1278)) ([8718fe1](https://github.com/anolilab/lunora/commit/8718fe12223aa635a7d332210e8fb344014b19f9))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.246
* **@lunora/codegen:** upgraded to 1.0.0-alpha.339
* **@lunora/config:** upgraded to 1.0.0-alpha.390
* **@lunora/mcp:** upgraded to 1.0.0-alpha.253

## @lunora/cli [1.0.0-alpha.413](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.412...@lunora/cli@1.0.0-alpha.413) (2026-10-20)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.389
* **@lunora/mcp:** upgraded to 1.0.0-alpha.252

## @lunora/cli [1.0.0-alpha.412](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.411...@lunora/cli@1.0.0-alpha.412) (2026-10-20)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.245
* **@lunora/bindings:** upgraded to 1.0.0-alpha.129
* **@lunora/codegen:** upgraded to 1.0.0-alpha.338
* **@lunora/config:** upgraded to 1.0.0-alpha.388
* **@lunora/d1:** upgraded to 1.0.0-alpha.197
* **@lunora/mcp:** upgraded to 1.0.0-alpha.251
* **@lunora/runtime:** upgraded to 1.0.0-alpha.227
* **@lunora/seed:** upgraded to 1.0.0-alpha.245
* **@lunora/testing:** upgraded to 1.0.0-alpha.290

## @lunora/cli [1.0.0-alpha.411](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.410...@lunora/cli@1.0.0-alpha.411) (2026-10-20)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.244
* **@lunora/codegen:** upgraded to 1.0.0-alpha.337
* **@lunora/config:** upgraded to 1.0.0-alpha.387
* **@lunora/container:** upgraded to 1.0.0-alpha.88
* **@lunora/d1:** upgraded to 1.0.0-alpha.196
* **@lunora/mcp:** upgraded to 1.0.0-alpha.250
* **@lunora/runtime:** upgraded to 1.0.0-alpha.226
* **@lunora/seed:** upgraded to 1.0.0-alpha.244
* **@lunora/testing:** upgraded to 1.0.0-alpha.289
* **@lunora/wire:** upgraded to 1.0.0-alpha.2

## @lunora/cli [1.0.0-alpha.410](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.409...@lunora/cli@1.0.0-alpha.410) (2026-10-20)

### Features

* **agent:** human-supplied secrets, sensitive-argument masking and usage metering ([#1251](https://github.com/anolilab/lunora/issues/1251)) ([85cb84b](https://github.com/anolilab/lunora/commit/85cb84b8afb23d7c3654d640eb2a5cd2492074df))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.243
* **@lunora/bindings:** upgraded to 1.0.0-alpha.128
* **@lunora/codegen:** upgraded to 1.0.0-alpha.336
* **@lunora/config:** upgraded to 1.0.0-alpha.386
* **@lunora/container:** upgraded to 1.0.0-alpha.87
* **@lunora/d1:** upgraded to 1.0.0-alpha.195
* **@lunora/errors:** upgraded to 1.0.0-alpha.67
* **@lunora/mcp:** upgraded to 1.0.0-alpha.249
* **@lunora/runtime:** upgraded to 1.0.0-alpha.225
* **@lunora/seed:** upgraded to 1.0.0-alpha.243
* **@lunora/testing:** upgraded to 1.0.0-alpha.288

## @lunora/cli [1.0.0-alpha.409](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.408...@lunora/cli@1.0.0-alpha.409) (2026-10-20)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.242
* **@lunora/bindings:** upgraded to 1.0.0-alpha.127
* **@lunora/codegen:** upgraded to 1.0.0-alpha.335
* **@lunora/config:** upgraded to 1.0.0-alpha.385
* **@lunora/container:** upgraded to 1.0.0-alpha.86
* **@lunora/d1:** upgraded to 1.0.0-alpha.194
* **@lunora/errors:** upgraded to 1.0.0-alpha.66
* **@lunora/mcp:** upgraded to 1.0.0-alpha.248
* **@lunora/runtime:** upgraded to 1.0.0-alpha.224
* **@lunora/seed:** upgraded to 1.0.0-alpha.242
* **@lunora/testing:** upgraded to 1.0.0-alpha.287

## @lunora/cli [1.0.0-alpha.408](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.407...@lunora/cli@1.0.0-alpha.408) (2026-10-20)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.384
* **@lunora/mcp:** upgraded to 1.0.0-alpha.247
* **@lunora/runtime:** upgraded to 1.0.0-alpha.223

## @lunora/cli [1.0.0-alpha.407](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.406...@lunora/cli@1.0.0-alpha.407) (2026-10-19)

### Features

* **errors:** add operator-only internal context and client-visible why ([#1260](https://github.com/anolilab/lunora/issues/1260)) ([0b5a07b](https://github.com/anolilab/lunora/commit/0b5a07b31729b5063ccabdc1e81efbbbab13be13))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.241
* **@lunora/bindings:** upgraded to 1.0.0-alpha.126
* **@lunora/codegen:** upgraded to 1.0.0-alpha.334
* **@lunora/config:** upgraded to 1.0.0-alpha.383
* **@lunora/container:** upgraded to 1.0.0-alpha.85
* **@lunora/d1:** upgraded to 1.0.0-alpha.193
* **@lunora/errors:** upgraded to 1.0.0-alpha.65
* **@lunora/mcp:** upgraded to 1.0.0-alpha.246
* **@lunora/runtime:** upgraded to 1.0.0-alpha.222
* **@lunora/seed:** upgraded to 1.0.0-alpha.241
* **@lunora/testing:** upgraded to 1.0.0-alpha.286

## @lunora/cli [1.0.0-alpha.406](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.405...@lunora/cli@1.0.0-alpha.406) (2026-10-19)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.240
* **@lunora/bindings:** upgraded to 1.0.0-alpha.125
* **@lunora/codegen:** upgraded to 1.0.0-alpha.333
* **@lunora/config:** upgraded to 1.0.0-alpha.382
* **@lunora/container:** upgraded to 1.0.0-alpha.84
* **@lunora/d1:** upgraded to 1.0.0-alpha.192
* **@lunora/errors:** upgraded to 1.0.0-alpha.64
* **@lunora/mcp:** upgraded to 1.0.0-alpha.245
* **@lunora/runtime:** upgraded to 1.0.0-alpha.221
* **@lunora/seed:** upgraded to 1.0.0-alpha.240
* **@lunora/testing:** upgraded to 1.0.0-alpha.285

## @lunora/cli [1.0.0-alpha.405](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.404...@lunora/cli@1.0.0-alpha.405) (2026-10-19)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.239
* **@lunora/codegen:** upgraded to 1.0.0-alpha.331
* **@lunora/config:** upgraded to 1.0.0-alpha.381

## @lunora/cli [1.0.0-alpha.404](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.403...@lunora/cli@1.0.0-alpha.404) (2026-10-19)

### Features

* **live:** typed live topics with declared names, keys and payloads ([#1267](https://github.com/anolilab/lunora/issues/1267)) ([507658e](https://github.com/anolilab/lunora/commit/507658e10fe346d9f213c61e01450e6ca75b92ef))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.238
* **@lunora/bindings:** upgraded to 1.0.0-alpha.124
* **@lunora/codegen:** upgraded to 1.0.0-alpha.330
* **@lunora/config:** upgraded to 1.0.0-alpha.380
* **@lunora/container:** upgraded to 1.0.0-alpha.83
* **@lunora/d1:** upgraded to 1.0.0-alpha.191
* **@lunora/errors:** upgraded to 1.0.0-alpha.63
* **@lunora/mcp:** upgraded to 1.0.0-alpha.244
* **@lunora/runtime:** upgraded to 1.0.0-alpha.220
* **@lunora/seed:** upgraded to 1.0.0-alpha.239
* **@lunora/testing:** upgraded to 1.0.0-alpha.284

## @lunora/cli [1.0.0-alpha.403](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.402...@lunora/cli@1.0.0-alpha.403) (2026-10-19)

### Features

* **cli:** add a cloudflare cost audit skill and a cron cadence lint ([#1269](https://github.com/anolilab/lunora/issues/1269)) ([365571a](https://github.com/anolilab/lunora/commit/365571a2c39e366e3ba9826ce5656ff1526d8015))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.237
* **@lunora/codegen:** upgraded to 1.0.0-alpha.329
* **@lunora/config:** upgraded to 1.0.0-alpha.379

## @lunora/cli [1.0.0-alpha.402](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.401...@lunora/cli@1.0.0-alpha.402) (2026-10-19)

### Features

* **cli:** smoke-load lazy modules before deploy ([#1257](https://github.com/anolilab/lunora/issues/1257)) ([b758e17](https://github.com/anolilab/lunora/commit/b758e17a3e4fbae34f6830d1b4eee09d56e77b4e))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.328
* **@lunora/config:** upgraded to 1.0.0-alpha.378

## @lunora/cli [1.0.0-alpha.401](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.400...@lunora/cli@1.0.0-alpha.401) (2026-10-18)

### Features

* **client:** share one live stream connection and add live topic bindings ([#1252](https://github.com/anolilab/lunora/issues/1252)) ([d108d5a](https://github.com/anolilab/lunora/commit/d108d5af5fa7f8dc099d7a30c42deeeb956fdebe))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.236
* **@lunora/codegen:** upgraded to 1.0.0-alpha.327
* **@lunora/config:** upgraded to 1.0.0-alpha.377
* **@lunora/mcp:** upgraded to 1.0.0-alpha.243
* **@lunora/seed:** upgraded to 1.0.0-alpha.238
* **@lunora/testing:** upgraded to 1.0.0-alpha.283

## @lunora/cli [1.0.0-alpha.400](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.399...@lunora/cli@1.0.0-alpha.400) (2026-10-18)

### Features

* **cli:** provision KV and Hyperdrive bindings, and serve Hyperdrive from PGlite in dev ([#1242](https://github.com/anolilab/lunora/issues/1242)) ([1b38891](https://github.com/anolilab/lunora/commit/1b388917c15564a88693f41d204d458bfaf0d1b0))
* **codegen:** load procedure modules on demand ([#1236](https://github.com/anolilab/lunora/issues/1236)) ([655247d](https://github.com/anolilab/lunora/commit/655247d2c806433e656aec35ec69e2fa5133071c))
* **config:** write the Artifacts binding and leave it out when logged out ([#1243](https://github.com/anolilab/lunora/issues/1243)) ([5e7f80f](https://github.com/anolilab/lunora/commit/5e7f80fb9b3f28868606455d9f48a05000e45162))

### Bug Fixes

* **codegen:** address review of the lazy function registry ([#1236](https://github.com/anolilab/lunora/issues/1236)) ([#1239](https://github.com/anolilab/lunora/issues/1239)) ([424449a](https://github.com/anolilab/lunora/commit/424449a14263e4714fb19185c323cbb3892ac901))

## @lunora/cli [1.0.0-alpha.399](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.398...@lunora/cli@1.0.0-alpha.399) (2026-10-16)

### Bug Fixes

* **ratelimit:** expire durable rate-limit rows past their retention ([#1225](https://github.com/anolilab/lunora/issues/1225)) ([eedbf40](https://github.com/anolilab/lunora/commit/eedbf4059d6a3842f7a246a0e7337c919fa2c209)), closes [#1227](https://github.com/anolilab/lunora/issues/1227)

### Performance Improvements

* **cli:** load commands on demand and keep ts-morph off the light import path ([#1224](https://github.com/anolilab/lunora/issues/1224)) ([695a17d](https://github.com/anolilab/lunora/commit/695a17d5255c650ff20d8618ff92d06ee729de9a))

## @lunora/cli [1.0.0-alpha.398](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.397...@lunora/cli@1.0.0-alpha.398) (2026-10-15)

### Performance Improvements

* **wire:** publish the wire codec once instead of inlining it into every package ([#1198](https://github.com/anolilab/lunora/issues/1198)) ([7020e2c](https://github.com/anolilab/lunora/commit/7020e2cec53c3e5c0f28ab8e569b33ee0ae3a55b))


### Dependencies

* **@lunora/mcp:** upgraded to 1.0.0-alpha.242

## @lunora/cli [1.0.0-alpha.397](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.396...@lunora/cli@1.0.0-alpha.397) (2026-10-15)


### Dependencies

* **@lunora/mcp:** upgraded to 1.0.0-alpha.241

## @lunora/cli [1.0.0-alpha.396](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.395...@lunora/cli@1.0.0-alpha.396) (2026-10-15)

### Performance Improvements

* **cli:** memoise discovery and push secrets in one call ([#1196](https://github.com/anolilab/lunora/issues/1196)) ([94925fc](https://github.com/anolilab/lunora/commit/94925fcdb86d6f8c13c3208e4b2903e6102e20b2))


### Dependencies

* **@lunora/mcp:** upgraded to 1.0.0-alpha.240

## @lunora/cli [1.0.0-alpha.395](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.394...@lunora/cli@1.0.0-alpha.395) (2026-10-14)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.349
* **@lunora/mcp:** upgraded to 1.0.0-alpha.239

## @lunora/cli [1.0.0-alpha.394](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.393...@lunora/cli@1.0.0-alpha.394) (2026-10-14)

### Bug Fixes

* **cli:** report bound paid products as info, not a warning nobody can clear ([#1162](https://github.com/anolilab/lunora/issues/1162)) ([d4bd390](https://github.com/anolilab/lunora/commit/d4bd3902fc2657ff4ad4eb4e91ffe71bfd8b227e))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.214
* **@lunora/bindings:** upgraded to 1.0.0-alpha.111
* **@lunora/codegen:** upgraded to 1.0.0-alpha.300
* **@lunora/config:** upgraded to 1.0.0-alpha.348
* **@lunora/d1:** upgraded to 1.0.0-alpha.178
* **@lunora/mcp:** upgraded to 1.0.0-alpha.238
* **@lunora/runtime:** upgraded to 1.0.0-alpha.198
* **@lunora/seed:** upgraded to 1.0.0-alpha.217
* **@lunora/testing:** upgraded to 1.0.0-alpha.262

## @lunora/cli [1.0.0-alpha.393](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.392...@lunora/cli@1.0.0-alpha.393) (2026-10-14)

### Features

* **registry:** pause the app on a usage alert; warn on unguarded paid products ([#1152](https://github.com/anolilab/lunora/issues/1152)) ([df4acf4](https://github.com/anolilab/lunora/commit/df4acf4617f448d9c51b2bf27540f4ed78af8b6e))

## @lunora/cli [1.0.0-alpha.392](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.391...@lunora/cli@1.0.0-alpha.392) (2026-10-14)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.212
* **@lunora/bindings:** upgraded to 1.0.0-alpha.109
* **@lunora/codegen:** upgraded to 1.0.0-alpha.298
* **@lunora/config:** upgraded to 1.0.0-alpha.346
* **@lunora/d1:** upgraded to 1.0.0-alpha.176
* **@lunora/mcp:** upgraded to 1.0.0-alpha.236
* **@lunora/runtime:** upgraded to 1.0.0-alpha.196
* **@lunora/seed:** upgraded to 1.0.0-alpha.215
* **@lunora/testing:** upgraded to 1.0.0-alpha.260

## @lunora/cli [1.0.0-alpha.391](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.390...@lunora/cli@1.0.0-alpha.391) (2026-10-14)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.345
* **@lunora/d1:** upgraded to 1.0.0-alpha.175
* **@lunora/mcp:** upgraded to 1.0.0-alpha.235
* **@lunora/runtime:** upgraded to 1.0.0-alpha.195

## @lunora/cli [1.0.0-alpha.390](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.389...@lunora/cli@1.0.0-alpha.390) (2026-10-14)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.211
* **@lunora/bindings:** upgraded to 1.0.0-alpha.108
* **@lunora/codegen:** upgraded to 1.0.0-alpha.297
* **@lunora/config:** upgraded to 1.0.0-alpha.344
* **@lunora/container:** upgraded to 1.0.0-alpha.74
* **@lunora/d1:** upgraded to 1.0.0-alpha.174
* **@lunora/errors:** upgraded to 1.0.0-alpha.54
* **@lunora/mcp:** upgraded to 1.0.0-alpha.234
* **@lunora/runtime:** upgraded to 1.0.0-alpha.194
* **@lunora/seed:** upgraded to 1.0.0-alpha.214
* **@lunora/testing:** upgraded to 1.0.0-alpha.259

## @lunora/cli [1.0.0-alpha.389](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.388...@lunora/cli@1.0.0-alpha.389) (2026-10-13)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.210
* **@lunora/bindings:** upgraded to 1.0.0-alpha.107
* **@lunora/codegen:** upgraded to 1.0.0-alpha.296
* **@lunora/config:** upgraded to 1.0.0-alpha.343
* **@lunora/d1:** upgraded to 1.0.0-alpha.173
* **@lunora/mcp:** upgraded to 1.0.0-alpha.233
* **@lunora/runtime:** upgraded to 1.0.0-alpha.193
* **@lunora/seed:** upgraded to 1.0.0-alpha.213
* **@lunora/testing:** upgraded to 1.0.0-alpha.258

## @lunora/cli [1.0.0-alpha.388](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.387...@lunora/cli@1.0.0-alpha.388) (2026-10-13)

### Features

* **codegen:** warn on vector dimensions outside Vectorize's 32-1536 range ([#1145](https://github.com/anolilab/lunora/issues/1145)) ([31fc527](https://github.com/anolilab/lunora/commit/31fc52741a99e7daa0224f3121affdf4d284cb1f))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.295
* **@lunora/config:** upgraded to 1.0.0-alpha.342

## @lunora/cli [1.0.0-alpha.387](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.386...@lunora/cli@1.0.0-alpha.387) (2026-10-12)

### Features

* **cli:** add lunora doctor --fix and --dry-run ([#1137](https://github.com/anolilab/lunora/issues/1137)) ([5f1b8a5](https://github.com/anolilab/lunora/commit/5f1b8a5f7e185436336aad31758773fdae41a229))

## @lunora/cli [1.0.0-alpha.386](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.385...@lunora/cli@1.0.0-alpha.386) (2026-10-12)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.209
* **@lunora/bindings:** upgraded to 1.0.0-alpha.106
* **@lunora/codegen:** upgraded to 1.0.0-alpha.294
* **@lunora/config:** upgraded to 1.0.0-alpha.341
* **@lunora/container:** upgraded to 1.0.0-alpha.73
* **@lunora/d1:** upgraded to 1.0.0-alpha.172
* **@lunora/errors:** upgraded to 1.0.0-alpha.53
* **@lunora/mcp:** upgraded to 1.0.0-alpha.232
* **@lunora/runtime:** upgraded to 1.0.0-alpha.192
* **@lunora/seed:** upgraded to 1.0.0-alpha.212
* **@lunora/testing:** upgraded to 1.0.0-alpha.257

## @lunora/cli [1.0.0-alpha.385](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.384...@lunora/cli@1.0.0-alpha.385) (2026-10-12)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.208
* **@lunora/bindings:** upgraded to 1.0.0-alpha.105
* **@lunora/codegen:** upgraded to 1.0.0-alpha.293
* **@lunora/config:** upgraded to 1.0.0-alpha.340
* **@lunora/d1:** upgraded to 1.0.0-alpha.171
* **@lunora/mcp:** upgraded to 1.0.0-alpha.231
* **@lunora/runtime:** upgraded to 1.0.0-alpha.191
* **@lunora/seed:** upgraded to 1.0.0-alpha.211
* **@lunora/testing:** upgraded to 1.0.0-alpha.256

## @lunora/cli [1.0.0-alpha.384](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.383...@lunora/cli@1.0.0-alpha.384) (2026-10-12)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.207
* **@lunora/bindings:** upgraded to 1.0.0-alpha.104
* **@lunora/codegen:** upgraded to 1.0.0-alpha.292
* **@lunora/config:** upgraded to 1.0.0-alpha.339
* **@lunora/d1:** upgraded to 1.0.0-alpha.170
* **@lunora/mcp:** upgraded to 1.0.0-alpha.230
* **@lunora/runtime:** upgraded to 1.0.0-alpha.190
* **@lunora/seed:** upgraded to 1.0.0-alpha.210
* **@lunora/testing:** upgraded to 1.0.0-alpha.255

## @lunora/cli [1.0.0-alpha.383](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.382...@lunora/cli@1.0.0-alpha.383) (2026-10-11)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.338
* **@lunora/mcp:** upgraded to 1.0.0-alpha.229

## @lunora/cli [1.0.0-alpha.382](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.381...@lunora/cli@1.0.0-alpha.382) (2026-10-11)

### Features

* **platform-node:** add on-demand node profiler ([#1095](https://github.com/anolilab/lunora/issues/1095)) ([b8f2cdd](https://github.com/anolilab/lunora/commit/b8f2cdd84476bb9dfa99b52bfb9cd4851f0825cb))

## @lunora/cli [1.0.0-alpha.381](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.380...@lunora/cli@1.0.0-alpha.381) (2026-10-10)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.337
* **@lunora/mcp:** upgraded to 1.0.0-alpha.228

## @lunora/cli [1.0.0-alpha.380](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.379...@lunora/cli@1.0.0-alpha.380) (2026-10-10)

### Bug Fixes

* **dev:** drop the ai binding without a cf login ([#1097](https://github.com/anolilab/lunora/issues/1097)) ([2844e76](https://github.com/anolilab/lunora/commit/2844e76e381effe33054018417ae392979a28da2))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.291
* **@lunora/config:** upgraded to 1.0.0-alpha.336
* **@lunora/seed:** upgraded to 1.0.0-alpha.209
* **@lunora/testing:** upgraded to 1.0.0-alpha.254

## @lunora/cli [1.0.0-alpha.379](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.378...@lunora/cli@1.0.0-alpha.379) (2026-10-10)

### Bug Fixes

* **cli,config:** harden cloudflare profile and tidy reconcile target ([#1096](https://github.com/anolilab/lunora/issues/1096)) ([17dea79](https://github.com/anolilab/lunora/commit/17dea79aba2b64a748374d54a84812b9cb410ecf))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.335

## @lunora/cli [1.0.0-alpha.378](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.377...@lunora/cli@1.0.0-alpha.378) (2026-10-10)

### Features

* **cli:** add cloudflare profile tool ([#1092](https://github.com/anolilab/lunora/issues/1092)) ([817aa32](https://github.com/anolilab/lunora/commit/817aa32c3af8349547a169a9dfd341dc81519268))
* **config:** enable upload_source_maps on the cloudflare target ([#1094](https://github.com/anolilab/lunora/issues/1094)) ([4a22914](https://github.com/anolilab/lunora/commit/4a22914343d6464b2c84e9a3b68fd6e3234db006))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.334

## @lunora/cli [1.0.0-alpha.377](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.376...@lunora/cli@1.0.0-alpha.377) (2026-10-10)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.206
* **@lunora/codegen:** upgraded to 1.0.0-alpha.290
* **@lunora/config:** upgraded to 1.0.0-alpha.333
* **@lunora/mcp:** upgraded to 1.0.0-alpha.227
* **@lunora/runtime:** upgraded to 1.0.0-alpha.189
* **@lunora/seed:** upgraded to 1.0.0-alpha.208
* **@lunora/testing:** upgraded to 1.0.0-alpha.253

## @lunora/cli [1.0.0-alpha.376](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.375...@lunora/cli@1.0.0-alpha.376) (2026-10-09)


### Dependencies

* **@lunora/mcp:** upgraded to 1.0.0-alpha.226

## @lunora/cli [1.0.0-alpha.375](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.374...@lunora/cli@1.0.0-alpha.375) (2026-10-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.289
* **@lunora/config:** upgraded to 1.0.0-alpha.332

## @lunora/cli [1.0.0-alpha.374](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.373...@lunora/cli@1.0.0-alpha.374) (2026-10-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.287
* **@lunora/config:** upgraded to 1.0.0-alpha.331
* **@visulima/fs:** 6.0.28 → 6.0.29
* **@visulima/tui:** 4.0.28 → 4.0.29
* **@visulima/tui-kit:** 1.0.31 → 1.0.32

## @lunora/cli [1.0.0-alpha.373](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.372...@lunora/cli@1.0.0-alpha.373) (2026-10-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.285
* **@lunora/config:** upgraded to 1.0.0-alpha.330

## @lunora/cli [1.0.0-alpha.372](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.371...@lunora/cli@1.0.0-alpha.372) (2026-10-09)

### ⚠ BREAKING CHANGES

* **cli:** move Cloudflare-only commands under lunora cloudflare (#1080)

### Code Refactoring

* **cli:** move Cloudflare-only commands under lunora cloudflare ([#1080](https://github.com/anolilab/lunora/issues/1080)) ([e467884](https://github.com/anolilab/lunora/commit/e46788465b08a71b354556df1284fda20c429d37))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.284
* **@lunora/config:** upgraded to 1.0.0-alpha.329
* **@lunora/container:** upgraded to 1.0.0-alpha.72
* **@lunora/seed:** upgraded to 1.0.0-alpha.207
* **@lunora/testing:** upgraded to 1.0.0-alpha.250

## @lunora/cli [1.0.0-alpha.371](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.370...@lunora/cli@1.0.0-alpha.371) (2026-10-09)

### Features

* **cli:** lunora cloudflare alerts for runaway-bill protection ([#1079](https://github.com/anolilab/lunora/issues/1079)) ([ff26fa0](https://github.com/anolilab/lunora/commit/ff26fa02f80865a11d956adaf6c26c5b55e23742))

## @lunora/cli [1.0.0-alpha.370](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.369...@lunora/cli@1.0.0-alpha.370) (2026-10-09)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.203
* **@lunora/codegen:** upgraded to 1.0.0-alpha.283
* **@lunora/config:** upgraded to 1.0.0-alpha.328

## @lunora/cli [1.0.0-alpha.369](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.368...@lunora/cli@1.0.0-alpha.369) (2026-10-09)

### Bug Fixes

* **cli:** stop doctor advising removal of service auth ([#1074](https://github.com/anolilab/lunora/issues/1074)) ([efaf451](https://github.com/anolilab/lunora/commit/efaf451b7dbfbdd1f5d8e261ae1aa7fb480a92e2))

## @lunora/cli [1.0.0-alpha.368](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.367...@lunora/cli@1.0.0-alpha.368) (2026-10-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.282
* **@lunora/config:** upgraded to 1.0.0-alpha.327
* **@lunora/seed:** upgraded to 1.0.0-alpha.206
* **@lunora/testing:** upgraded to 1.0.0-alpha.249

## @lunora/cli [1.0.0-alpha.367](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.366...@lunora/cli@1.0.0-alpha.367) (2026-10-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.281
* **@lunora/config:** upgraded to 1.0.0-alpha.326
* **@lunora/seed:** upgraded to 1.0.0-alpha.205
* **@lunora/testing:** upgraded to 1.0.0-alpha.248

## @lunora/cli [1.0.0-alpha.366](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.365...@lunora/cli@1.0.0-alpha.366) (2026-10-09)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.202
* **@lunora/codegen:** upgraded to 1.0.0-alpha.280
* **@lunora/config:** upgraded to 1.0.0-alpha.325
* **@lunora/seed:** upgraded to 1.0.0-alpha.204
* **@lunora/testing:** upgraded to 1.0.0-alpha.247

## @lunora/cli [1.0.0-alpha.365](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.364...@lunora/cli@1.0.0-alpha.365) (2026-10-08)

### Bug Fixes

* **queue:** route renamed queues, add maxConcurrency, type ctx.queues ([#1041](https://github.com/anolilab/lunora/issues/1041)) ([57c6a86](https://github.com/anolilab/lunora/commit/57c6a867ca68630d8662fe78196c4afa6cf35517))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.201
* **@lunora/bindings:** upgraded to 1.0.0-alpha.103
* **@lunora/codegen:** upgraded to 1.0.0-alpha.279
* **@lunora/config:** upgraded to 1.0.0-alpha.324
* **@lunora/d1:** upgraded to 1.0.0-alpha.169
* **@lunora/mcp:** upgraded to 1.0.0-alpha.225
* **@lunora/runtime:** upgraded to 1.0.0-alpha.187
* **@lunora/seed:** upgraded to 1.0.0-alpha.203
* **@lunora/testing:** upgraded to 1.0.0-alpha.246

## @lunora/cli [1.0.0-alpha.364](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.363...@lunora/cli@1.0.0-alpha.364) (2026-10-08)

### Bug Fixes

* **notify:** errors range, per-message urgency, channel secrets, SW hang ([#1043](https://github.com/anolilab/lunora/issues/1043)) ([f0e6b1c](https://github.com/anolilab/lunora/commit/f0e6b1cea73d9f5f05b793a1ebf79306e159c148))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.200
* **@lunora/bindings:** upgraded to 1.0.0-alpha.102
* **@lunora/codegen:** upgraded to 1.0.0-alpha.278
* **@lunora/config:** upgraded to 1.0.0-alpha.323
* **@lunora/container:** upgraded to 1.0.0-alpha.71
* **@lunora/d1:** upgraded to 1.0.0-alpha.168
* **@lunora/errors:** upgraded to 1.0.0-alpha.52
* **@lunora/mcp:** upgraded to 1.0.0-alpha.224
* **@lunora/runtime:** upgraded to 1.0.0-alpha.186
* **@lunora/seed:** upgraded to 1.0.0-alpha.202
* **@lunora/testing:** upgraded to 1.0.0-alpha.245

## @lunora/cli [1.0.0-alpha.363](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.362...@lunora/cli@1.0.0-alpha.363) (2026-10-08)

### Bug Fixes

* **mail:** lazy renderer, queue without transport, README fix ([#1042](https://github.com/anolilab/lunora/issues/1042)) ([36f883d](https://github.com/anolilab/lunora/commit/36f883d798e22127bc30e48f4f673bc443b7917c))

### Documentation

* **cli:** refresh agent skills and compile-check their examples ([#1035](https://github.com/anolilab/lunora/issues/1035)) ([ad2d4c8](https://github.com/anolilab/lunora/commit/ad2d4c8052509ef45f3cdb78eddf40523333e5c7))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.277
* **@lunora/config:** upgraded to 1.0.0-alpha.322
* **@lunora/seed:** upgraded to 1.0.0-alpha.201
* **@lunora/testing:** upgraded to 1.0.0-alpha.244

## @lunora/cli [1.0.0-alpha.362](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.361...@lunora/cli@1.0.0-alpha.362) (2026-10-07)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.321

## @lunora/cli [1.0.0-alpha.361](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.360...@lunora/cli@1.0.0-alpha.361) (2026-10-07)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.199
* **@lunora/codegen:** upgraded to 1.0.0-alpha.276
* **@lunora/config:** upgraded to 1.0.0-alpha.320
* **@lunora/mcp:** upgraded to 1.0.0-alpha.223

## @lunora/cli [1.0.0-alpha.360](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.359...@lunora/cli@1.0.0-alpha.360) (2026-10-07)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.198
* **@lunora/codegen:** upgraded to 1.0.0-alpha.275
* **@lunora/config:** upgraded to 1.0.0-alpha.319
* **@lunora/mcp:** upgraded to 1.0.0-alpha.222
* **@lunora/runtime:** upgraded to 1.0.0-alpha.185
* **@lunora/seed:** upgraded to 1.0.0-alpha.200
* **@lunora/testing:** upgraded to 1.0.0-alpha.243

## @lunora/cli [1.0.0-alpha.359](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.358...@lunora/cli@1.0.0-alpha.359) (2026-10-07)

### Features

* **codegen:** type rpc services from a declaration snapshot ([#1024](https://github.com/anolilab/lunora/issues/1024)) ([6c6e766](https://github.com/anolilab/lunora/commit/6c6e7660fb4a33c48a6c3798254b4c6d91559593))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.197
* **@lunora/codegen:** upgraded to 1.0.0-alpha.274
* **@lunora/config:** upgraded to 1.0.0-alpha.318
* **@lunora/seed:** upgraded to 1.0.0-alpha.199
* **@lunora/testing:** upgraded to 1.0.0-alpha.242

## @lunora/cli [1.0.0-alpha.358](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.357...@lunora/cli@1.0.0-alpha.358) (2026-10-07)

### Features

* **cli:** check artifacts namespace jurisdiction on deploy ([#1017](https://github.com/anolilab/lunora/issues/1017)) ([2a53718](https://github.com/anolilab/lunora/commit/2a53718e565c5b0f322b29915248940ab2b34e48))
* **codegen:** discover queues declared in a module's queues.ts ([#1018](https://github.com/anolilab/lunora/issues/1018)) ([f5dc76c](https://github.com/anolilab/lunora/commit/f5dc76c6acdde00f6bae02e4b56852619feedb16))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.196
* **@lunora/bindings:** upgraded to 1.0.0-alpha.100
* **@lunora/codegen:** upgraded to 1.0.0-alpha.273
* **@lunora/config:** upgraded to 1.0.0-alpha.317
* **@lunora/mcp:** upgraded to 1.0.0-alpha.221
* **@lunora/runtime:** upgraded to 1.0.0-alpha.184
* **@lunora/seed:** upgraded to 1.0.0-alpha.198
* **@lunora/testing:** upgraded to 1.0.0-alpha.241

## @lunora/cli [1.0.0-alpha.357](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.356...@lunora/cli@1.0.0-alpha.357) (2026-10-06)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.271
* **@lunora/config:** upgraded to 1.0.0-alpha.315

## @lunora/cli [1.0.0-alpha.356](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.355...@lunora/cli@1.0.0-alpha.356) (2026-10-06)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.194
* **@lunora/codegen:** upgraded to 1.0.0-alpha.270
* **@lunora/config:** upgraded to 1.0.0-alpha.314
* **@lunora/d1:** upgraded to 1.0.0-alpha.166
* **@lunora/mcp:** upgraded to 1.0.0-alpha.220
* **@lunora/runtime:** upgraded to 1.0.0-alpha.182
* **@lunora/seed:** upgraded to 1.0.0-alpha.196
* **@lunora/testing:** upgraded to 1.0.0-alpha.239

## @lunora/cli [1.0.0-alpha.355](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.354...@lunora/cli@1.0.0-alpha.355) (2026-10-06)

### Bug Fixes

* **payment:** lazy ctx.payments, context-aware authorize, multi-reference creem ([#1001](https://github.com/anolilab/lunora/issues/1001)) ([b7d6285](https://github.com/anolilab/lunora/commit/b7d6285cad41b9a6c8f64ef048362360a6c478d0))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.193
* **@lunora/codegen:** upgraded to 1.0.0-alpha.269
* **@lunora/config:** upgraded to 1.0.0-alpha.313
* **@lunora/d1:** upgraded to 1.0.0-alpha.165
* **@lunora/mcp:** upgraded to 1.0.0-alpha.219
* **@lunora/runtime:** upgraded to 1.0.0-alpha.181
* **@lunora/seed:** upgraded to 1.0.0-alpha.195
* **@lunora/testing:** upgraded to 1.0.0-alpha.238

## @lunora/cli [1.0.0-alpha.354](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.353...@lunora/cli@1.0.0-alpha.354) (2026-10-06)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.192
* **@lunora/bindings:** upgraded to 1.0.0-alpha.98
* **@lunora/codegen:** upgraded to 1.0.0-alpha.268
* **@lunora/config:** upgraded to 1.0.0-alpha.312
* **@lunora/d1:** upgraded to 1.0.0-alpha.164
* **@lunora/mcp:** upgraded to 1.0.0-alpha.218
* **@lunora/runtime:** upgraded to 1.0.0-alpha.180
* **@lunora/seed:** upgraded to 1.0.0-alpha.194
* **@lunora/testing:** upgraded to 1.0.0-alpha.237

## @lunora/cli [1.0.0-alpha.353](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.352...@lunora/cli@1.0.0-alpha.353) (2026-10-06)

### Features

* durable object class budget check and opt-in merged class ([#995](https://github.com/anolilab/lunora/issues/995)) ([fa5a78e](https://github.com/anolilab/lunora/commit/fa5a78ed39f03c5d39c9d209fc83c49f27bdb6f7))

### Code Refactoring

* **cli:** read package manifests through shared visulima helpers ([#994](https://github.com/anolilab/lunora/issues/994)) ([dd9891e](https://github.com/anolilab/lunora/commit/dd9891e704fb70eb65b2e1be74038331a7857f7a))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.267
* **@lunora/config:** upgraded to 1.0.0-alpha.311
* **@lunora/mcp:** upgraded to 1.0.0-alpha.217
* **@lunora/runtime:** upgraded to 1.0.0-alpha.179

## @lunora/cli [1.0.0-alpha.352](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.351...@lunora/cli@1.0.0-alpha.352) (2026-10-06)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.266
* **@lunora/config:** upgraded to 1.0.0-alpha.310

## @lunora/cli [1.0.0-alpha.351](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.350...@lunora/cli@1.0.0-alpha.351) (2026-10-05)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.309
* **@lunora/mcp:** upgraded to 1.0.0-alpha.216

## @lunora/cli [1.0.0-alpha.350](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.349...@lunora/cli@1.0.0-alpha.350) (2026-10-05)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.190
* **@lunora/codegen:** upgraded to 1.0.0-alpha.265
* **@lunora/config:** upgraded to 1.0.0-alpha.308
* **@lunora/d1:** upgraded to 1.0.0-alpha.163
* **@lunora/mcp:** upgraded to 1.0.0-alpha.215
* **@lunora/runtime:** upgraded to 1.0.0-alpha.177
* **@lunora/seed:** upgraded to 1.0.0-alpha.193
* **@lunora/testing:** upgraded to 1.0.0-alpha.236
* **csv-parse:** 7.0.2 → 7.0.3
* **@visulima/fs:** 6.0.19 → 6.0.28
* **@visulima/tui:** 4.0.19 → 4.0.28
* **@visulima/tui-kit:** 1.0.22 → 1.0.31
* **magic-string:** ^1.2.3 → ^1.4.2
* **smol-toml:** 1.8.0 → 1.9.0
* **react:** ^19.2.8 → ^19.3.0

## @lunora/cli [1.0.0-alpha.349](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.348...@lunora/cli@1.0.0-alpha.349) (2026-10-05)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.264
* **@lunora/config:** upgraded to 1.0.0-alpha.307
* **@lunora/mcp:** upgraded to 1.0.0-alpha.214
* **@lunora/seed:** upgraded to 1.0.0-alpha.192
* **@lunora/testing:** upgraded to 1.0.0-alpha.235

## @lunora/cli [1.0.0-alpha.348](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.347...@lunora/cli@1.0.0-alpha.348) (2026-10-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.263
* **@lunora/config:** upgraded to 1.0.0-alpha.306
* **@lunora/mcp:** upgraded to 1.0.0-alpha.213
* **@lunora/seed:** upgraded to 1.0.0-alpha.191
* **@lunora/testing:** upgraded to 1.0.0-alpha.234

## @lunora/cli [1.0.0-alpha.347](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.346...@lunora/cli@1.0.0-alpha.347) (2026-10-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.262
* **@lunora/config:** upgraded to 1.0.0-alpha.305
* **@lunora/mcp:** upgraded to 1.0.0-alpha.212
* **@lunora/seed:** upgraded to 1.0.0-alpha.190
* **@lunora/testing:** upgraded to 1.0.0-alpha.233

## @lunora/cli [1.0.0-alpha.346](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.345...@lunora/cli@1.0.0-alpha.346) (2026-10-04)

### Features

* **cli:** warn when a project has a cloudflare cli config ([#965](https://github.com/anolilab/lunora/issues/965)) ([070d20d](https://github.com/anolilab/lunora/commit/070d20d3d139d012b93410f9d8fb519305e30e38)), closes [#964](https://github.com/anolilab/lunora/issues/964) [#964](https://github.com/anolilab/lunora/issues/964)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.261
* **@lunora/config:** upgraded to 1.0.0-alpha.304
* **@lunora/mcp:** upgraded to 1.0.0-alpha.211
* **@lunora/seed:** upgraded to 1.0.0-alpha.189
* **@lunora/testing:** upgraded to 1.0.0-alpha.232

## @lunora/cli [1.0.0-alpha.345](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.344...@lunora/cli@1.0.0-alpha.345) (2026-10-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.260
* **@lunora/config:** upgraded to 1.0.0-alpha.303
* **@lunora/mcp:** upgraded to 1.0.0-alpha.210
* **@lunora/seed:** upgraded to 1.0.0-alpha.188
* **@lunora/testing:** upgraded to 1.0.0-alpha.231

## @lunora/cli [1.0.0-alpha.344](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.343...@lunora/cli@1.0.0-alpha.344) (2026-10-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.259
* **@lunora/config:** upgraded to 1.0.0-alpha.302
* **@lunora/seed:** upgraded to 1.0.0-alpha.187
* **@lunora/testing:** upgraded to 1.0.0-alpha.230

## @lunora/cli [1.0.0-alpha.343](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.342...@lunora/cli@1.0.0-alpha.343) (2026-10-03)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.188
* **@lunora/codegen:** upgraded to 1.0.0-alpha.258
* **@lunora/config:** upgraded to 1.0.0-alpha.301
* **@lunora/seed:** upgraded to 1.0.0-alpha.186
* **@lunora/testing:** upgraded to 1.0.0-alpha.229

## @lunora/cli [1.0.0-alpha.342](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.341...@lunora/cli@1.0.0-alpha.342) (2026-10-03)

### Bug Fixes

* **codegen:** attribute helper writes to their exported callers ([#954](https://github.com/anolilab/lunora/issues/954)) ([91467c4](https://github.com/anolilab/lunora/commit/91467c45d17123552f41e2c6caf8011ce74d911d))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.187
* **@lunora/codegen:** upgraded to 1.0.0-alpha.257
* **@lunora/config:** upgraded to 1.0.0-alpha.300
* **@lunora/seed:** upgraded to 1.0.0-alpha.185
* **@lunora/testing:** upgraded to 1.0.0-alpha.228

## @lunora/cli [1.0.0-alpha.341](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.340...@lunora/cli@1.0.0-alpha.341) (2026-10-03)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.186
* **@lunora/bindings:** upgraded to 1.0.0-alpha.96
* **@lunora/codegen:** upgraded to 1.0.0-alpha.256
* **@lunora/config:** upgraded to 1.0.0-alpha.299
* **@lunora/d1:** upgraded to 1.0.0-alpha.162
* **@lunora/mcp:** upgraded to 1.0.0-alpha.209
* **@lunora/runtime:** upgraded to 1.0.0-alpha.176
* **@lunora/seed:** upgraded to 1.0.0-alpha.184
* **@lunora/testing:** upgraded to 1.0.0-alpha.227

## @lunora/cli [1.0.0-alpha.340](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.339...@lunora/cli@1.0.0-alpha.340) (2026-10-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.255
* **@lunora/config:** upgraded to 1.0.0-alpha.298
* **@lunora/seed:** upgraded to 1.0.0-alpha.183
* **@lunora/testing:** upgraded to 1.0.0-alpha.226

## @lunora/cli [1.0.0-alpha.339](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.338...@lunora/cli@1.0.0-alpha.339) (2026-10-03)

### ⚠ BREAKING CHANGES

* capability inference and the codegen probe surface changed.

### Features

* **cli:** add lunora dev --tunnel via cloudflare quick tunnels ([#941](https://github.com/anolilab/lunora/issues/941)) ([1446ad1](https://github.com/anolilab/lunora/commit/1446ad1f290f56f54de54b055d873ae434d3bdd7))

### Bug Fixes

* capability inference follow-up to [#945](https://github.com/anolilab/lunora/issues/945) ([#950](https://github.com/anolilab/lunora/issues/950)) ([e6c762e](https://github.com/anolilab/lunora/commit/e6c762e67e12aa15fb1f7ae1311c420d500f0d0b))
* follow-ups to the cloudflare limits and ray id reviews ([#942](https://github.com/anolilab/lunora/issues/942), [#943](https://github.com/anolilab/lunora/issues/943)) ([#949](https://github.com/anolilab/lunora/issues/949)) ([34a4597](https://github.com/anolilab/lunora/commit/34a4597a14128ea2e48d52d101d0fbbf9b61e932)), closes [#944](https://github.com/anolilab/lunora/issues/944) [#944](https://github.com/anolilab/lunora/issues/944)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.185
* **@lunora/bindings:** upgraded to 1.0.0-alpha.95
* **@lunora/codegen:** upgraded to 1.0.0-alpha.254
* **@lunora/config:** upgraded to 1.0.0-alpha.297
* **@lunora/container:** upgraded to 1.0.0-alpha.69
* **@lunora/d1:** upgraded to 1.0.0-alpha.161
* **@lunora/mcp:** upgraded to 1.0.0-alpha.208
* **@lunora/runtime:** upgraded to 1.0.0-alpha.175
* **@lunora/seed:** upgraded to 1.0.0-alpha.182
* **@lunora/testing:** upgraded to 1.0.0-alpha.225

## @lunora/cli [1.0.0-alpha.338](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.337...@lunora/cli@1.0.0-alpha.338) (2026-10-03)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.184
* **@lunora/codegen:** upgraded to 1.0.0-alpha.253
* **@lunora/config:** upgraded to 1.0.0-alpha.296
* **@lunora/mcp:** upgraded to 1.0.0-alpha.207
* **@lunora/runtime:** upgraded to 1.0.0-alpha.174
* **@lunora/seed:** upgraded to 1.0.0-alpha.181
* **@lunora/testing:** upgraded to 1.0.0-alpha.224

## @lunora/cli [1.0.0-alpha.337](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.336...@lunora/cli@1.0.0-alpha.337) (2026-10-03)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.183
* **@lunora/bindings:** upgraded to 1.0.0-alpha.93
* **@lunora/codegen:** upgraded to 1.0.0-alpha.252
* **@lunora/config:** upgraded to 1.0.0-alpha.295
* **@lunora/container:** upgraded to 1.0.0-alpha.68
* **@lunora/d1:** upgraded to 1.0.0-alpha.160
* **@lunora/errors:** upgraded to 1.0.0-alpha.50
* **@lunora/mcp:** upgraded to 1.0.0-alpha.206
* **@lunora/runtime:** upgraded to 1.0.0-alpha.173
* **@lunora/seed:** upgraded to 1.0.0-alpha.180
* **@lunora/testing:** upgraded to 1.0.0-alpha.223

## @lunora/cli [1.0.0-alpha.336](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.335...@lunora/cli@1.0.0-alpha.336) (2026-10-03)

### Features

* cloudflare changelog 2026-10-01/02 parity ([#923](https://github.com/anolilab/lunora/issues/923)) ([23287d9](https://github.com/anolilab/lunora/commit/23287d97c0e041e35d7a000b5b0fbce79fbbb732))

### Bug Fixes

* cloudflare oct 2026 limits + observability block ([#942](https://github.com/anolilab/lunora/issues/942)) ([6145c8c](https://github.com/anolilab/lunora/commit/6145c8cfd7d5ca5fb7ff1eb1a862b93c8bc5657e))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.182
* **@lunora/bindings:** upgraded to 1.0.0-alpha.92
* **@lunora/codegen:** upgraded to 1.0.0-alpha.251
* **@lunora/config:** upgraded to 1.0.0-alpha.294
* **@lunora/container:** upgraded to 1.0.0-alpha.67
* **@lunora/d1:** upgraded to 1.0.0-alpha.159
* **@lunora/mcp:** upgraded to 1.0.0-alpha.205
* **@lunora/runtime:** upgraded to 1.0.0-alpha.172
* **@lunora/seed:** upgraded to 1.0.0-alpha.179
* **@lunora/testing:** upgraded to 1.0.0-alpha.222

## @lunora/cli [1.0.0-alpha.335](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.334...@lunora/cli@1.0.0-alpha.335) (2026-10-02)

### Bug Fixes

* services dev session, rpc fetch binding, and docs/codegen nits ([#935](https://github.com/anolilab/lunora/issues/935)) ([b89bbd3](https://github.com/anolilab/lunora/commit/b89bbd34c0a8d83cd8eae3d60abda3fe7cacdb88))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.180
* **@lunora/codegen:** upgraded to 1.0.0-alpha.248
* **@lunora/config:** upgraded to 1.0.0-alpha.293
* **@lunora/seed:** upgraded to 1.0.0-alpha.178
* **@lunora/testing:** upgraded to 1.0.0-alpha.219

## @lunora/cli [1.0.0-alpha.334](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.333...@lunora/cli@1.0.0-alpha.334) (2026-10-02)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.179
* **@lunora/bindings:** upgraded to 1.0.0-alpha.90
* **@lunora/codegen:** upgraded to 1.0.0-alpha.247
* **@lunora/config:** upgraded to 1.0.0-alpha.292
* **@lunora/container:** upgraded to 1.0.0-alpha.65
* **@lunora/d1:** upgraded to 1.0.0-alpha.157
* **@lunora/mcp:** upgraded to 1.0.0-alpha.204
* **@lunora/runtime:** upgraded to 1.0.0-alpha.170
* **@lunora/seed:** upgraded to 1.0.0-alpha.177
* **@lunora/testing:** upgraded to 1.0.0-alpha.218

## @lunora/cli [1.0.0-alpha.333](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.332...@lunora/cli@1.0.0-alpha.333) (2026-10-02)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.178
* **@lunora/codegen:** upgraded to 1.0.0-alpha.246
* **@lunora/config:** upgraded to 1.0.0-alpha.291
* **@lunora/seed:** upgraded to 1.0.0-alpha.176
* **@lunora/testing:** upgraded to 1.0.0-alpha.217

## @lunora/cli [1.0.0-alpha.332](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.331...@lunora/cli@1.0.0-alpha.332) (2026-10-02)

### Features

* **codegen:** typed service bindings to sibling workers ([#918](https://github.com/anolilab/lunora/issues/918)) ([e57cf93](https://github.com/anolilab/lunora/commit/e57cf930ea443c21b1d1d6abf2600d031f010c5c))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.177
* **@lunora/bindings:** upgraded to 1.0.0-alpha.89
* **@lunora/codegen:** upgraded to 1.0.0-alpha.245
* **@lunora/config:** upgraded to 1.0.0-alpha.290
* **@lunora/d1:** upgraded to 1.0.0-alpha.156
* **@lunora/mcp:** upgraded to 1.0.0-alpha.203
* **@lunora/runtime:** upgraded to 1.0.0-alpha.169
* **@lunora/seed:** upgraded to 1.0.0-alpha.175
* **@lunora/testing:** upgraded to 1.0.0-alpha.216

## @lunora/cli [1.0.0-alpha.331](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.330...@lunora/cli@1.0.0-alpha.331) (2026-10-01)

### Features

* **codegen:** modules, a call-graph manifest and an architecture view ([#917](https://github.com/anolilab/lunora/issues/917)) ([522a779](https://github.com/anolilab/lunora/commit/522a7799d183c20d1edeb8cbd8b72939eb847fb2))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.176
* **@lunora/codegen:** upgraded to 1.0.0-alpha.244
* **@lunora/config:** upgraded to 1.0.0-alpha.289
* **@lunora/mcp:** upgraded to 1.0.0-alpha.202
* **@lunora/runtime:** upgraded to 1.0.0-alpha.168
* **@lunora/seed:** upgraded to 1.0.0-alpha.174
* **@lunora/testing:** upgraded to 1.0.0-alpha.215

## @lunora/cli [1.0.0-alpha.330](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.329...@lunora/cli@1.0.0-alpha.330) (2026-10-01)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.175
* **@lunora/bindings:** upgraded to 1.0.0-alpha.88
* **@lunora/codegen:** upgraded to 1.0.0-alpha.243
* **@lunora/config:** upgraded to 1.0.0-alpha.288
* **@lunora/d1:** upgraded to 1.0.0-alpha.155
* **@lunora/mcp:** upgraded to 1.0.0-alpha.201
* **@lunora/runtime:** upgraded to 1.0.0-alpha.167
* **@lunora/seed:** upgraded to 1.0.0-alpha.173
* **@lunora/testing:** upgraded to 1.0.0-alpha.214

## @lunora/cli [1.0.0-alpha.329](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.328...@lunora/cli@1.0.0-alpha.329) (2026-09-30)

### Features

* cloudflare parity 1/3 — workflows, containers, browser run, tracing, ai, bindings ([#914](https://github.com/anolilab/lunora/issues/914)) ([e5297a9](https://github.com/anolilab/lunora/commit/e5297a97527f0863457e234e739a554b466750d1))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.174
* **@lunora/bindings:** upgraded to 1.0.0-alpha.87
* **@lunora/codegen:** upgraded to 1.0.0-alpha.242
* **@lunora/config:** upgraded to 1.0.0-alpha.287
* **@lunora/container:** upgraded to 1.0.0-alpha.64
* **@lunora/d1:** upgraded to 1.0.0-alpha.154
* **@lunora/errors:** upgraded to 1.0.0-alpha.48
* **@lunora/mcp:** upgraded to 1.0.0-alpha.200
* **@lunora/runtime:** upgraded to 1.0.0-alpha.166
* **@lunora/seed:** upgraded to 1.0.0-alpha.172
* **@lunora/testing:** upgraded to 1.0.0-alpha.213

## @lunora/cli [1.0.0-alpha.328](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.327...@lunora/cli@1.0.0-alpha.328) (2026-09-30)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.173
* **@lunora/bindings:** upgraded to 1.0.0-alpha.86
* **@lunora/codegen:** upgraded to 1.0.0-alpha.241
* **@lunora/config:** upgraded to 1.0.0-alpha.286
* **@lunora/d1:** upgraded to 1.0.0-alpha.153
* **@lunora/mcp:** upgraded to 1.0.0-alpha.199
* **@lunora/runtime:** upgraded to 1.0.0-alpha.165
* **@lunora/seed:** upgraded to 1.0.0-alpha.171
* **@lunora/testing:** upgraded to 1.0.0-alpha.212

## @lunora/cli [1.0.0-alpha.327](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.326...@lunora/cli@1.0.0-alpha.327) (2026-09-30)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.172
* **@lunora/bindings:** upgraded to 1.0.0-alpha.85
* **@lunora/codegen:** upgraded to 1.0.0-alpha.240
* **@lunora/config:** upgraded to 1.0.0-alpha.285
* **@lunora/d1:** upgraded to 1.0.0-alpha.152
* **@lunora/mcp:** upgraded to 1.0.0-alpha.198
* **@lunora/runtime:** upgraded to 1.0.0-alpha.164
* **@lunora/seed:** upgraded to 1.0.0-alpha.170
* **@lunora/testing:** upgraded to 1.0.0-alpha.211

## @lunora/cli [1.0.0-alpha.326](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.325...@lunora/cli@1.0.0-alpha.326) (2026-09-30)

### Features

* Rsbuild templates (React SPA + TanStack Start) with Studio under @lunora/rspack ([#909](https://github.com/anolilab/lunora/issues/909)) ([2d8b101](https://github.com/anolilab/lunora/commit/2d8b10146738ff8f1c06db9414006af69555b5f0))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.284

## @lunora/cli [1.0.0-alpha.325](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.324...@lunora/cli@1.0.0-alpha.325) (2026-09-29)

### Features

* **platform-celld:** add celld as a platform host ([#359](https://github.com/anolilab/lunora/issues/359)) ([6391cbc](https://github.com/anolilab/lunora/commit/6391cbc295c64e0ffbab2eddf17eb36faa513767))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.171
* **@lunora/bindings:** upgraded to 1.0.0-alpha.84
* **@lunora/codegen:** upgraded to 1.0.0-alpha.238
* **@lunora/config:** upgraded to 1.0.0-alpha.283
* **@lunora/d1:** upgraded to 1.0.0-alpha.151
* **@lunora/mcp:** upgraded to 1.0.0-alpha.197
* **@lunora/runtime:** upgraded to 1.0.0-alpha.163
* **@lunora/seed:** upgraded to 1.0.0-alpha.169
* **@lunora/testing:** upgraded to 1.0.0-alpha.210

## @lunora/cli [1.0.0-alpha.324](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.323...@lunora/cli@1.0.0-alpha.324) (2026-09-29)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.170
* **@lunora/bindings:** upgraded to 1.0.0-alpha.83
* **@lunora/codegen:** upgraded to 1.0.0-alpha.237
* **@lunora/config:** upgraded to 1.0.0-alpha.282
* **@lunora/d1:** upgraded to 1.0.0-alpha.150
* **@lunora/mcp:** upgraded to 1.0.0-alpha.196
* **@lunora/runtime:** upgraded to 1.0.0-alpha.162
* **@lunora/seed:** upgraded to 1.0.0-alpha.168
* **@lunora/testing:** upgraded to 1.0.0-alpha.209

## @lunora/cli [1.0.0-alpha.323](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.322...@lunora/cli@1.0.0-alpha.323) (2026-09-29)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.281

## @lunora/cli [1.0.0-alpha.322](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.321...@lunora/cli@1.0.0-alpha.322) (2026-09-28)

### Features

* **rspack:** add an Rspack/webpack adapter ([#898](https://github.com/anolilab/lunora/issues/898)) ([79a869f](https://github.com/anolilab/lunora/commit/79a869fb488b7ddaadd284299f3c635d4fcd27d0)), closes [#906](https://github.com/anolilab/lunora/issues/906)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.236
* **@lunora/config:** upgraded to 1.0.0-alpha.280

## @lunora/cli [1.0.0-alpha.321](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.320...@lunora/cli@1.0.0-alpha.321) (2026-09-28)

### Features

* **storage:** sign registry item urls against the request origin ([#904](https://github.com/anolilab/lunora/issues/904)) ([9a93310](https://github.com/anolilab/lunora/commit/9a9331038d9ca92c71dee82e17feb89ff58f0d0c))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.169
* **@lunora/bindings:** upgraded to 1.0.0-alpha.82
* **@lunora/codegen:** upgraded to 1.0.0-alpha.235
* **@lunora/config:** upgraded to 1.0.0-alpha.279
* **@lunora/d1:** upgraded to 1.0.0-alpha.149
* **@lunora/mcp:** upgraded to 1.0.0-alpha.195
* **@lunora/runtime:** upgraded to 1.0.0-alpha.161
* **@lunora/seed:** upgraded to 1.0.0-alpha.167
* **@lunora/testing:** upgraded to 1.0.0-alpha.208

## @lunora/cli [1.0.0-alpha.320](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.319...@lunora/cli@1.0.0-alpha.320) (2026-09-28)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.148

## @lunora/cli [1.0.0-alpha.319](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.318...@lunora/cli@1.0.0-alpha.319) (2026-09-28)

### Bug Fixes

* close five template, registry and generator defects ([#897](https://github.com/anolilab/lunora/issues/897)) ([3df5a3e](https://github.com/anolilab/lunora/commit/3df5a3e8e23fb61a06bf996d8850a46aa041f6ce))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.278
* **@lunora/mcp:** upgraded to 1.0.0-alpha.193
* **@lunora/seed:** upgraded to 1.0.0-alpha.166
* **@lunora/testing:** upgraded to 1.0.0-alpha.207

## @lunora/cli [1.0.0-alpha.318](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.317...@lunora/cli@1.0.0-alpha.318) (2026-09-27)

### Code Refactoring

* **cli:** remove unused exports and the cfonts dependency ([#888](https://github.com/anolilab/lunora/issues/888)) ([1e63016](https://github.com/anolilab/lunora/commit/1e630160580382f11ee16b14f2563348b5cdf041))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.168
* **@lunora/codegen:** upgraded to 1.0.0-alpha.234
* **@lunora/config:** upgraded to 1.0.0-alpha.277
* **@lunora/d1:** upgraded to 1.0.0-alpha.147
* **@lunora/mcp:** upgraded to 1.0.0-alpha.192
* **@lunora/runtime:** upgraded to 1.0.0-alpha.160
* **@lunora/seed:** upgraded to 1.0.0-alpha.165
* **@lunora/testing:** upgraded to 1.0.0-alpha.206

## @lunora/cli [1.0.0-alpha.317](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.316...@lunora/cli@1.0.0-alpha.317) (2026-09-27)

### Bug Fixes

* **sql-store:** make .global() values and D1 migrations behave alike on every engine ([#879](https://github.com/anolilab/lunora/issues/879)) ([119c979](https://github.com/anolilab/lunora/commit/119c9792baec2b2772d971d219d65c7e699d04b9))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.167
* **@lunora/bindings:** upgraded to 1.0.0-alpha.80
* **@lunora/codegen:** upgraded to 1.0.0-alpha.233
* **@lunora/config:** upgraded to 1.0.0-alpha.276
* **@lunora/container:** upgraded to 1.0.0-alpha.62
* **@lunora/d1:** upgraded to 1.0.0-alpha.146
* **@lunora/errors:** upgraded to 1.0.0-alpha.46
* **@lunora/mcp:** upgraded to 1.0.0-alpha.191
* **@lunora/runtime:** upgraded to 1.0.0-alpha.159
* **@lunora/seed:** upgraded to 1.0.0-alpha.164
* **@lunora/testing:** upgraded to 1.0.0-alpha.205

## @lunora/cli [1.0.0-alpha.316](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.315...@lunora/cli@1.0.0-alpha.316) (2026-09-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.166
* **@lunora/codegen:** upgraded to 1.0.0-alpha.232
* **@lunora/config:** upgraded to 1.0.0-alpha.275
* **@lunora/mcp:** upgraded to 1.0.0-alpha.190
* **@lunora/runtime:** upgraded to 1.0.0-alpha.158
* **@lunora/seed:** upgraded to 1.0.0-alpha.163
* **@lunora/testing:** upgraded to 1.0.0-alpha.204

## @lunora/cli [1.0.0-alpha.315](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.314...@lunora/cli@1.0.0-alpha.315) (2026-09-27)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.274
* **@lunora/mcp:** upgraded to 1.0.0-alpha.189

## @lunora/cli [1.0.0-alpha.314](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.313...@lunora/cli@1.0.0-alpha.314) (2026-09-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.231
* **@lunora/config:** upgraded to 1.0.0-alpha.273
* **@lunora/mcp:** upgraded to 1.0.0-alpha.188
* **@lunora/runtime:** upgraded to 1.0.0-alpha.157

## @lunora/cli [1.0.0-alpha.313](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.312...@lunora/cli@1.0.0-alpha.313) (2026-09-27)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.272
* **@lunora/mcp:** upgraded to 1.0.0-alpha.187

## @lunora/cli [1.0.0-alpha.312](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.311...@lunora/cli@1.0.0-alpha.312) (2026-09-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.230
* **@lunora/config:** upgraded to 1.0.0-alpha.271
* **@lunora/mcp:** upgraded to 1.0.0-alpha.186
* **@lunora/runtime:** upgraded to 1.0.0-alpha.156

## @lunora/cli [1.0.0-alpha.311](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.310...@lunora/cli@1.0.0-alpha.311) (2026-09-27)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.270

## @lunora/cli [1.0.0-alpha.310](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.309...@lunora/cli@1.0.0-alpha.310) (2026-09-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.165
* **@lunora/bindings:** upgraded to 1.0.0-alpha.79
* **@lunora/codegen:** upgraded to 1.0.0-alpha.229
* **@lunora/config:** upgraded to 1.0.0-alpha.269
* **@lunora/container:** upgraded to 1.0.0-alpha.61
* **@lunora/d1:** upgraded to 1.0.0-alpha.145
* **@lunora/errors:** upgraded to 1.0.0-alpha.45
* **@lunora/mcp:** upgraded to 1.0.0-alpha.185
* **@lunora/runtime:** upgraded to 1.0.0-alpha.155
* **@lunora/seed:** upgraded to 1.0.0-alpha.162
* **@lunora/testing:** upgraded to 1.0.0-alpha.203

## @lunora/cli [1.0.0-alpha.309](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.308...@lunora/cli@1.0.0-alpha.309) (2026-09-27)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.268
* **@lunora/mcp:** upgraded to 1.0.0-alpha.184

## @lunora/cli [1.0.0-alpha.308](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.307...@lunora/cli@1.0.0-alpha.308) (2026-09-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.228
* **@lunora/config:** upgraded to 1.0.0-alpha.267
* **@lunora/d1:** upgraded to 1.0.0-alpha.144
* **@lunora/mcp:** upgraded to 1.0.0-alpha.183
* **@lunora/runtime:** upgraded to 1.0.0-alpha.154

## @lunora/cli [1.0.0-alpha.307](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.306...@lunora/cli@1.0.0-alpha.307) (2026-09-26)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.266
* **@lunora/mcp:** upgraded to 1.0.0-alpha.182

## @lunora/cli [1.0.0-alpha.306](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.305...@lunora/cli@1.0.0-alpha.306) (2026-09-26)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.265
* **@lunora/mcp:** upgraded to 1.0.0-alpha.181

## @lunora/cli [1.0.0-alpha.305](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.304...@lunora/cli@1.0.0-alpha.305) (2026-09-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.164
* **@lunora/bindings:** upgraded to 1.0.0-alpha.78
* **@lunora/codegen:** upgraded to 1.0.0-alpha.227
* **@lunora/config:** upgraded to 1.0.0-alpha.264
* **@lunora/d1:** upgraded to 1.0.0-alpha.143
* **@lunora/mcp:** upgraded to 1.0.0-alpha.180
* **@lunora/runtime:** upgraded to 1.0.0-alpha.153
* **@lunora/seed:** upgraded to 1.0.0-alpha.161
* **@lunora/testing:** upgraded to 1.0.0-alpha.202

## @lunora/cli [1.0.0-alpha.304](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.303...@lunora/cli@1.0.0-alpha.304) (2026-09-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.226
* **@lunora/config:** upgraded to 1.0.0-alpha.263
* **@lunora/mcp:** upgraded to 1.0.0-alpha.179

## @lunora/cli [1.0.0-alpha.303](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.302...@lunora/cli@1.0.0-alpha.303) (2026-09-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.225
* **@lunora/config:** upgraded to 1.0.0-alpha.262
* **@lunora/mcp:** upgraded to 1.0.0-alpha.178
* **@lunora/runtime:** upgraded to 1.0.0-alpha.152
* **@lunora/seed:** upgraded to 1.0.0-alpha.160
* **@lunora/testing:** upgraded to 1.0.0-alpha.201

## @lunora/cli [1.0.0-alpha.302](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.301...@lunora/cli@1.0.0-alpha.302) (2026-09-26)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.261
* **@lunora/mcp:** upgraded to 1.0.0-alpha.177

## @lunora/cli [1.0.0-alpha.301](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.300...@lunora/cli@1.0.0-alpha.301) (2026-09-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.163
* **@lunora/bindings:** upgraded to 1.0.0-alpha.77
* **@lunora/codegen:** upgraded to 1.0.0-alpha.224
* **@lunora/config:** upgraded to 1.0.0-alpha.260
* **@lunora/container:** upgraded to 1.0.0-alpha.60
* **@lunora/d1:** upgraded to 1.0.0-alpha.142
* **@lunora/errors:** upgraded to 1.0.0-alpha.44
* **@lunora/mcp:** upgraded to 1.0.0-alpha.176
* **@lunora/runtime:** upgraded to 1.0.0-alpha.151
* **@lunora/seed:** upgraded to 1.0.0-alpha.159
* **@lunora/testing:** upgraded to 1.0.0-alpha.200

## @lunora/cli [1.0.0-alpha.300](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.299...@lunora/cli@1.0.0-alpha.300) (2026-09-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.161
* **@lunora/bindings:** upgraded to 1.0.0-alpha.76
* **@lunora/codegen:** upgraded to 1.0.0-alpha.222
* **@lunora/config:** upgraded to 1.0.0-alpha.259
* **@lunora/container:** upgraded to 1.0.0-alpha.59
* **@lunora/d1:** upgraded to 1.0.0-alpha.141
* **@lunora/errors:** upgraded to 1.0.0-alpha.43
* **@lunora/mcp:** upgraded to 1.0.0-alpha.174
* **@lunora/runtime:** upgraded to 1.0.0-alpha.149
* **@lunora/seed:** upgraded to 1.0.0-alpha.158
* **@lunora/testing:** upgraded to 1.0.0-alpha.199

## @lunora/cli [1.0.0-alpha.299](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.298...@lunora/cli@1.0.0-alpha.299) (2026-09-26)

### Bug Fixes

* **cli:** wait for the export stream to close before removing its .partial ([#840](https://github.com/anolilab/lunora/issues/840)) ([bf932c4](https://github.com/anolilab/lunora/commit/bf932c44e3fd11cb6f673a8723ee3c797fd36bf9))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.160
* **@lunora/bindings:** upgraded to 1.0.0-alpha.75
* **@lunora/codegen:** upgraded to 1.0.0-alpha.221
* **@lunora/config:** upgraded to 1.0.0-alpha.258
* **@lunora/container:** upgraded to 1.0.0-alpha.58
* **@lunora/d1:** upgraded to 1.0.0-alpha.140
* **@lunora/errors:** upgraded to 1.0.0-alpha.42
* **@lunora/mcp:** upgraded to 1.0.0-alpha.173
* **@lunora/runtime:** upgraded to 1.0.0-alpha.148
* **@lunora/seed:** upgraded to 1.0.0-alpha.157
* **@lunora/testing:** upgraded to 1.0.0-alpha.198

## @lunora/cli [1.0.0-alpha.298](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.297...@lunora/cli@1.0.0-alpha.298) (2026-09-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.220
* **@lunora/config:** upgraded to 1.0.0-alpha.257
* **@lunora/container:** upgraded to 1.0.0-alpha.57

## @lunora/cli [1.0.0-alpha.297](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.296...@lunora/cli@1.0.0-alpha.297) (2026-09-26)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.256

## @lunora/cli [1.0.0-alpha.296](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.295...@lunora/cli@1.0.0-alpha.296) (2026-09-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.216
* **@lunora/config:** upgraded to 1.0.0-alpha.253

## @lunora/cli [1.0.0-alpha.295](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.294...@lunora/cli@1.0.0-alpha.295) (2026-09-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.157
* **@lunora/codegen:** upgraded to 1.0.0-alpha.215
* **@lunora/config:** upgraded to 1.0.0-alpha.252
* **@lunora/d1:** upgraded to 1.0.0-alpha.138
* **@lunora/mcp:** upgraded to 1.0.0-alpha.170
* **@lunora/runtime:** upgraded to 1.0.0-alpha.145
* **@lunora/seed:** upgraded to 1.0.0-alpha.154
* **@lunora/testing:** upgraded to 1.0.0-alpha.195

## @lunora/cli [1.0.0-alpha.294](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.293...@lunora/cli@1.0.0-alpha.294) (2026-09-25)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.137

## @lunora/cli [1.0.0-alpha.293](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.292...@lunora/cli@1.0.0-alpha.293) (2026-09-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.156
* **@lunora/bindings:** upgraded to 1.0.0-alpha.73
* **@lunora/codegen:** upgraded to 1.0.0-alpha.214
* **@lunora/config:** upgraded to 1.0.0-alpha.251
* **@lunora/d1:** upgraded to 1.0.0-alpha.136
* **@lunora/mcp:** upgraded to 1.0.0-alpha.169
* **@lunora/runtime:** upgraded to 1.0.0-alpha.144
* **@lunora/seed:** upgraded to 1.0.0-alpha.153
* **@lunora/testing:** upgraded to 1.0.0-alpha.194

## @lunora/cli [1.0.0-alpha.292](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.291...@lunora/cli@1.0.0-alpha.292) (2026-09-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.155
* **@lunora/codegen:** upgraded to 1.0.0-alpha.213
* **@lunora/config:** upgraded to 1.0.0-alpha.250
* **@lunora/d1:** upgraded to 1.0.0-alpha.135
* **@lunora/mcp:** upgraded to 1.0.0-alpha.168
* **@lunora/runtime:** upgraded to 1.0.0-alpha.143
* **@lunora/seed:** upgraded to 1.0.0-alpha.152
* **@lunora/testing:** upgraded to 1.0.0-alpha.193

## @lunora/cli [1.0.0-alpha.291](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.290...@lunora/cli@1.0.0-alpha.291) (2026-09-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.212
* **@lunora/config:** upgraded to 1.0.0-alpha.249

## @lunora/cli [1.0.0-alpha.290](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.289...@lunora/cli@1.0.0-alpha.290) (2026-09-25)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.134

## @lunora/cli [1.0.0-alpha.289](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.288...@lunora/cli@1.0.0-alpha.289) (2026-09-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.154
* **@lunora/bindings:** upgraded to 1.0.0-alpha.72
* **@lunora/codegen:** upgraded to 1.0.0-alpha.211
* **@lunora/config:** upgraded to 1.0.0-alpha.248
* **@lunora/d1:** upgraded to 1.0.0-alpha.133
* **@lunora/mcp:** upgraded to 1.0.0-alpha.167
* **@lunora/runtime:** upgraded to 1.0.0-alpha.142
* **@lunora/seed:** upgraded to 1.0.0-alpha.151
* **@lunora/testing:** upgraded to 1.0.0-alpha.192

## @lunora/cli [1.0.0-alpha.288](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.287...@lunora/cli@1.0.0-alpha.288) (2026-09-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.153
* **@lunora/bindings:** upgraded to 1.0.0-alpha.71
* **@lunora/codegen:** upgraded to 1.0.0-alpha.210
* **@lunora/config:** upgraded to 1.0.0-alpha.247
* **@lunora/d1:** upgraded to 1.0.0-alpha.132
* **@lunora/mcp:** upgraded to 1.0.0-alpha.166
* **@lunora/runtime:** upgraded to 1.0.0-alpha.141
* **@lunora/seed:** upgraded to 1.0.0-alpha.150
* **@lunora/testing:** upgraded to 1.0.0-alpha.191

## @lunora/cli [1.0.0-alpha.287](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.286...@lunora/cli@1.0.0-alpha.287) (2026-09-25)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.152
* **@lunora/codegen:** upgraded to 1.0.0-alpha.209
* **@lunora/config:** upgraded to 1.0.0-alpha.246
* **@lunora/d1:** upgraded to 1.0.0-alpha.131
* **@lunora/mcp:** upgraded to 1.0.0-alpha.165
* **@lunora/runtime:** upgraded to 1.0.0-alpha.140
* **@lunora/seed:** upgraded to 1.0.0-alpha.149
* **@lunora/testing:** upgraded to 1.0.0-alpha.190

## @lunora/cli [1.0.0-alpha.286](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.285...@lunora/cli@1.0.0-alpha.286) (2026-09-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.151
* **@lunora/bindings:** upgraded to 1.0.0-alpha.69
* **@lunora/codegen:** upgraded to 1.0.0-alpha.208
* **@lunora/config:** upgraded to 1.0.0-alpha.245
* **@lunora/d1:** upgraded to 1.0.0-alpha.130
* **@lunora/mcp:** upgraded to 1.0.0-alpha.164
* **@lunora/runtime:** upgraded to 1.0.0-alpha.139
* **@lunora/seed:** upgraded to 1.0.0-alpha.148
* **@lunora/testing:** upgraded to 1.0.0-alpha.189

## @lunora/cli [1.0.0-alpha.285](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.284...@lunora/cli@1.0.0-alpha.285) (2026-09-24)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.207
* **@lunora/config:** upgraded to 1.0.0-alpha.244

## @lunora/cli [1.0.0-alpha.284](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.283...@lunora/cli@1.0.0-alpha.284) (2026-09-24)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.150
* **@lunora/bindings:** upgraded to 1.0.0-alpha.68
* **@lunora/codegen:** upgraded to 1.0.0-alpha.206
* **@lunora/config:** upgraded to 1.0.0-alpha.243
* **@lunora/container:** upgraded to 1.0.0-alpha.56
* **@lunora/d1:** upgraded to 1.0.0-alpha.129
* **@lunora/errors:** upgraded to 1.0.0-alpha.41
* **@lunora/mcp:** upgraded to 1.0.0-alpha.163
* **@lunora/runtime:** upgraded to 1.0.0-alpha.138
* **@lunora/seed:** upgraded to 1.0.0-alpha.147
* **@lunora/testing:** upgraded to 1.0.0-alpha.188

## @lunora/cli [1.0.0-alpha.283](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.282...@lunora/cli@1.0.0-alpha.283) (2026-09-24)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.149
* **@lunora/codegen:** upgraded to 1.0.0-alpha.205
* **@lunora/config:** upgraded to 1.0.0-alpha.242
* **@lunora/mcp:** upgraded to 1.0.0-alpha.162
* **@lunora/runtime:** upgraded to 1.0.0-alpha.137
* **@lunora/seed:** upgraded to 1.0.0-alpha.146
* **@lunora/testing:** upgraded to 1.0.0-alpha.187

## @lunora/cli [1.0.0-alpha.282](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.281...@lunora/cli@1.0.0-alpha.282) (2026-09-24)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.148
* **@lunora/bindings:** upgraded to 1.0.0-alpha.67
* **@lunora/codegen:** upgraded to 1.0.0-alpha.204
* **@lunora/config:** upgraded to 1.0.0-alpha.241
* **@lunora/container:** upgraded to 1.0.0-alpha.55
* **@lunora/d1:** upgraded to 1.0.0-alpha.128
* **@lunora/errors:** upgraded to 1.0.0-alpha.40
* **@lunora/mcp:** upgraded to 1.0.0-alpha.161
* **@lunora/runtime:** upgraded to 1.0.0-alpha.136
* **@lunora/seed:** upgraded to 1.0.0-alpha.145
* **@lunora/testing:** upgraded to 1.0.0-alpha.186

## @lunora/cli [1.0.0-alpha.281](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.280...@lunora/cli@1.0.0-alpha.281) (2026-09-24)

## @lunora/cli [1.0.0-alpha.280](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.279...@lunora/cli@1.0.0-alpha.280) (2026-09-23)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.240
* **@lunora/d1:** upgraded to 1.0.0-alpha.127
* **@lunora/mcp:** upgraded to 1.0.0-alpha.160

## @lunora/cli [1.0.0-alpha.279](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.278...@lunora/cli@1.0.0-alpha.279) (2026-09-23)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.146
* **@lunora/bindings:** upgraded to 1.0.0-alpha.66
* **@lunora/codegen:** upgraded to 1.0.0-alpha.203
* **@lunora/config:** upgraded to 1.0.0-alpha.239
* **@lunora/container:** upgraded to 1.0.0-alpha.54
* **@lunora/d1:** upgraded to 1.0.0-alpha.126
* **@lunora/mcp:** upgraded to 1.0.0-alpha.159
* **@lunora/runtime:** upgraded to 1.0.0-alpha.135
* **@lunora/seed:** upgraded to 1.0.0-alpha.143
* **@lunora/testing:** upgraded to 1.0.0-alpha.184

## @lunora/cli [1.0.0-alpha.278](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.277...@lunora/cli@1.0.0-alpha.278) (2026-09-23)

## @lunora/cli [1.0.0-alpha.277](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.276...@lunora/cli@1.0.0-alpha.277) (2026-09-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.202
* **@lunora/config:** upgraded to 1.0.0-alpha.238
* **@lunora/container:** upgraded to 1.0.0-alpha.53
* **@lunora/seed:** upgraded to 1.0.0-alpha.142
* **@lunora/testing:** upgraded to 1.0.0-alpha.183

## @lunora/cli [1.0.0-alpha.276](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.275...@lunora/cli@1.0.0-alpha.276) (2026-09-23)

## @lunora/cli [1.0.0-alpha.275](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.274...@lunora/cli@1.0.0-alpha.275) (2026-09-23)

## @lunora/cli [1.0.0-alpha.274](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.273...@lunora/cli@1.0.0-alpha.274) (2026-09-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.201
* **@lunora/config:** upgraded to 1.0.0-alpha.237
* **@lunora/mcp:** upgraded to 1.0.0-alpha.158
* **@lunora/runtime:** upgraded to 1.0.0-alpha.134
* **@lunora/seed:** upgraded to 1.0.0-alpha.141
* **@lunora/testing:** upgraded to 1.0.0-alpha.182

## @lunora/cli [1.0.0-alpha.273](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.272...@lunora/cli@1.0.0-alpha.273) (2026-09-23)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.236
* **@lunora/mcp:** upgraded to 1.0.0-alpha.157

## @lunora/cli [1.0.0-alpha.272](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.271...@lunora/cli@1.0.0-alpha.272) (2026-09-23)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.145
* **@lunora/codegen:** upgraded to 1.0.0-alpha.200
* **@lunora/config:** upgraded to 1.0.0-alpha.235
* **@lunora/mcp:** upgraded to 1.0.0-alpha.156
* **@lunora/runtime:** upgraded to 1.0.0-alpha.133

## @lunora/cli [1.0.0-alpha.271](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.270...@lunora/cli@1.0.0-alpha.271) (2026-09-23)

## @lunora/cli [1.0.0-alpha.270](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.269...@lunora/cli@1.0.0-alpha.270) (2026-09-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.199
* **@lunora/config:** upgraded to 1.0.0-alpha.234
* **@lunora/mcp:** upgraded to 1.0.0-alpha.155

## @lunora/cli [1.0.0-alpha.269](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.268...@lunora/cli@1.0.0-alpha.269) (2026-09-22)

## @lunora/cli [1.0.0-alpha.268](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.267...@lunora/cli@1.0.0-alpha.268) (2026-09-22)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.143
* **@lunora/codegen:** upgraded to 1.0.0-alpha.197
* **@lunora/config:** upgraded to 1.0.0-alpha.232
* **@lunora/d1:** upgraded to 1.0.0-alpha.124
* **@lunora/mcp:** upgraded to 1.0.0-alpha.152
* **@lunora/runtime:** upgraded to 1.0.0-alpha.130
* **@lunora/seed:** upgraded to 1.0.0-alpha.139
* **@lunora/testing:** upgraded to 1.0.0-alpha.180

## @lunora/cli [1.0.0-alpha.267](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.266...@lunora/cli@1.0.0-alpha.267) (2026-09-22)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.196
* **@lunora/config:** upgraded to 1.0.0-alpha.231
* **@lunora/seed:** upgraded to 1.0.0-alpha.138
* **@lunora/testing:** upgraded to 1.0.0-alpha.179

## @lunora/cli [1.0.0-alpha.266](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.265...@lunora/cli@1.0.0-alpha.266) (2026-09-22)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.194
* **@lunora/config:** upgraded to 1.0.0-alpha.230
* **@lunora/mcp:** upgraded to 1.0.0-alpha.151
* **@lunora/runtime:** upgraded to 1.0.0-alpha.129
* **@lunora/seed:** upgraded to 1.0.0-alpha.137
* **@lunora/testing:** upgraded to 1.0.0-alpha.178

## @lunora/cli [1.0.0-alpha.265](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.264...@lunora/cli@1.0.0-alpha.265) (2026-09-22)

## @lunora/cli [1.0.0-alpha.264](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.263...@lunora/cli@1.0.0-alpha.264) (2026-09-22)

## @lunora/cli [1.0.0-alpha.263](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.262...@lunora/cli@1.0.0-alpha.263) (2026-09-22)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.229
* **@lunora/mcp:** upgraded to 1.0.0-alpha.150

## @lunora/cli [1.0.0-alpha.262](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.261...@lunora/cli@1.0.0-alpha.262) (2026-09-22)

## @lunora/cli [1.0.0-alpha.261](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.260...@lunora/cli@1.0.0-alpha.261) (2026-09-21)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.142
* **@lunora/codegen:** upgraded to 1.0.0-alpha.193
* **@lunora/config:** upgraded to 1.0.0-alpha.228
* **@lunora/mcp:** upgraded to 1.0.0-alpha.149
* **@lunora/runtime:** upgraded to 1.0.0-alpha.128

## @lunora/cli [1.0.0-alpha.260](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.259...@lunora/cli@1.0.0-alpha.260) (2026-09-21)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.141
* **@lunora/codegen:** upgraded to 1.0.0-alpha.192
* **@lunora/config:** upgraded to 1.0.0-alpha.227
* **@lunora/d1:** upgraded to 1.0.0-alpha.123
* **@lunora/mcp:** upgraded to 1.0.0-alpha.148
* **@lunora/runtime:** upgraded to 1.0.0-alpha.127
* **@lunora/seed:** upgraded to 1.0.0-alpha.136
* **@lunora/testing:** upgraded to 1.0.0-alpha.177

## @lunora/cli [1.0.0-alpha.259](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.258...@lunora/cli@1.0.0-alpha.259) (2026-09-19)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.140
* **@lunora/codegen:** upgraded to 1.0.0-alpha.191
* **@lunora/config:** upgraded to 1.0.0-alpha.226
* **@lunora/mcp:** upgraded to 1.0.0-alpha.147
* **@lunora/seed:** upgraded to 1.0.0-alpha.135
* **@lunora/testing:** upgraded to 1.0.0-alpha.176

## @lunora/cli [1.0.0-alpha.258](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.257...@lunora/cli@1.0.0-alpha.258) (2026-09-19)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.139
* **@lunora/codegen:** upgraded to 1.0.0-alpha.190
* **@lunora/config:** upgraded to 1.0.0-alpha.225
* **@lunora/d1:** upgraded to 1.0.0-alpha.122
* **@lunora/mcp:** upgraded to 1.0.0-alpha.146
* **@lunora/runtime:** upgraded to 1.0.0-alpha.126
* **@lunora/seed:** upgraded to 1.0.0-alpha.134
* **@lunora/testing:** upgraded to 1.0.0-alpha.175

## @lunora/cli [1.0.0-alpha.257](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.256...@lunora/cli@1.0.0-alpha.257) (2026-09-13)


### Dependencies

* **@lunora/bindings:** upgraded to 1.0.0-alpha.64
* **@lunora/codegen:** upgraded to 1.0.0-alpha.189
* **@lunora/config:** upgraded to 1.0.0-alpha.224
* **@lunora/mcp:** upgraded to 1.0.0-alpha.145
* **@lunora/runtime:** upgraded to 1.0.0-alpha.125

## @lunora/cli [1.0.0-alpha.256](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.255...@lunora/cli@1.0.0-alpha.256) (2026-09-13)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.138
* **@lunora/bindings:** upgraded to 1.0.0-alpha.63
* **@lunora/codegen:** upgraded to 1.0.0-alpha.188
* **@lunora/config:** upgraded to 1.0.0-alpha.223
* **@lunora/container:** upgraded to 1.0.0-alpha.52
* **@lunora/d1:** upgraded to 1.0.0-alpha.121
* **@lunora/errors:** upgraded to 1.0.0-alpha.39
* **@lunora/mcp:** upgraded to 1.0.0-alpha.144
* **@lunora/runtime:** upgraded to 1.0.0-alpha.124
* **@lunora/seed:** upgraded to 1.0.0-alpha.133
* **@lunora/testing:** upgraded to 1.0.0-alpha.174

## @lunora/cli [1.0.0-alpha.255](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.254...@lunora/cli@1.0.0-alpha.255) (2026-09-13)

### Bug Fixes

* close template, CLI and reference drift ([#750](https://github.com/anolilab/lunora/issues/750)) ([a5188b5](https://github.com/anolilab/lunora/commit/a5188b5927b5e9233dab40c9521a62ca332c38cf))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.137
* **@lunora/bindings:** upgraded to 1.0.0-alpha.62
* **@lunora/codegen:** upgraded to 1.0.0-alpha.187
* **@lunora/config:** upgraded to 1.0.0-alpha.222
* **@lunora/container:** upgraded to 1.0.0-alpha.51
* **@lunora/d1:** upgraded to 1.0.0-alpha.120
* **@lunora/errors:** upgraded to 1.0.0-alpha.38
* **@lunora/mcp:** upgraded to 1.0.0-alpha.143
* **@lunora/runtime:** upgraded to 1.0.0-alpha.123
* **@lunora/seed:** upgraded to 1.0.0-alpha.132
* **@lunora/testing:** upgraded to 1.0.0-alpha.173

## @lunora/cli [1.0.0-alpha.254](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.253...@lunora/cli@1.0.0-alpha.254) (2026-09-13)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.136
* **@lunora/bindings:** upgraded to 1.0.0-alpha.61
* **@lunora/codegen:** upgraded to 1.0.0-alpha.186
* **@lunora/config:** upgraded to 1.0.0-alpha.221
* **@lunora/container:** upgraded to 1.0.0-alpha.50
* **@lunora/d1:** upgraded to 1.0.0-alpha.119
* **@lunora/errors:** upgraded to 1.0.0-alpha.37
* **@lunora/mcp:** upgraded to 1.0.0-alpha.142
* **@lunora/runtime:** upgraded to 1.0.0-alpha.122
* **@lunora/seed:** upgraded to 1.0.0-alpha.131
* **@lunora/testing:** upgraded to 1.0.0-alpha.172

## @lunora/cli [1.0.0-alpha.253](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.252...@lunora/cli@1.0.0-alpha.253) (2026-09-12)

### ⚠ BREAKING CHANGES

* `NodePgLike`, `PostgresJsLike` and `Mysql2Like` declare their
members with method syntax and an explicit `this: void`. An implementation that
assigned a bare arrow property still satisfies them; code that aliased the
member type keeps working.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

### Bug Fixes

* four defects found by building a SaaS kit on the packages ([#736](https://github.com/anolilab/lunora/issues/736)) ([3a92fed](https://github.com/anolilab/lunora/commit/3a92fedd31d7571ccbdc1b4589131758f579a938)), closes [#539](https://github.com/anolilab/lunora/issues/539) [#541](https://github.com/anolilab/lunora/issues/541)
* unbreak the first five minutes of a new project ([#746](https://github.com/anolilab/lunora/issues/746)) ([9915245](https://github.com/anolilab/lunora/commit/9915245c32e6891f098ebece5a3243f5fa5d3c5d))

### Documentation

* **cli:** name the files these two checks read ([#742](https://github.com/anolilab/lunora/issues/742)) ([081f76b](https://github.com/anolilab/lunora/commit/081f76bc709ef38730f6d566cf9f8d57beca35de))

## @lunora/cli [1.0.0-alpha.252](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.251...@lunora/cli@1.0.0-alpha.252) (2026-09-12)

### Bug Fixes

* **codegen,advisor:** drop the OCC-retry claim from advisories ([#710](https://github.com/anolilab/lunora/issues/710)) ([e5b7734](https://github.com/anolilab/lunora/commit/e5b77343804dc5e0683233bb9547ad5ba4ed3624))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.133
* **@lunora/codegen:** upgraded to 1.0.0-alpha.183
* **@lunora/config:** upgraded to 1.0.0-alpha.219

## @lunora/cli [1.0.0-alpha.251](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.250...@lunora/cli@1.0.0-alpha.251) (2026-09-12)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.132
* **@lunora/bindings:** upgraded to 1.0.0-alpha.59
* **@lunora/codegen:** upgraded to 1.0.0-alpha.182
* **@lunora/config:** upgraded to 1.0.0-alpha.218
* **@lunora/d1:** upgraded to 1.0.0-alpha.117
* **@lunora/mcp:** upgraded to 1.0.0-alpha.139
* **@lunora/runtime:** upgraded to 1.0.0-alpha.119
* **@lunora/seed:** upgraded to 1.0.0-alpha.128
* **@lunora/testing:** upgraded to 1.0.0-alpha.169

## @lunora/cli [1.0.0-alpha.250](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.249...@lunora/cli@1.0.0-alpha.250) (2026-09-12)

### Bug Fixes

* **ci:** read the worker-size measurement from the json envelope ([#724](https://github.com/anolilab/lunora/issues/724)) ([2563840](https://github.com/anolilab/lunora/commit/256384003fb3f052d0be782bf857847128c92a2d))
* **client:** separate an unreachable session from no session ([#723](https://github.com/anolilab/lunora/issues/723)) ([c4a540b](https://github.com/anolilab/lunora/commit/c4a540b5aab79d58f3c4863651f729a0a1564856))

### Documentation

* align package docs with the shipped api ([#706](https://github.com/anolilab/lunora/issues/706)) ([40c24b7](https://github.com/anolilab/lunora/commit/40c24b7218d1326ced4d73c8961c6e339d89f562))
* **cli,runtime:** name the commands these comments describe ([#700](https://github.com/anolilab/lunora/issues/700)) ([b4f7d98](https://github.com/anolilab/lunora/commit/b4f7d9842b611a23c1bb720b923d4e25f4148ede))
* **sdks,templates,registry:** correct stale claims ([#708](https://github.com/anolilab/lunora/issues/708)) ([ebad61a](https://github.com/anolilab/lunora/commit/ebad61a6505150f96ea139eb24ab39893158e58b))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.130
* **@lunora/codegen:** upgraded to 1.0.0-alpha.180
* **@lunora/config:** upgraded to 1.0.0-alpha.217
* **@lunora/mcp:** upgraded to 1.0.0-alpha.137
* **@lunora/runtime:** upgraded to 1.0.0-alpha.117

## @lunora/cli [1.0.0-alpha.249](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.248...@lunora/cli@1.0.0-alpha.249) (2026-09-12)

### ⚠ BREAKING CHANGES

* **client:** `OutboxMutation` gains an optional `onRejected`. A sink that
ignores it behaves exactly as before; one that owns replay should invoke it on a
permanent rejection or optimistic values outlive rejected writes.


Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

Co-authored-by: Claude Opus 5 <noreply@anthropic.com>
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

### Bug Fixes

* **client:** roll back an outbox write's optimistic patch ([#717](https://github.com/anolilab/lunora/issues/717)) ([c8c2fe5](https://github.com/anolilab/lunora/commit/c8c2fe55f9833f15532b9f843c6f47d9549606ce))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.128
* **@lunora/bindings:** upgraded to 1.0.0-alpha.57
* **@lunora/codegen:** upgraded to 1.0.0-alpha.179
* **@lunora/config:** upgraded to 1.0.0-alpha.216
* **@lunora/container:** upgraded to 1.0.0-alpha.49
* **@lunora/d1:** upgraded to 1.0.0-alpha.116
* **@lunora/errors:** upgraded to 1.0.0-alpha.36
* **@lunora/mcp:** upgraded to 1.0.0-alpha.136
* **@lunora/runtime:** upgraded to 1.0.0-alpha.116
* **@lunora/seed:** upgraded to 1.0.0-alpha.127
* **@lunora/testing:** upgraded to 1.0.0-alpha.167

## @lunora/cli [1.0.0-alpha.248](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.247...@lunora/cli@1.0.0-alpha.248) (2026-09-12)

### Documentation

* **cli:** give registry build the --from it requires ([#709](https://github.com/anolilab/lunora/issues/709)) ([6fc3efd](https://github.com/anolilab/lunora/commit/6fc3efdd35811051357b4f69c0171e19a98c8903))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.127
* **@lunora/codegen:** upgraded to 1.0.0-alpha.178
* **@lunora/config:** upgraded to 1.0.0-alpha.215
* **@lunora/mcp:** upgraded to 1.0.0-alpha.135
* **@lunora/runtime:** upgraded to 1.0.0-alpha.115
* **@lunora/seed:** upgraded to 1.0.0-alpha.126
* **@lunora/testing:** upgraded to 1.0.0-alpha.166

## @lunora/cli [1.0.0-alpha.247](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.246...@lunora/cli@1.0.0-alpha.247) (2026-09-11)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.126
* **@lunora/codegen:** upgraded to 1.0.0-alpha.177
* **@lunora/config:** upgraded to 1.0.0-alpha.214
* **@lunora/mcp:** upgraded to 1.0.0-alpha.134
* **@lunora/runtime:** upgraded to 1.0.0-alpha.114
* **@lunora/seed:** upgraded to 1.0.0-alpha.125
* **@lunora/testing:** upgraded to 1.0.0-alpha.165

## @lunora/cli [1.0.0-alpha.246](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.245...@lunora/cli@1.0.0-alpha.246) (2026-09-11)

### Features

* **cli:** add dev --inspector-port ([#691](https://github.com/anolilab/lunora/issues/691)) ([326fd4e](https://github.com/anolilab/lunora/commit/326fd4e3297577dca824a96d363bd32904bb4f2b))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.125
* **@lunora/codegen:** upgraded to 1.0.0-alpha.176
* **@lunora/config:** upgraded to 1.0.0-alpha.213
* **@lunora/mcp:** upgraded to 1.0.0-alpha.133
* **@lunora/runtime:** upgraded to 1.0.0-alpha.113
* **@lunora/seed:** upgraded to 1.0.0-alpha.124
* **@lunora/testing:** upgraded to 1.0.0-alpha.164

## @lunora/cli [1.0.0-alpha.245](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.244...@lunora/cli@1.0.0-alpha.245) (2026-09-10)

### Features

* **config,cli:** flag a missing CPU cap and R2 lifecycle rule ([#683](https://github.com/anolilab/lunora/issues/683)) ([b3efd19](https://github.com/anolilab/lunora/commit/b3efd196d475b61175a24da6704a2d43999392d3))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.124
* **@lunora/bindings:** upgraded to 1.0.0-alpha.56
* **@lunora/codegen:** upgraded to 1.0.0-alpha.175
* **@lunora/config:** upgraded to 1.0.0-alpha.212
* **@lunora/d1:** upgraded to 1.0.0-alpha.115
* **@lunora/mcp:** upgraded to 1.0.0-alpha.132
* **@lunora/runtime:** upgraded to 1.0.0-alpha.112
* **@lunora/seed:** upgraded to 1.0.0-alpha.123
* **@lunora/testing:** upgraded to 1.0.0-alpha.163

## @lunora/cli [1.0.0-alpha.244](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.243...@lunora/cli@1.0.0-alpha.244) (2026-09-10)

### Bug Fixes

* **config,cli,vite:** close the fail-open holes in the entry export check ([#677](https://github.com/anolilab/lunora/issues/677)) ([ccec4b7](https://github.com/anolilab/lunora/commit/ccec4b732fed0c208be896c12ce5fede0203320c)), closes [#653](https://github.com/anolilab/lunora/issues/653) [#652](https://github.com/anolilab/lunora/issues/652) [#678](https://github.com/anolilab/lunora/issues/678)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.123
* **@lunora/codegen:** upgraded to 1.0.0-alpha.174
* **@lunora/config:** upgraded to 1.0.0-alpha.211
* **@lunora/mcp:** upgraded to 1.0.0-alpha.131
* **@lunora/runtime:** upgraded to 1.0.0-alpha.111
* **@lunora/seed:** upgraded to 1.0.0-alpha.122
* **@lunora/testing:** upgraded to 1.0.0-alpha.162

## @lunora/cli [1.0.0-alpha.243](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.242...@lunora/cli@1.0.0-alpha.243) (2026-09-08)

### Bug Fixes

* **config,cli,nuxt:** decide build-time gates on code, not on comments ([#675](https://github.com/anolilab/lunora/issues/675)) ([394954b](https://github.com/anolilab/lunora/commit/394954b4191d89e57c2175c014911a226bae9201))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.122
* **@lunora/codegen:** upgraded to 1.0.0-alpha.173
* **@lunora/config:** upgraded to 1.0.0-alpha.210
* **@lunora/mcp:** upgraded to 1.0.0-alpha.130
* **@lunora/runtime:** upgraded to 1.0.0-alpha.110
* **@lunora/seed:** upgraded to 1.0.0-alpha.121
* **@lunora/testing:** upgraded to 1.0.0-alpha.161

## @lunora/cli [1.0.0-alpha.242](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.241...@lunora/cli@1.0.0-alpha.242) (2026-09-08)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.121
* **@lunora/codegen:** upgraded to 1.0.0-alpha.172
* **@lunora/config:** upgraded to 1.0.0-alpha.209
* **@lunora/mcp:** upgraded to 1.0.0-alpha.129
* **@lunora/runtime:** upgraded to 1.0.0-alpha.109
* **@lunora/seed:** upgraded to 1.0.0-alpha.120
* **@lunora/testing:** upgraded to 1.0.0-alpha.160

## @lunora/cli [1.0.0-alpha.241](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.240...@lunora/cli@1.0.0-alpha.241) (2026-09-08)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.120
* **@lunora/codegen:** upgraded to 1.0.0-alpha.171
* **@lunora/config:** upgraded to 1.0.0-alpha.208
* **@lunora/mcp:** upgraded to 1.0.0-alpha.128
* **@lunora/runtime:** upgraded to 1.0.0-alpha.108
* **@lunora/seed:** upgraded to 1.0.0-alpha.119
* **@lunora/testing:** upgraded to 1.0.0-alpha.159

## @lunora/cli [1.0.0-alpha.240](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.239...@lunora/cli@1.0.0-alpha.240) (2026-09-08)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.119
* **@lunora/bindings:** upgraded to 1.0.0-alpha.55
* **@lunora/codegen:** upgraded to 1.0.0-alpha.170
* **@lunora/config:** upgraded to 1.0.0-alpha.207
* **@lunora/d1:** upgraded to 1.0.0-alpha.114
* **@lunora/mcp:** upgraded to 1.0.0-alpha.127
* **@lunora/runtime:** upgraded to 1.0.0-alpha.107
* **@lunora/seed:** upgraded to 1.0.0-alpha.118
* **@lunora/testing:** upgraded to 1.0.0-alpha.158

## @lunora/cli [1.0.0-alpha.239](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.238...@lunora/cli@1.0.0-alpha.239) (2026-09-08)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.118
* **@lunora/codegen:** upgraded to 1.0.0-alpha.169
* **@lunora/config:** upgraded to 1.0.0-alpha.206
* **@lunora/mcp:** upgraded to 1.0.0-alpha.126
* **@lunora/runtime:** upgraded to 1.0.0-alpha.106
* **@lunora/seed:** upgraded to 1.0.0-alpha.117
* **@lunora/testing:** upgraded to 1.0.0-alpha.157

## @lunora/cli [1.0.0-alpha.238](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.237...@lunora/cli@1.0.0-alpha.238) (2026-09-08)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.117
* **@lunora/codegen:** upgraded to 1.0.0-alpha.168
* **@lunora/config:** upgraded to 1.0.0-alpha.205
* **@lunora/mcp:** upgraded to 1.0.0-alpha.125
* **@lunora/runtime:** upgraded to 1.0.0-alpha.105
* **@lunora/seed:** upgraded to 1.0.0-alpha.116
* **@lunora/testing:** upgraded to 1.0.0-alpha.156

## @lunora/cli [1.0.0-alpha.237](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.236...@lunora/cli@1.0.0-alpha.237) (2026-09-07)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.116
* **@lunora/codegen:** upgraded to 1.0.0-alpha.167
* **@lunora/config:** upgraded to 1.0.0-alpha.204
* **@lunora/mcp:** upgraded to 1.0.0-alpha.124
* **@lunora/runtime:** upgraded to 1.0.0-alpha.104
* **@lunora/seed:** upgraded to 1.0.0-alpha.115
* **@lunora/testing:** upgraded to 1.0.0-alpha.155

## @lunora/cli [1.0.0-alpha.236](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.235...@lunora/cli@1.0.0-alpha.236) (2026-09-07)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.166
* **@lunora/config:** upgraded to 1.0.0-alpha.203
* **@lunora/d1:** upgraded to 1.0.0-alpha.113
* **@lunora/mcp:** upgraded to 1.0.0-alpha.123
* **@lunora/runtime:** upgraded to 1.0.0-alpha.103
* **@lunora/seed:** upgraded to 1.0.0-alpha.114
* **@lunora/testing:** upgraded to 1.0.0-alpha.154

## @lunora/cli [1.0.0-alpha.235](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.234...@lunora/cli@1.0.0-alpha.235) (2026-09-07)

### Bug Fixes

* **config:** fail validation on a Durable Object class the worker entry does not export ([#653](https://github.com/anolilab/lunora/issues/653)) ([b7ddc20](https://github.com/anolilab/lunora/commit/b7ddc2091e362ee4c592e3113f01e4fe5e89d378))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.202

## @lunora/cli [1.0.0-alpha.234](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.233...@lunora/cli@1.0.0-alpha.234) (2026-09-07)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.115
* **@lunora/bindings:** upgraded to 1.0.0-alpha.54
* **@lunora/codegen:** upgraded to 1.0.0-alpha.165
* **@lunora/config:** upgraded to 1.0.0-alpha.201
* **@lunora/container:** upgraded to 1.0.0-alpha.48
* **@lunora/d1:** upgraded to 1.0.0-alpha.112
* **@lunora/errors:** upgraded to 1.0.0-alpha.35
* **@lunora/mcp:** upgraded to 1.0.0-alpha.122
* **@lunora/runtime:** upgraded to 1.0.0-alpha.102
* **@lunora/seed:** upgraded to 1.0.0-alpha.113
* **@lunora/testing:** upgraded to 1.0.0-alpha.153

## @lunora/cli [1.0.0-alpha.233](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.232...@lunora/cli@1.0.0-alpha.233) (2026-09-07)

### Bug Fixes

* **config:** warn when a SchedulerDO has no LUNORA_ORIGIN_URL ([#646](https://github.com/anolilab/lunora/issues/646)) ([e8c55c7](https://github.com/anolilab/lunora/commit/e8c55c7aa493e6684a7a57facc7928c72bb530e0))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.200
* **@lunora/mcp:** upgraded to 1.0.0-alpha.121
* **@lunora/runtime:** upgraded to 1.0.0-alpha.101

## @lunora/cli [1.0.0-alpha.232](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.231...@lunora/cli@1.0.0-alpha.232) (2026-09-06)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.164
* **@lunora/config:** upgraded to 1.0.0-alpha.199
* **@lunora/mcp:** upgraded to 1.0.0-alpha.120
* **@lunora/runtime:** upgraded to 1.0.0-alpha.100

## @lunora/cli [1.0.0-alpha.231](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.230...@lunora/cli@1.0.0-alpha.231) (2026-09-06)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.114
* **@lunora/codegen:** upgraded to 1.0.0-alpha.162
* **@lunora/config:** upgraded to 1.0.0-alpha.198
* **@lunora/seed:** upgraded to 1.0.0-alpha.112
* **@lunora/testing:** upgraded to 1.0.0-alpha.151

## @lunora/cli [1.0.0-alpha.230](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.229...@lunora/cli@1.0.0-alpha.230) (2026-09-06)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.113
* **@lunora/codegen:** upgraded to 1.0.0-alpha.161
* **@lunora/config:** upgraded to 1.0.0-alpha.197
* **@lunora/mcp:** upgraded to 1.0.0-alpha.118
* **@lunora/runtime:** upgraded to 1.0.0-alpha.98
* **@lunora/seed:** upgraded to 1.0.0-alpha.111
* **@lunora/testing:** upgraded to 1.0.0-alpha.150

## @lunora/cli [1.0.0-alpha.229](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.228...@lunora/cli@1.0.0-alpha.229) (2026-09-06)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.112
* **@lunora/bindings:** upgraded to 1.0.0-alpha.52
* **@lunora/codegen:** upgraded to 1.0.0-alpha.160
* **@lunora/config:** upgraded to 1.0.0-alpha.196
* **@lunora/container:** upgraded to 1.0.0-alpha.46
* **@lunora/d1:** upgraded to 1.0.0-alpha.111
* **@lunora/errors:** upgraded to 1.0.0-alpha.33
* **@lunora/mcp:** upgraded to 1.0.0-alpha.117
* **@lunora/runtime:** upgraded to 1.0.0-alpha.97
* **@lunora/seed:** upgraded to 1.0.0-alpha.110
* **@lunora/testing:** upgraded to 1.0.0-alpha.149

## @lunora/cli [1.0.0-alpha.228](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.227...@lunora/cli@1.0.0-alpha.228) (2026-09-05)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.111
* **@lunora/bindings:** upgraded to 1.0.0-alpha.51
* **@lunora/codegen:** upgraded to 1.0.0-alpha.159
* **@lunora/config:** upgraded to 1.0.0-alpha.195
* **@lunora/d1:** upgraded to 1.0.0-alpha.110
* **@lunora/mcp:** upgraded to 1.0.0-alpha.116
* **@lunora/runtime:** upgraded to 1.0.0-alpha.96
* **@lunora/seed:** upgraded to 1.0.0-alpha.109
* **@lunora/testing:** upgraded to 1.0.0-alpha.148

## @lunora/cli [1.0.0-alpha.227](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.226...@lunora/cli@1.0.0-alpha.227) (2026-09-05)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.194
* **@lunora/mcp:** upgraded to 1.0.0-alpha.115
* **@lunora/runtime:** upgraded to 1.0.0-alpha.95

## @lunora/cli [1.0.0-alpha.226](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.225...@lunora/cli@1.0.0-alpha.226) (2026-09-05)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.110
* **@lunora/bindings:** upgraded to 1.0.0-alpha.50
* **@lunora/codegen:** upgraded to 1.0.0-alpha.158
* **@lunora/config:** upgraded to 1.0.0-alpha.193
* **@lunora/container:** upgraded to 1.0.0-alpha.45
* **@lunora/d1:** upgraded to 1.0.0-alpha.109
* **@lunora/errors:** upgraded to 1.0.0-alpha.32
* **@lunora/mcp:** upgraded to 1.0.0-alpha.114
* **@lunora/runtime:** upgraded to 1.0.0-alpha.94
* **@lunora/seed:** upgraded to 1.0.0-alpha.108
* **@lunora/testing:** upgraded to 1.0.0-alpha.147

## @lunora/cli [1.0.0-alpha.225](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.224...@lunora/cli@1.0.0-alpha.225) (2026-09-05)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.192
* **@lunora/mcp:** upgraded to 1.0.0-alpha.113
* **@lunora/runtime:** upgraded to 1.0.0-alpha.93

## @lunora/cli [1.0.0-alpha.224](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.223...@lunora/cli@1.0.0-alpha.224) (2026-09-04)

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


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.191
* **@lunora/d1:** upgraded to 1.0.0-alpha.108
* **@lunora/mcp:** upgraded to 1.0.0-alpha.112

## @lunora/cli [1.0.0-alpha.223](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.222...@lunora/cli@1.0.0-alpha.223) (2026-09-04)


### Dependencies

* **@lunora/bindings:** upgraded to 1.0.0-alpha.49
* **@lunora/codegen:** upgraded to 1.0.0-alpha.157
* **@lunora/config:** upgraded to 1.0.0-alpha.190
* **@lunora/container:** upgraded to 1.0.0-alpha.44
* **@lunora/d1:** upgraded to 1.0.0-alpha.107
* **@lunora/mcp:** upgraded to 1.0.0-alpha.111
* **@lunora/runtime:** upgraded to 1.0.0-alpha.92
* **@lunora/seed:** upgraded to 1.0.0-alpha.107
* **@lunora/testing:** upgraded to 1.0.0-alpha.146

## @lunora/cli [1.0.0-alpha.222](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.221...@lunora/cli@1.0.0-alpha.222) (2026-09-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.156
* **@lunora/config:** upgraded to 1.0.0-alpha.189
* **@lunora/seed:** upgraded to 1.0.0-alpha.106
* **@lunora/testing:** upgraded to 1.0.0-alpha.145

## @lunora/cli [1.0.0-alpha.221](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.220...@lunora/cli@1.0.0-alpha.221) (2026-09-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.154
* **@lunora/config:** upgraded to 1.0.0-alpha.188
* **@lunora/container:** upgraded to 1.0.0-alpha.42
* **@lunora/mcp:** upgraded to 1.0.0-alpha.109

## @lunora/cli [1.0.0-alpha.220](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.219...@lunora/cli@1.0.0-alpha.220) (2026-09-03)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.108
* **@lunora/codegen:** upgraded to 1.0.0-alpha.153
* **@lunora/config:** upgraded to 1.0.0-alpha.187
* **@lunora/mcp:** upgraded to 1.0.0-alpha.108
* **@lunora/seed:** upgraded to 1.0.0-alpha.104

## @lunora/cli [1.0.0-alpha.219](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.218...@lunora/cli@1.0.0-alpha.219) (2026-09-03)

### Bug Fixes

* audit rounds 14-16 ([#586](https://github.com/anolilab/lunora/issues/586)) ([6a09b74](https://github.com/anolilab/lunora/commit/6a09b746cfc9fb36f451c208b7a1c3eac16e56f4))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.107
* **@lunora/codegen:** upgraded to 1.0.0-alpha.152
* **@lunora/config:** upgraded to 1.0.0-alpha.186
* **@lunora/d1:** upgraded to 1.0.0-alpha.105
* **@lunora/mcp:** upgraded to 1.0.0-alpha.107
* **@lunora/runtime:** upgraded to 1.0.0-alpha.90
* **@lunora/seed:** upgraded to 1.0.0-alpha.103
* **@lunora/testing:** upgraded to 1.0.0-alpha.143

## @lunora/cli [1.0.0-alpha.218](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.217...@lunora/cli@1.0.0-alpha.218) (2026-09-03)

### ⚠ BREAKING CHANGES

* 34 public API changes across mail, storage, payment, replica,
studio, workflow, agent, codegen, cli and the shard runtime. The full list is in

### Bug Fixes

* audit rounds 7-11 ([#579](https://github.com/anolilab/lunora/issues/579)) ([224a42a](https://github.com/anolilab/lunora/commit/224a42a741f524e0110da55917c79fd08c90a885))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.106
* **@lunora/bindings:** upgraded to 1.0.0-alpha.47
* **@lunora/codegen:** upgraded to 1.0.0-alpha.151
* **@lunora/config:** upgraded to 1.0.0-alpha.185
* **@lunora/container:** upgraded to 1.0.0-alpha.41
* **@lunora/d1:** upgraded to 1.0.0-alpha.104
* **@lunora/errors:** upgraded to 1.0.0-alpha.30
* **@lunora/mcp:** upgraded to 1.0.0-alpha.106
* **@lunora/runtime:** upgraded to 1.0.0-alpha.89
* **@lunora/seed:** upgraded to 1.0.0-alpha.102
* **@lunora/testing:** upgraded to 1.0.0-alpha.142

## @lunora/cli [1.0.0-alpha.217](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.216...@lunora/cli@1.0.0-alpha.217) (2026-09-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.150
* **@lunora/config:** upgraded to 1.0.0-alpha.184
* **@lunora/seed:** upgraded to 1.0.0-alpha.101
* **@lunora/testing:** upgraded to 1.0.0-alpha.141

## @lunora/cli [1.0.0-alpha.216](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.215...@lunora/cli@1.0.0-alpha.216) (2026-09-02)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.105
* **@lunora/bindings:** upgraded to 1.0.0-alpha.46
* **@lunora/codegen:** upgraded to 1.0.0-alpha.149
* **@lunora/config:** upgraded to 1.0.0-alpha.183
* **@lunora/container:** upgraded to 1.0.0-alpha.40
* **@lunora/d1:** upgraded to 1.0.0-alpha.103
* **@lunora/errors:** upgraded to 1.0.0-alpha.29
* **@lunora/mcp:** upgraded to 1.0.0-alpha.105
* **@lunora/runtime:** upgraded to 1.0.0-alpha.88
* **@lunora/seed:** upgraded to 1.0.0-alpha.100
* **@lunora/testing:** upgraded to 1.0.0-alpha.140

## @lunora/cli [1.0.0-alpha.215](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.214...@lunora/cli@1.0.0-alpha.215) (2026-09-01)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.104
* **@lunora/bindings:** upgraded to 1.0.0-alpha.45
* **@lunora/codegen:** upgraded to 1.0.0-alpha.148
* **@lunora/config:** upgraded to 1.0.0-alpha.182
* **@lunora/container:** upgraded to 1.0.0-alpha.39
* **@lunora/d1:** upgraded to 1.0.0-alpha.102
* **@lunora/errors:** upgraded to 1.0.0-alpha.28
* **@lunora/mcp:** upgraded to 1.0.0-alpha.104
* **@lunora/runtime:** upgraded to 1.0.0-alpha.87
* **@lunora/seed:** upgraded to 1.0.0-alpha.99
* **@lunora/testing:** upgraded to 1.0.0-alpha.139

## @lunora/cli [1.0.0-alpha.214](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.213...@lunora/cli@1.0.0-alpha.214) (2026-09-01)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.103
* **@lunora/codegen:** upgraded to 1.0.0-alpha.147
* **@lunora/config:** upgraded to 1.0.0-alpha.181
* **@lunora/d1:** upgraded to 1.0.0-alpha.101
* **@lunora/mcp:** upgraded to 1.0.0-alpha.103
* **@lunora/runtime:** upgraded to 1.0.0-alpha.86
* **@lunora/seed:** upgraded to 1.0.0-alpha.98
* **@lunora/testing:** upgraded to 1.0.0-alpha.138

## @lunora/cli [1.0.0-alpha.213](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.212...@lunora/cli@1.0.0-alpha.213) (2026-09-01)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.102
* **@lunora/bindings:** upgraded to 1.0.0-alpha.44
* **@lunora/codegen:** upgraded to 1.0.0-alpha.146
* **@lunora/config:** upgraded to 1.0.0-alpha.180
* **@lunora/container:** upgraded to 1.0.0-alpha.38
* **@lunora/d1:** upgraded to 1.0.0-alpha.100
* **@lunora/errors:** upgraded to 1.0.0-alpha.27
* **@lunora/mcp:** upgraded to 1.0.0-alpha.102
* **@lunora/runtime:** upgraded to 1.0.0-alpha.85
* **@lunora/seed:** upgraded to 1.0.0-alpha.97
* **@lunora/testing:** upgraded to 1.0.0-alpha.137

## @lunora/cli [1.0.0-alpha.212](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.211...@lunora/cli@1.0.0-alpha.212) (2026-08-31)

### Bug Fixes

* **codegen:** carry each drift change's remediation on the change union ([#535](https://github.com/anolilab/lunora/issues/535)) ([07b4db6](https://github.com/anolilab/lunora/commit/07b4db603b96ed5c8c675f6c39867da6f7ef8a88))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.145
* **@lunora/config:** upgraded to 1.0.0-alpha.179

## @lunora/cli [1.0.0-alpha.211](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.210...@lunora/cli@1.0.0-alpha.211) (2026-08-31)

### Bug Fixes

* close the silent-success class across all 55 packages ([#536](https://github.com/anolilab/lunora/issues/536)) ([dad6b74](https://github.com/anolilab/lunora/commit/dad6b74b79dd336b13f0b922a6ab32d3345c9657))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.101
* **@lunora/bindings:** upgraded to 1.0.0-alpha.43
* **@lunora/codegen:** upgraded to 1.0.0-alpha.144
* **@lunora/config:** upgraded to 1.0.0-alpha.178
* **@lunora/d1:** upgraded to 1.0.0-alpha.99
* **@lunora/mcp:** upgraded to 1.0.0-alpha.101
* **@lunora/runtime:** upgraded to 1.0.0-alpha.84
* **@lunora/seed:** upgraded to 1.0.0-alpha.96
* **@lunora/testing:** upgraded to 1.0.0-alpha.136

## @lunora/cli [1.0.0-alpha.210](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.209...@lunora/cli@1.0.0-alpha.210) (2026-08-30)

### Bug Fixes

* **cli:** teach the linter about generated output from codegen, not just init ([#534](https://github.com/anolilab/lunora/issues/534)) ([79781e7](https://github.com/anolilab/lunora/commit/79781e7c86a583ee5bfe8f399cc071f486f7d208)), closes [#516](https://github.com/anolilab/lunora/issues/516)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.177
* **@lunora/mcp:** upgraded to 1.0.0-alpha.100
* **@lunora/runtime:** upgraded to 1.0.0-alpha.83

## @lunora/cli [1.0.0-alpha.209](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.208...@lunora/cli@1.0.0-alpha.209) (2026-08-30)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.100
* **@lunora/codegen:** upgraded to 1.0.0-alpha.143
* **@lunora/config:** upgraded to 1.0.0-alpha.176
* **@lunora/mcp:** upgraded to 1.0.0-alpha.99
* **@lunora/runtime:** upgraded to 1.0.0-alpha.82
* **@lunora/seed:** upgraded to 1.0.0-alpha.95
* **@lunora/testing:** upgraded to 1.0.0-alpha.135

## @lunora/cli [1.0.0-alpha.208](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.207...@lunora/cli@1.0.0-alpha.208) (2026-08-30)

### Code Refactoring

* **cli:** one pre-deploy pipeline, shared by prepare and deploy ([#529](https://github.com/anolilab/lunora/issues/529)) ([9242050](https://github.com/anolilab/lunora/commit/9242050be98fd9f7317af35e622cf16cb5ecfa09))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.142
* **@lunora/config:** upgraded to 1.0.0-alpha.175
* **@lunora/seed:** upgraded to 1.0.0-alpha.94
* **@lunora/testing:** upgraded to 1.0.0-alpha.134

## @lunora/cli [1.0.0-alpha.207](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.206...@lunora/cli@1.0.0-alpha.207) (2026-08-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.141
* **@lunora/config:** upgraded to 1.0.0-alpha.174
* **@lunora/mcp:** upgraded to 1.0.0-alpha.98
* **@lunora/runtime:** upgraded to 1.0.0-alpha.81

## @lunora/cli [1.0.0-alpha.206](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.205...@lunora/cli@1.0.0-alpha.206) (2026-08-29)

### Features

* **cli:** let dev be a participant — readiness signal + binding manifest ([#523](https://github.com/anolilab/lunora/issues/523)) ([5d2c2ab](https://github.com/anolilab/lunora/commit/5d2c2abc56878f9c884115c41731144f6a41fcca))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.99
* **@lunora/bindings:** upgraded to 1.0.0-alpha.42
* **@lunora/codegen:** upgraded to 1.0.0-alpha.140
* **@lunora/config:** upgraded to 1.0.0-alpha.173
* **@lunora/container:** upgraded to 1.0.0-alpha.37
* **@lunora/d1:** upgraded to 1.0.0-alpha.98
* **@lunora/errors:** upgraded to 1.0.0-alpha.26
* **@lunora/mcp:** upgraded to 1.0.0-alpha.97
* **@lunora/runtime:** upgraded to 1.0.0-alpha.80
* **@lunora/seed:** upgraded to 1.0.0-alpha.93
* **@lunora/testing:** upgraded to 1.0.0-alpha.133

## @lunora/cli [1.0.0-alpha.205](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.204...@lunora/cli@1.0.0-alpha.205) (2026-08-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.139
* **@lunora/config:** upgraded to 1.0.0-alpha.172
* **@lunora/d1:** upgraded to 1.0.0-alpha.97
* **@lunora/mcp:** upgraded to 1.0.0-alpha.96

## @lunora/cli [1.0.0-alpha.204](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.203...@lunora/cli@1.0.0-alpha.204) (2026-08-28)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.98
* **@lunora/bindings:** upgraded to 1.0.0-alpha.41
* **@lunora/codegen:** upgraded to 1.0.0-alpha.138
* **@lunora/config:** upgraded to 1.0.0-alpha.171
* **@lunora/container:** upgraded to 1.0.0-alpha.36
* **@lunora/d1:** upgraded to 1.0.0-alpha.96
* **@lunora/errors:** upgraded to 1.0.0-alpha.25
* **@lunora/mcp:** upgraded to 1.0.0-alpha.95
* **@lunora/runtime:** upgraded to 1.0.0-alpha.79
* **@lunora/seed:** upgraded to 1.0.0-alpha.92
* **@lunora/testing:** upgraded to 1.0.0-alpha.132

## @lunora/cli [1.0.0-alpha.203](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.202...@lunora/cli@1.0.0-alpha.203) (2026-08-28)

### Bug Fixes

* **cli,docs:** close three gaps in codegen's contract with the build ([#521](https://github.com/anolilab/lunora/issues/521)) ([b38067a](https://github.com/anolilab/lunora/commit/b38067a82f1931a2e1d9fecd399ad091d25a161c))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.170

## @lunora/cli [1.0.0-alpha.202](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.201...@lunora/cli@1.0.0-alpha.202) (2026-08-28)

### Bug Fixes

* **codegen:** close eight silent-drop gaps in procedure discovery ([#513](https://github.com/anolilab/lunora/issues/513)) ([e393e49](https://github.com/anolilab/lunora/commit/e393e494c0145ad78e0f2b1e27798ed96e7039a3))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.97
* **@lunora/codegen:** upgraded to 1.0.0-alpha.137
* **@lunora/config:** upgraded to 1.0.0-alpha.169
* **@lunora/d1:** upgraded to 1.0.0-alpha.95
* **@lunora/mcp:** upgraded to 1.0.0-alpha.94
* **@lunora/seed:** upgraded to 1.0.0-alpha.91
* **@lunora/testing:** upgraded to 1.0.0-alpha.131

## @lunora/cli [1.0.0-alpha.201](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.200...@lunora/cli@1.0.0-alpha.201) (2026-08-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.136
* **@lunora/config:** upgraded to 1.0.0-alpha.168

## @lunora/cli [1.0.0-alpha.200](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.199...@lunora/cli@1.0.0-alpha.200) (2026-08-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.135
* **@lunora/config:** upgraded to 1.0.0-alpha.167

## @lunora/cli [1.0.0-alpha.199](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.198...@lunora/cli@1.0.0-alpha.199) (2026-08-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.96
* **@lunora/bindings:** upgraded to 1.0.0-alpha.40
* **@lunora/codegen:** upgraded to 1.0.0-alpha.134
* **@lunora/config:** upgraded to 1.0.0-alpha.166
* **@lunora/d1:** upgraded to 1.0.0-alpha.94
* **@lunora/mcp:** upgraded to 1.0.0-alpha.93
* **@lunora/runtime:** upgraded to 1.0.0-alpha.78
* **@lunora/seed:** upgraded to 1.0.0-alpha.90
* **@lunora/testing:** upgraded to 1.0.0-alpha.130

## @lunora/cli [1.0.0-alpha.198](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.197...@lunora/cli@1.0.0-alpha.198) (2026-08-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.95
* **@lunora/codegen:** upgraded to 1.0.0-alpha.133
* **@lunora/config:** upgraded to 1.0.0-alpha.165
* **@lunora/seed:** upgraded to 1.0.0-alpha.89
* **@lunora/testing:** upgraded to 1.0.0-alpha.129

## @lunora/cli [1.0.0-alpha.197](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.196...@lunora/cli@1.0.0-alpha.197) (2026-08-27)

### Bug Fixes

* **codegen,cli:** generated output that compiles, refinements that don't abort the run, and a --no-codegen that takes effect ([#500](https://github.com/anolilab/lunora/issues/500)) ([8500289](https://github.com/anolilab/lunora/commit/85002899c3de93d87e0741869115d89199dfca97))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.132
* **@lunora/config:** upgraded to 1.0.0-alpha.164

## @lunora/cli [1.0.0-alpha.196](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.195...@lunora/cli@1.0.0-alpha.196) (2026-08-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.94
* **@lunora/codegen:** upgraded to 1.0.0-alpha.131
* **@lunora/config:** upgraded to 1.0.0-alpha.163
* **@lunora/d1:** upgraded to 1.0.0-alpha.93
* **@lunora/mcp:** upgraded to 1.0.0-alpha.92
* **@lunora/runtime:** upgraded to 1.0.0-alpha.77
* **@lunora/seed:** upgraded to 1.0.0-alpha.88
* **@lunora/testing:** upgraded to 1.0.0-alpha.128

## @lunora/cli [1.0.0-alpha.195](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.194...@lunora/cli@1.0.0-alpha.195) (2026-08-27)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.92
* **@lunora/mcp:** upgraded to 1.0.0-alpha.91
* **@lunora/testing:** upgraded to 1.0.0-alpha.127

## @lunora/cli [1.0.0-alpha.194](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.193...@lunora/cli@1.0.0-alpha.194) (2026-08-26)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.162
* **@lunora/mcp:** upgraded to 1.0.0-alpha.90

## @lunora/cli [1.0.0-alpha.193](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.192...@lunora/cli@1.0.0-alpha.193) (2026-08-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.130
* **@lunora/config:** upgraded to 1.0.0-alpha.161

## @lunora/cli [1.0.0-alpha.192](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.191...@lunora/cli@1.0.0-alpha.192) (2026-08-26)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.91
* **@lunora/mcp:** upgraded to 1.0.0-alpha.89
* **@lunora/testing:** upgraded to 1.0.0-alpha.126

## @lunora/cli [1.0.0-alpha.191](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.190...@lunora/cli@1.0.0-alpha.191) (2026-08-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.93
* **@lunora/codegen:** upgraded to 1.0.0-alpha.129
* **@lunora/config:** upgraded to 1.0.0-alpha.160
* **@lunora/d1:** upgraded to 1.0.0-alpha.90
* **@lunora/mcp:** upgraded to 1.0.0-alpha.88
* **@lunora/runtime:** upgraded to 1.0.0-alpha.76
* **@lunora/seed:** upgraded to 1.0.0-alpha.87
* **@lunora/testing:** upgraded to 1.0.0-alpha.125

## @lunora/cli [1.0.0-alpha.190](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.189...@lunora/cli@1.0.0-alpha.190) (2026-08-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.92
* **@lunora/codegen:** upgraded to 1.0.0-alpha.128
* **@lunora/config:** upgraded to 1.0.0-alpha.159
* **@lunora/seed:** upgraded to 1.0.0-alpha.86
* **@lunora/testing:** upgraded to 1.0.0-alpha.124

## @lunora/cli [1.0.0-alpha.189](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.188...@lunora/cli@1.0.0-alpha.189) (2026-08-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.91
* **@lunora/codegen:** upgraded to 1.0.0-alpha.127
* **@lunora/config:** upgraded to 1.0.0-alpha.158
* **@lunora/seed:** upgraded to 1.0.0-alpha.85
* **@lunora/testing:** upgraded to 1.0.0-alpha.123

## @lunora/cli [1.0.0-alpha.188](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.187...@lunora/cli@1.0.0-alpha.188) (2026-08-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.90
* **@lunora/bindings:** upgraded to 1.0.0-alpha.39
* **@lunora/codegen:** upgraded to 1.0.0-alpha.126
* **@lunora/config:** upgraded to 1.0.0-alpha.157
* **@lunora/container:** upgraded to 1.0.0-alpha.35
* **@lunora/d1:** upgraded to 1.0.0-alpha.89
* **@lunora/errors:** upgraded to 1.0.0-alpha.24
* **@lunora/mcp:** upgraded to 1.0.0-alpha.87
* **@lunora/runtime:** upgraded to 1.0.0-alpha.75
* **@lunora/seed:** upgraded to 1.0.0-alpha.84
* **@lunora/testing:** upgraded to 1.0.0-alpha.122

## @lunora/cli [1.0.0-alpha.187](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.186...@lunora/cli@1.0.0-alpha.187) (2026-08-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.89
* **@lunora/bindings:** upgraded to 1.0.0-alpha.38
* **@lunora/codegen:** upgraded to 1.0.0-alpha.125
* **@lunora/config:** upgraded to 1.0.0-alpha.156
* **@lunora/container:** upgraded to 1.0.0-alpha.34
* **@lunora/d1:** upgraded to 1.0.0-alpha.88
* **@lunora/errors:** upgraded to 1.0.0-alpha.23
* **@lunora/mcp:** upgraded to 1.0.0-alpha.86
* **@lunora/runtime:** upgraded to 1.0.0-alpha.74
* **@lunora/seed:** upgraded to 1.0.0-alpha.83
* **@lunora/testing:** upgraded to 1.0.0-alpha.121

## @lunora/cli [1.0.0-alpha.186](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.185...@lunora/cli@1.0.0-alpha.186) (2026-08-25)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.88
* **@lunora/bindings:** upgraded to 1.0.0-alpha.37
* **@lunora/codegen:** upgraded to 1.0.0-alpha.124
* **@lunora/config:** upgraded to 1.0.0-alpha.155
* **@lunora/d1:** upgraded to 1.0.0-alpha.87
* **@lunora/mcp:** upgraded to 1.0.0-alpha.85
* **@lunora/runtime:** upgraded to 1.0.0-alpha.73
* **@lunora/seed:** upgraded to 1.0.0-alpha.82
* **@lunora/testing:** upgraded to 1.0.0-alpha.120

## @lunora/cli [1.0.0-alpha.185](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.184...@lunora/cli@1.0.0-alpha.185) (2026-08-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.123
* **@lunora/config:** upgraded to 1.0.0-alpha.154

## @lunora/cli [1.0.0-alpha.184](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.183...@lunora/cli@1.0.0-alpha.184) (2026-08-25)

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
* **studio:** route try-it to the worker ([#466](https://github.com/anolilab/lunora/issues/466)) ([d01a363](https://github.com/anolilab/lunora/commit/d01a3639ee52635df5f94d8190c56c9cd5c34e21))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.87
* **@lunora/bindings:** upgraded to 1.0.0-alpha.36
* **@lunora/codegen:** upgraded to 1.0.0-alpha.122
* **@lunora/config:** upgraded to 1.0.0-alpha.153
* **@lunora/d1:** upgraded to 1.0.0-alpha.86
* **@lunora/mcp:** upgraded to 1.0.0-alpha.84
* **@lunora/runtime:** upgraded to 1.0.0-alpha.72
* **@lunora/seed:** upgraded to 1.0.0-alpha.81
* **@lunora/testing:** upgraded to 1.0.0-alpha.119

## @lunora/cli [1.0.0-alpha.183](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.182...@lunora/cli@1.0.0-alpha.183) (2026-08-24)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.86
* **@lunora/bindings:** upgraded to 1.0.0-alpha.35
* **@lunora/codegen:** upgraded to 1.0.0-alpha.121
* **@lunora/config:** upgraded to 1.0.0-alpha.152
* **@lunora/runtime:** upgraded to 1.0.0-alpha.70
* **@lunora/seed:** upgraded to 1.0.0-alpha.80
* **@lunora/testing:** upgraded to 1.0.0-alpha.117

## @lunora/cli [1.0.0-alpha.182](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.181...@lunora/cli@1.0.0-alpha.182) (2026-08-24)


### Dependencies

* **@lunora/mcp:** upgraded to 1.0.0-alpha.82

## @lunora/cli [1.0.0-alpha.181](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.180...@lunora/cli@1.0.0-alpha.181) (2026-08-24)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.120
* **@lunora/config:** upgraded to 1.0.0-alpha.151
* **@lunora/container:** upgraded to 1.0.0-alpha.33
* **@lunora/seed:** upgraded to 1.0.0-alpha.79

## @lunora/cli [1.0.0-alpha.180](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.179...@lunora/cli@1.0.0-alpha.180) (2026-08-23)

### Bug Fixes

* **cli:** guard sdk vendoring and imports ([#443](https://github.com/anolilab/lunora/issues/443)) ([981a0fa](https://github.com/anolilab/lunora/commit/981a0fabfd9ffd2d6c1d14604694ea8881f15e78))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.85
* **@lunora/bindings:** upgraded to 1.0.0-alpha.33
* **@lunora/codegen:** upgraded to 1.0.0-alpha.119
* **@lunora/config:** upgraded to 1.0.0-alpha.150
* **@lunora/d1:** upgraded to 1.0.0-alpha.84
* **@lunora/mcp:** upgraded to 1.0.0-alpha.81
* **@lunora/runtime:** upgraded to 1.0.0-alpha.69
* **@lunora/seed:** upgraded to 1.0.0-alpha.78
* **@lunora/testing:** upgraded to 1.0.0-alpha.116

## @lunora/cli [1.0.0-alpha.179](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.178...@lunora/cli@1.0.0-alpha.179) (2026-08-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.118
* **@lunora/config:** upgraded to 1.0.0-alpha.149
* **@lunora/mcp:** upgraded to 1.0.0-alpha.80

## @lunora/cli [1.0.0-alpha.178](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.177...@lunora/cli@1.0.0-alpha.178) (2026-08-22)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.148

## @lunora/cli [1.0.0-alpha.177](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.176...@lunora/cli@1.0.0-alpha.177) (2026-08-21)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.83
* **@lunora/mcp:** upgraded to 1.0.0-alpha.79
* **@lunora/testing:** upgraded to 1.0.0-alpha.115

## @lunora/cli [1.0.0-alpha.176](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.175...%40lunora%2Fcli%401.0.0-alpha.176) (2026-08-19)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.117
* **@lunora/config:** upgraded to 1.0.0-alpha.147
* **@lunora/d1:** upgraded to 1.0.0-alpha.82
* **@lunora/mcp:** upgraded to 1.0.0-alpha.78
* **@lunora/testing:** upgraded to 1.0.0-alpha.114

## @lunora/cli [1.0.0-alpha.175](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.174...%40lunora%2Fcli%401.0.0-alpha.175) (2026-08-19)


### Dependencies

* **@lunora/runtime:** upgraded to 1.0.0-alpha.68

## @lunora/cli [1.0.0-alpha.174](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.173...%40lunora%2Fcli%401.0.0-alpha.174) (2026-08-18)

## @lunora/cli [1.0.0-alpha.173](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.172...%40lunora%2Fcli%401.0.0-alpha.173) (2026-08-18)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.116
* **@lunora/config:** upgraded to 1.0.0-alpha.146
* **@lunora/mcp:** upgraded to 1.0.0-alpha.77

## @lunora/cli [1.0.0-alpha.172](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.171...%40lunora%2Fcli%401.0.0-alpha.172) (2026-08-18)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.84
* **@lunora/bindings:** upgraded to 1.0.0-alpha.32
* **@lunora/codegen:** upgraded to 1.0.0-alpha.115
* **@lunora/config:** upgraded to 1.0.0-alpha.145
* **@lunora/d1:** upgraded to 1.0.0-alpha.81
* **@lunora/mcp:** upgraded to 1.0.0-alpha.76
* **@lunora/runtime:** upgraded to 1.0.0-alpha.67
* **@lunora/seed:** upgraded to 1.0.0-alpha.77
* **@lunora/testing:** upgraded to 1.0.0-alpha.113

## @lunora/cli [1.0.0-alpha.171](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.170...%40lunora%2Fcli%401.0.0-alpha.171) (2026-08-18)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.83
* **@lunora/bindings:** upgraded to 1.0.0-alpha.31
* **@lunora/codegen:** upgraded to 1.0.0-alpha.114
* **@lunora/config:** upgraded to 1.0.0-alpha.144
* **@lunora/container:** upgraded to 1.0.0-alpha.32
* **@lunora/d1:** upgraded to 1.0.0-alpha.80
* **@lunora/mcp:** upgraded to 1.0.0-alpha.75
* **@lunora/runtime:** upgraded to 1.0.0-alpha.66
* **@lunora/seed:** upgraded to 1.0.0-alpha.76
* **@lunora/testing:** upgraded to 1.0.0-alpha.112

## @lunora/cli [1.0.0-alpha.170](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.169...%40lunora%2Fcli%401.0.0-alpha.170) (2026-08-18)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.82
* **@lunora/codegen:** upgraded to 1.0.0-alpha.113
* **@lunora/config:** upgraded to 1.0.0-alpha.143
* **@lunora/seed:** upgraded to 1.0.0-alpha.75
* **@lunora/testing:** upgraded to 1.0.0-alpha.111

## @lunora/cli [1.0.0-alpha.169](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.168...%40lunora%2Fcli%401.0.0-alpha.169) (2026-08-18)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.142
* **@lunora/mcp:** upgraded to 1.0.0-alpha.74

## @lunora/cli [1.0.0-alpha.168](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.167...%40lunora%2Fcli%401.0.0-alpha.168) (2026-08-15)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.81
* **@lunora/bindings:** upgraded to 1.0.0-alpha.30
* **@lunora/codegen:** upgraded to 1.0.0-alpha.112
* **@lunora/config:** upgraded to 1.0.0-alpha.141
* **@lunora/d1:** upgraded to 1.0.0-alpha.79
* **@lunora/mcp:** upgraded to 1.0.0-alpha.73
* **@lunora/runtime:** upgraded to 1.0.0-alpha.65
* **@lunora/seed:** upgraded to 1.0.0-alpha.74
* **@lunora/testing:** upgraded to 1.0.0-alpha.110

## @lunora/cli [1.0.0-alpha.167](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.166...%40lunora%2Fcli%401.0.0-alpha.167) (2026-08-14)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.111
* **@lunora/config:** upgraded to 1.0.0-alpha.140
* **@lunora/runtime:** upgraded to 1.0.0-alpha.64

## @lunora/cli [1.0.0-alpha.166](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.165...%40lunora%2Fcli%401.0.0-alpha.166) (2026-08-14)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.80
* **@lunora/bindings:** upgraded to 1.0.0-alpha.29
* **@lunora/codegen:** upgraded to 1.0.0-alpha.110
* **@lunora/config:** upgraded to 1.0.0-alpha.139
* **@lunora/container:** upgraded to 1.0.0-alpha.31
* **@lunora/d1:** upgraded to 1.0.0-alpha.78
* **@lunora/errors:** upgraded to 1.0.0-alpha.22
* **@lunora/mcp:** upgraded to 1.0.0-alpha.72
* **@lunora/runtime:** upgraded to 1.0.0-alpha.63
* **@lunora/seed:** upgraded to 1.0.0-alpha.73
* **@lunora/testing:** upgraded to 1.0.0-alpha.109

## @lunora/cli [1.0.0-alpha.165](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.164...%40lunora%2Fcli%401.0.0-alpha.165) (2026-08-12)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.79
* **@lunora/codegen:** upgraded to 1.0.0-alpha.109
* **@lunora/config:** upgraded to 1.0.0-alpha.138
* **@lunora/mcp:** upgraded to 1.0.0-alpha.71
* **@lunora/seed:** upgraded to 1.0.0-alpha.72
* **@lunora/testing:** upgraded to 1.0.0-alpha.108

## @lunora/cli [1.0.0-alpha.164](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.163...%40lunora%2Fcli%401.0.0-alpha.164) (2026-08-11)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.78
* **@lunora/codegen:** upgraded to 1.0.0-alpha.108
* **@lunora/config:** upgraded to 1.0.0-alpha.137
* **@lunora/d1:** upgraded to 1.0.0-alpha.77
* **@lunora/mcp:** upgraded to 1.0.0-alpha.70
* **@lunora/runtime:** upgraded to 1.0.0-alpha.62
* **@lunora/seed:** upgraded to 1.0.0-alpha.71
* **@lunora/testing:** upgraded to 1.0.0-alpha.107

## @lunora/cli [1.0.0-alpha.163](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.162...%40lunora%2Fcli%401.0.0-alpha.163) (2026-08-11)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.77
* **@lunora/codegen:** upgraded to 1.0.0-alpha.107
* **@lunora/config:** upgraded to 1.0.0-alpha.136
* **@lunora/d1:** upgraded to 1.0.0-alpha.76
* **@lunora/mcp:** upgraded to 1.0.0-alpha.69
* **@lunora/testing:** upgraded to 1.0.0-alpha.106

## @lunora/cli [1.0.0-alpha.162](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.161...%40lunora%2Fcli%401.0.0-alpha.162) (2026-08-11)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.76
* **@lunora/bindings:** upgraded to 1.0.0-alpha.28
* **@lunora/codegen:** upgraded to 1.0.0-alpha.106
* **@lunora/config:** upgraded to 1.0.0-alpha.135
* **@lunora/container:** upgraded to 1.0.0-alpha.30
* **@lunora/d1:** upgraded to 1.0.0-alpha.75
* **@lunora/errors:** upgraded to 1.0.0-alpha.21
* **@lunora/mcp:** upgraded to 1.0.0-alpha.68
* **@lunora/runtime:** upgraded to 1.0.0-alpha.61
* **@lunora/seed:** upgraded to 1.0.0-alpha.70
* **@lunora/testing:** upgraded to 1.0.0-alpha.105

## @lunora/cli [1.0.0-alpha.161](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.160...%40lunora%2Fcli%401.0.0-alpha.161) (2026-08-11)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.105
* **@lunora/config:** upgraded to 1.0.0-alpha.134

## @lunora/cli [1.0.0-alpha.160](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.159...%40lunora%2Fcli%401.0.0-alpha.160) (2026-08-11)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.104
* **@lunora/config:** upgraded to 1.0.0-alpha.133

## @lunora/cli [1.0.0-alpha.159](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.158...%40lunora%2Fcli%401.0.0-alpha.159) (2026-08-10)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.75
* **@lunora/codegen:** upgraded to 1.0.0-alpha.103
* **@lunora/config:** upgraded to 1.0.0-alpha.132
* **@lunora/d1:** upgraded to 1.0.0-alpha.74
* **@lunora/mcp:** upgraded to 1.0.0-alpha.67
* **@lunora/testing:** upgraded to 1.0.0-alpha.104

## @lunora/cli [1.0.0-alpha.158](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.157...%40lunora%2Fcli%401.0.0-alpha.158) (2026-08-10)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.74
* **@lunora/codegen:** upgraded to 1.0.0-alpha.102
* **@lunora/config:** upgraded to 1.0.0-alpha.131
* **@lunora/d1:** upgraded to 1.0.0-alpha.73
* **@lunora/mcp:** upgraded to 1.0.0-alpha.66
* **@lunora/runtime:** upgraded to 1.0.0-alpha.60
* **@lunora/seed:** upgraded to 1.0.0-alpha.69
* **@lunora/testing:** upgraded to 1.0.0-alpha.103

## @lunora/cli [1.0.0-alpha.157](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.156...%40lunora%2Fcli%401.0.0-alpha.157) (2026-08-09)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.73
* **@lunora/bindings:** upgraded to 1.0.0-alpha.25
* **@lunora/codegen:** upgraded to 1.0.0-alpha.101
* **@lunora/config:** upgraded to 1.0.0-alpha.130
* **@lunora/container:** upgraded to 1.0.0-alpha.27
* **@lunora/d1:** upgraded to 1.0.0-alpha.72
* **@lunora/errors:** upgraded to 1.0.0-alpha.18
* **@lunora/mcp:** upgraded to 1.0.0-alpha.65
* **@lunora/runtime:** upgraded to 1.0.0-alpha.59
* **@lunora/seed:** upgraded to 1.0.0-alpha.68
* **@lunora/testing:** upgraded to 1.0.0-alpha.102

## @lunora/cli [1.0.0-alpha.156](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.155...%40lunora%2Fcli%401.0.0-alpha.156) (2026-08-09)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.100
* **@lunora/config:** upgraded to 1.0.0-alpha.129

## @lunora/cli [1.0.0-alpha.155](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.154...%40lunora%2Fcli%401.0.0-alpha.155) (2026-08-09)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.71
* **@lunora/mcp:** upgraded to 1.0.0-alpha.64
* **@lunora/testing:** upgraded to 1.0.0-alpha.101

## @lunora/cli [1.0.0-alpha.154](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.153...%40lunora%2Fcli%401.0.0-alpha.154) (2026-08-09)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.72
* **@lunora/bindings:** upgraded to 1.0.0-alpha.24
* **@lunora/codegen:** upgraded to 1.0.0-alpha.99
* **@lunora/config:** upgraded to 1.0.0-alpha.128
* **@lunora/container:** upgraded to 1.0.0-alpha.26
* **@lunora/d1:** upgraded to 1.0.0-alpha.70
* **@lunora/errors:** upgraded to 1.0.0-alpha.17
* **@lunora/mcp:** upgraded to 1.0.0-alpha.63
* **@lunora/runtime:** upgraded to 1.0.0-alpha.58
* **@lunora/seed:** upgraded to 1.0.0-alpha.67
* **@lunora/testing:** upgraded to 1.0.0-alpha.100

## @lunora/cli [1.0.0-alpha.153](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.152...%40lunora%2Fcli%401.0.0-alpha.153) (2026-08-08)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.98
* **@lunora/config:** upgraded to 1.0.0-alpha.127
* **@lunora/d1:** upgraded to 1.0.0-alpha.69
* **@lunora/mcp:** upgraded to 1.0.0-alpha.62
* **@lunora/testing:** upgraded to 1.0.0-alpha.99

## @lunora/cli [1.0.0-alpha.152](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.151...%40lunora%2Fcli%401.0.0-alpha.152) (2026-08-08)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.97
* **@lunora/config:** upgraded to 1.0.0-alpha.126
* **@lunora/testing:** upgraded to 1.0.0-alpha.98

## @lunora/cli [1.0.0-alpha.151](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.150...%40lunora%2Fcli%401.0.0-alpha.151) (2026-08-08)


### Dependencies

* **@lunora/mcp:** upgraded to 1.0.0-alpha.61

## @lunora/cli [1.0.0-alpha.150](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.149...%40lunora%2Fcli%401.0.0-alpha.150) (2026-08-07)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.71
* **@lunora/bindings:** upgraded to 1.0.0-alpha.23
* **@lunora/codegen:** upgraded to 1.0.0-alpha.96
* **@lunora/config:** upgraded to 1.0.0-alpha.125
* **@lunora/d1:** upgraded to 1.0.0-alpha.68
* **@lunora/runtime:** upgraded to 1.0.0-alpha.57
* **@lunora/seed:** upgraded to 1.0.0-alpha.66
* **@lunora/testing:** upgraded to 1.0.0-alpha.97

## @lunora/cli [1.0.0-alpha.149](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.148...%40lunora%2Fcli%401.0.0-alpha.149) (2026-08-07)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.70
* **@lunora/codegen:** upgraded to 1.0.0-alpha.95
* **@lunora/config:** upgraded to 1.0.0-alpha.124
* **@lunora/d1:** upgraded to 1.0.0-alpha.67
* **@lunora/mcp:** upgraded to 1.0.0-alpha.60
* **@lunora/runtime:** upgraded to 1.0.0-alpha.56
* **@lunora/seed:** upgraded to 1.0.0-alpha.65
* **@lunora/testing:** upgraded to 1.0.0-alpha.96

## @lunora/cli [1.0.0-alpha.148](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.147...%40lunora%2Fcli%401.0.0-alpha.148) (2026-08-07)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.69
* **@lunora/bindings:** upgraded to 1.0.0-alpha.22
* **@lunora/codegen:** upgraded to 1.0.0-alpha.94
* **@lunora/config:** upgraded to 1.0.0-alpha.123
* **@lunora/container:** upgraded to 1.0.0-alpha.25
* **@lunora/d1:** upgraded to 1.0.0-alpha.66
* **@lunora/errors:** upgraded to 1.0.0-alpha.16
* **@lunora/mcp:** upgraded to 1.0.0-alpha.59
* **@lunora/runtime:** upgraded to 1.0.0-alpha.55
* **@lunora/seed:** upgraded to 1.0.0-alpha.64
* **@lunora/testing:** upgraded to 1.0.0-alpha.95

## @lunora/cli [1.0.0-alpha.147](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.146...%40lunora%2Fcli%401.0.0-alpha.147) (2026-08-07)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.68
* **@lunora/bindings:** upgraded to 1.0.0-alpha.21
* **@lunora/codegen:** upgraded to 1.0.0-alpha.93
* **@lunora/config:** upgraded to 1.0.0-alpha.122
* **@lunora/container:** upgraded to 1.0.0-alpha.24
* **@lunora/d1:** upgraded to 1.0.0-alpha.65
* **@lunora/errors:** upgraded to 1.0.0-alpha.15
* **@lunora/mcp:** upgraded to 1.0.0-alpha.58
* **@lunora/runtime:** upgraded to 1.0.0-alpha.54
* **@lunora/seed:** upgraded to 1.0.0-alpha.63
* **@lunora/testing:** upgraded to 1.0.0-alpha.94

## @lunora/cli [1.0.0-alpha.146](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.145...%40lunora%2Fcli%401.0.0-alpha.146) (2026-08-06)

## @lunora/cli [1.0.0-alpha.145](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.144...%40lunora%2Fcli%401.0.0-alpha.145) (2026-08-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.92
* **@lunora/config:** upgraded to 1.0.0-alpha.121
* **@lunora/testing:** upgraded to 1.0.0-alpha.93

## @lunora/cli [1.0.0-alpha.144](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.143...%40lunora%2Fcli%401.0.0-alpha.144) (2026-08-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.91
* **@lunora/config:** upgraded to 1.0.0-alpha.120
* **@lunora/d1:** upgraded to 1.0.0-alpha.64
* **@lunora/testing:** upgraded to 1.0.0-alpha.92

## @lunora/cli [1.0.0-alpha.143](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.142...%40lunora%2Fcli%401.0.0-alpha.143) (2026-08-04)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.119

## @lunora/cli [1.0.0-alpha.142](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.141...%40lunora%2Fcli%401.0.0-alpha.142) (2026-08-04)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.67
* **@lunora/bindings:** upgraded to 1.0.0-alpha.20
* **@lunora/codegen:** upgraded to 1.0.0-alpha.90
* **@lunora/config:** upgraded to 1.0.0-alpha.118
* **@lunora/container:** upgraded to 1.0.0-alpha.23
* **@lunora/d1:** upgraded to 1.0.0-alpha.63
* **@lunora/errors:** upgraded to 1.0.0-alpha.14
* **@lunora/mcp:** upgraded to 1.0.0-alpha.57
* **@lunora/runtime:** upgraded to 1.0.0-alpha.53
* **@lunora/seed:** upgraded to 1.0.0-alpha.62
* **@lunora/testing:** upgraded to 1.0.0-alpha.91

## @lunora/cli [1.0.0-alpha.141](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.140...%40lunora%2Fcli%401.0.0-alpha.141) (2026-08-04)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.66
* **@lunora/codegen:** upgraded to 1.0.0-alpha.89
* **@lunora/config:** upgraded to 1.0.0-alpha.117
* **@lunora/seed:** upgraded to 1.0.0-alpha.61
* **@lunora/testing:** upgraded to 1.0.0-alpha.90

## @lunora/cli [1.0.0-alpha.140](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.139...%40lunora%2Fcli%401.0.0-alpha.140) (2026-08-04)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.65
* **@lunora/codegen:** upgraded to 1.0.0-alpha.88
* **@lunora/config:** upgraded to 1.0.0-alpha.116
* **@lunora/container:** upgraded to 1.0.0-alpha.22

## @lunora/cli [1.0.0-alpha.139](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.138...%40lunora%2Fcli%401.0.0-alpha.139) (2026-08-04)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.64
* **@lunora/bindings:** upgraded to 1.0.0-alpha.19
* **@lunora/codegen:** upgraded to 1.0.0-alpha.87
* **@lunora/config:** upgraded to 1.0.0-alpha.115
* **@lunora/container:** upgraded to 1.0.0-alpha.21
* **@lunora/d1:** upgraded to 1.0.0-alpha.62
* **@lunora/errors:** upgraded to 1.0.0-alpha.13
* **@lunora/mcp:** upgraded to 1.0.0-alpha.55
* **@lunora/runtime:** upgraded to 1.0.0-alpha.52
* **@lunora/seed:** upgraded to 1.0.0-alpha.60
* **@lunora/testing:** upgraded to 1.0.0-alpha.89

## @lunora/cli [1.0.0-alpha.138](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.137...%40lunora%2Fcli%401.0.0-alpha.138) (2026-08-04)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.114
* **@lunora/d1:** upgraded to 1.0.0-alpha.61
* **@lunora/testing:** upgraded to 1.0.0-alpha.88

## @lunora/cli [1.0.0-alpha.137](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.136...%40lunora%2Fcli%401.0.0-alpha.137) (2026-08-03)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.113
* **@lunora/d1:** upgraded to 1.0.0-alpha.60
* **@lunora/testing:** upgraded to 1.0.0-alpha.87

## @lunora/cli [1.0.0-alpha.136](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.135...%40lunora%2Fcli%401.0.0-alpha.136) (2026-08-03)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.63
* **@lunora/codegen:** upgraded to 1.0.0-alpha.86
* **@lunora/config:** upgraded to 1.0.0-alpha.112
* **@lunora/d1:** upgraded to 1.0.0-alpha.59
* **@lunora/mcp:** upgraded to 1.0.0-alpha.54
* **@lunora/seed:** upgraded to 1.0.0-alpha.59
* **@lunora/testing:** upgraded to 1.0.0-alpha.86

## @lunora/cli [1.0.0-alpha.135](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.134...%40lunora%2Fcli%401.0.0-alpha.135) (2026-08-03)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.111

## @lunora/cli [1.0.0-alpha.134](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.133...%40lunora%2Fcli%401.0.0-alpha.134) (2026-08-02)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.62
* **@lunora/bindings:** upgraded to 1.0.0-alpha.18
* **@lunora/codegen:** upgraded to 1.0.0-alpha.85
* **@lunora/config:** upgraded to 1.0.0-alpha.110
* **@lunora/d1:** upgraded to 1.0.0-alpha.58
* **@lunora/runtime:** upgraded to 1.0.0-alpha.51
* **@lunora/seed:** upgraded to 1.0.0-alpha.58
* **@lunora/testing:** upgraded to 1.0.0-alpha.85

## @lunora/cli [1.0.0-alpha.133](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.132...%40lunora%2Fcli%401.0.0-alpha.133) (2026-08-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.84
* **@lunora/config:** upgraded to 1.0.0-alpha.109

## @lunora/cli [1.0.0-alpha.132](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.131...%40lunora%2Fcli%401.0.0-alpha.132) (2026-08-02)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.61
* **@lunora/codegen:** upgraded to 1.0.0-alpha.83
* **@lunora/config:** upgraded to 1.0.0-alpha.108
* **@lunora/d1:** upgraded to 1.0.0-alpha.57
* **@lunora/mcp:** upgraded to 1.0.0-alpha.53
* **@lunora/runtime:** upgraded to 1.0.0-alpha.50
* **@lunora/seed:** upgraded to 1.0.0-alpha.57
* **@lunora/testing:** upgraded to 1.0.0-alpha.84

## @lunora/cli [1.0.0-alpha.131](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.130...%40lunora%2Fcli%401.0.0-alpha.131) (2026-08-01)

## @lunora/cli [1.0.0-alpha.130](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.129...%40lunora%2Fcli%401.0.0-alpha.130) (2026-07-31)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.60
* **@lunora/codegen:** upgraded to 1.0.0-alpha.82
* **@lunora/config:** upgraded to 1.0.0-alpha.107
* **@lunora/d1:** upgraded to 1.0.0-alpha.56
* **@lunora/mcp:** upgraded to 1.0.0-alpha.52
* **@lunora/runtime:** upgraded to 1.0.0-alpha.49
* **@lunora/seed:** upgraded to 1.0.0-alpha.56

## @lunora/cli [1.0.0-alpha.129](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.128...%40lunora%2Fcli%401.0.0-alpha.129) (2026-07-31)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.59
* **@lunora/bindings:** upgraded to 1.0.0-alpha.15
* **@lunora/codegen:** upgraded to 1.0.0-alpha.81
* **@lunora/config:** upgraded to 1.0.0-alpha.106
* **@lunora/container:** upgraded to 1.0.0-alpha.18
* **@lunora/d1:** upgraded to 1.0.0-alpha.55
* **@lunora/errors:** upgraded to 1.0.0-alpha.10
* **@lunora/mcp:** upgraded to 1.0.0-alpha.51
* **@lunora/runtime:** upgraded to 1.0.0-alpha.48
* **@lunora/seed:** upgraded to 1.0.0-alpha.55

## @lunora/cli [1.0.0-alpha.128](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.127...%40lunora%2Fcli%401.0.0-alpha.128) (2026-07-31)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.58
* **@lunora/codegen:** upgraded to 1.0.0-alpha.80
* **@lunora/config:** upgraded to 1.0.0-alpha.105
* **@lunora/d1:** upgraded to 1.0.0-alpha.54
* **@lunora/runtime:** upgraded to 1.0.0-alpha.47
* **@lunora/seed:** upgraded to 1.0.0-alpha.54

## @lunora/cli [1.0.0-alpha.127](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.126...%40lunora%2Fcli%401.0.0-alpha.127) (2026-07-30)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.104
* **@lunora/d1:** upgraded to 1.0.0-alpha.53

## @lunora/cli [1.0.0-alpha.126](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.125...%40lunora%2Fcli%401.0.0-alpha.126) (2026-07-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.77
* **@lunora/config:** upgraded to 1.0.0-alpha.103
* **@lunora/d1:** upgraded to 1.0.0-alpha.52
* **@lunora/seed:** upgraded to 1.0.0-alpha.52

## @lunora/cli [1.0.0-alpha.125](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.124...%40lunora%2Fcli%401.0.0-alpha.125) (2026-07-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.76
* **@lunora/config:** upgraded to 1.0.0-alpha.102
* **@lunora/d1:** upgraded to 1.0.0-alpha.51
* **@lunora/runtime:** upgraded to 1.0.0-alpha.45
* **@lunora/seed:** upgraded to 1.0.0-alpha.51

## @lunora/cli [1.0.0-alpha.124](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.123...%40lunora%2Fcli%401.0.0-alpha.124) (2026-07-28)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.50

## @lunora/cli [1.0.0-alpha.123](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.122...%40lunora%2Fcli%401.0.0-alpha.123) (2026-07-28)

## @lunora/cli [1.0.0-alpha.122](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.121...%40lunora%2Fcli%401.0.0-alpha.122) (2026-07-28)


### Dependencies

* **@lunora/bindings:** upgraded to 1.0.0-alpha.13
* **@lunora/codegen:** upgraded to 1.0.0-alpha.75
* **@lunora/config:** upgraded to 1.0.0-alpha.101
* **@lunora/container:** upgraded to 1.0.0-alpha.17
* **@lunora/d1:** upgraded to 1.0.0-alpha.49
* **@lunora/errors:** upgraded to 1.0.0-alpha.9
* **@lunora/mcp:** upgraded to 1.0.0-alpha.49
* **@lunora/runtime:** upgraded to 1.0.0-alpha.44
* **@lunora/seed:** upgraded to 1.0.0-alpha.50

## @lunora/cli [1.0.0-alpha.121](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.120...%40lunora%2Fcli%401.0.0-alpha.121) (2026-07-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.74
* **@lunora/config:** upgraded to 1.0.0-alpha.100
* **@lunora/mcp:** upgraded to 1.0.0-alpha.48
* **@lunora/runtime:** upgraded to 1.0.0-alpha.43
* **@lunora/seed:** upgraded to 1.0.0-alpha.49

## @lunora/cli [1.0.0-alpha.120](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.119...%40lunora%2Fcli%401.0.0-alpha.120) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.73
* **@lunora/config:** upgraded to 1.0.0-alpha.99
* **@lunora/mcp:** upgraded to 1.0.0-alpha.47
* **@lunora/seed:** upgraded to 1.0.0-alpha.48

## @lunora/cli [1.0.0-alpha.119](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.118...%40lunora%2Fcli%401.0.0-alpha.119) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.72
* **@lunora/config:** upgraded to 1.0.0-alpha.98
* **@lunora/seed:** upgraded to 1.0.0-alpha.47

## @lunora/cli [1.0.0-alpha.118](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.117...%40lunora%2Fcli%401.0.0-alpha.118) (2026-07-27)


### Dependencies

* **@lunora/bindings:** upgraded to 1.0.0-alpha.12
* **@lunora/codegen:** upgraded to 1.0.0-alpha.71
* **@lunora/config:** upgraded to 1.0.0-alpha.97
* **@lunora/d1:** upgraded to 1.0.0-alpha.48
* **@lunora/runtime:** upgraded to 1.0.0-alpha.42
* **@lunora/seed:** upgraded to 1.0.0-alpha.46

## @lunora/cli [1.0.0-alpha.117](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.116...%40lunora%2Fcli%401.0.0-alpha.117) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.70
* **@lunora/config:** upgraded to 1.0.0-alpha.96
* **@lunora/seed:** upgraded to 1.0.0-alpha.45

## @lunora/cli [1.0.0-alpha.116](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.115...%40lunora%2Fcli%401.0.0-alpha.116) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.69
* **@lunora/config:** upgraded to 1.0.0-alpha.95
* **@lunora/d1:** upgraded to 1.0.0-alpha.47
* **@lunora/seed:** upgraded to 1.0.0-alpha.44

## @lunora/cli [1.0.0-alpha.115](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.114...%40lunora%2Fcli%401.0.0-alpha.115) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.68
* **@lunora/config:** upgraded to 1.0.0-alpha.94
* **@lunora/d1:** upgraded to 1.0.0-alpha.46
* **@lunora/runtime:** upgraded to 1.0.0-alpha.41
* **@lunora/seed:** upgraded to 1.0.0-alpha.43

## @lunora/cli [1.0.0-alpha.114](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.113...%40lunora%2Fcli%401.0.0-alpha.114) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.67
* **@lunora/config:** upgraded to 1.0.0-alpha.93
* **@lunora/seed:** upgraded to 1.0.0-alpha.42

## @lunora/cli [1.0.0-alpha.113](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.112...%40lunora%2Fcli%401.0.0-alpha.113) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.66
* **@lunora/config:** upgraded to 1.0.0-alpha.92
* **@lunora/seed:** upgraded to 1.0.0-alpha.41

## @lunora/cli [1.0.0-alpha.112](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.111...%40lunora%2Fcli%401.0.0-alpha.112) (2026-07-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.65
* **@lunora/config:** upgraded to 1.0.0-alpha.91
* **@lunora/seed:** upgraded to 1.0.0-alpha.40

## @lunora/cli [1.0.0-alpha.111](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.110...%40lunora%2Fcli%401.0.0-alpha.111) (2026-07-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.64
* **@lunora/config:** upgraded to 1.0.0-alpha.90
* **@lunora/seed:** upgraded to 1.0.0-alpha.39

## @lunora/cli [1.0.0-alpha.110](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.109...%40lunora%2Fcli%401.0.0-alpha.110) (2026-07-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.63
* **@lunora/config:** upgraded to 1.0.0-alpha.89
* **@lunora/seed:** upgraded to 1.0.0-alpha.38

## @lunora/cli [1.0.0-alpha.109](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.108...%40lunora%2Fcli%401.0.0-alpha.109) (2026-07-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.62
* **@lunora/config:** upgraded to 1.0.0-alpha.88
* **@lunora/seed:** upgraded to 1.0.0-alpha.37

## @lunora/cli [1.0.0-alpha.108](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.107...%40lunora%2Fcli%401.0.0-alpha.108) (2026-07-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.61
* **@lunora/config:** upgraded to 1.0.0-alpha.87
* **@lunora/d1:** upgraded to 1.0.0-alpha.45
* **@lunora/seed:** upgraded to 1.0.0-alpha.36

## @lunora/cli [1.0.0-alpha.107](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.106...%40lunora%2Fcli%401.0.0-alpha.107) (2026-07-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.60
* **@lunora/config:** upgraded to 1.0.0-alpha.86
* **@lunora/d1:** upgraded to 1.0.0-alpha.44
* **@lunora/runtime:** upgraded to 1.0.0-alpha.40
* **@lunora/seed:** upgraded to 1.0.0-alpha.35

## @lunora/cli [1.0.0-alpha.106](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.105...%40lunora%2Fcli%401.0.0-alpha.106) (2026-07-26)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.59
* **@lunora/config:** upgraded to 1.0.0-alpha.85
* **@lunora/seed:** upgraded to 1.0.0-alpha.34

## @lunora/cli [1.0.0-alpha.105](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.104...%40lunora%2Fcli%401.0.0-alpha.105) (2026-07-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.58
* **@lunora/config:** upgraded to 1.0.0-alpha.84
* **@lunora/seed:** upgraded to 1.0.0-alpha.33

## @lunora/cli [1.0.0-alpha.104](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.103...%40lunora%2Fcli%401.0.0-alpha.104) (2026-07-25)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.43

## @lunora/cli [1.0.0-alpha.103](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.102...%40lunora%2Fcli%401.0.0-alpha.103) (2026-07-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.57
* **@lunora/config:** upgraded to 1.0.0-alpha.83
* **@lunora/d1:** upgraded to 1.0.0-alpha.42
* **@lunora/runtime:** upgraded to 1.0.0-alpha.39
* **@lunora/seed:** upgraded to 1.0.0-alpha.32

## @lunora/cli [1.0.0-alpha.102](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.101...%40lunora%2Fcli%401.0.0-alpha.102) (2026-07-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.56
* **@lunora/config:** upgraded to 1.0.0-alpha.82
* **@lunora/d1:** upgraded to 1.0.0-alpha.41
* **@lunora/runtime:** upgraded to 1.0.0-alpha.38
* **@lunora/seed:** upgraded to 1.0.0-alpha.31

## @lunora/cli [1.0.0-alpha.101](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.100...%40lunora%2Fcli%401.0.0-alpha.101) (2026-07-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.55
* **@lunora/config:** upgraded to 1.0.0-alpha.81

## @lunora/cli [1.0.0-alpha.100](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.99...%40lunora%2Fcli%401.0.0-alpha.100) (2026-07-25)


### Dependencies

* **@lunora/bindings:** upgraded to 1.0.0-alpha.11
* **@lunora/codegen:** upgraded to 1.0.0-alpha.54
* **@lunora/config:** upgraded to 1.0.0-alpha.80
* **@lunora/container:** upgraded to 1.0.0-alpha.16
* **@lunora/d1:** upgraded to 1.0.0-alpha.40
* **@lunora/errors:** upgraded to 1.0.0-alpha.8
* **@lunora/runtime:** upgraded to 1.0.0-alpha.37
* **@lunora/seed:** upgraded to 1.0.0-alpha.30

## @lunora/cli [1.0.0-alpha.99](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.98...%40lunora%2Fcli%401.0.0-alpha.99) (2026-07-24)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.53
* **@lunora/config:** upgraded to 1.0.0-alpha.79
* **@lunora/container:** upgraded to 1.0.0-alpha.15
* **@lunora/d1:** upgraded to 1.0.0-alpha.39
* **@lunora/runtime:** upgraded to 1.0.0-alpha.36

## @lunora/cli [1.0.0-alpha.98](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.97...%40lunora%2Fcli%401.0.0-alpha.98) (2026-07-24)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.38

## @lunora/cli [1.0.0-alpha.97](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.96...%40lunora%2Fcli%401.0.0-alpha.97) (2026-07-23)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.52
* **@lunora/config:** upgraded to 1.0.0-alpha.78
* **@lunora/d1:** upgraded to 1.0.0-alpha.37
* **@lunora/runtime:** upgraded to 1.0.0-alpha.35
* **@lunora/seed:** upgraded to 1.0.0-alpha.29

## @lunora/cli [1.0.0-alpha.96](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.95...%40lunora%2Fcli%401.0.0-alpha.96) (2026-07-22)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.51
* **@lunora/config:** upgraded to 1.0.0-alpha.77
* **@lunora/runtime:** upgraded to 1.0.0-alpha.34

## @lunora/cli [1.0.0-alpha.95](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.94...%40lunora%2Fcli%401.0.0-alpha.95) (2026-07-22)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.50
* **@lunora/config:** upgraded to 1.0.0-alpha.76

## @lunora/cli [1.0.0-alpha.94](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.93...%40lunora%2Fcli%401.0.0-alpha.94) (2026-07-21)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.49
* **@lunora/config:** upgraded to 1.0.0-alpha.75
* **@lunora/d1:** upgraded to 1.0.0-alpha.36
* **@lunora/runtime:** upgraded to 1.0.0-alpha.33

## @lunora/cli [1.0.0-alpha.93](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.92...%40lunora%2Fcli%401.0.0-alpha.93) (2026-07-21)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.74
* **@lunora/runtime:** upgraded to 1.0.0-alpha.32

## @lunora/cli [1.0.0-alpha.92](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.91...%40lunora%2Fcli%401.0.0-alpha.92) (2026-07-21)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.73
* **@lunora/d1:** upgraded to 1.0.0-alpha.35
* **@lunora/runtime:** upgraded to 1.0.0-alpha.31

## @lunora/cli [1.0.0-alpha.91](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.90...%40lunora%2Fcli%401.0.0-alpha.91) (2026-07-21)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.48
* **@lunora/config:** upgraded to 1.0.0-alpha.72
* **@lunora/d1:** upgraded to 1.0.0-alpha.34
* **@lunora/seed:** upgraded to 1.0.0-alpha.28

## @lunora/cli [1.0.0-alpha.90](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.89...%40lunora%2Fcli%401.0.0-alpha.90) (2026-07-20)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.47
* **@lunora/config:** upgraded to 1.0.0-alpha.71
* **@lunora/container:** upgraded to 1.0.0-alpha.13
* **@lunora/d1:** upgraded to 1.0.0-alpha.33
* **@lunora/errors:** upgraded to 1.0.0-alpha.6
* **@lunora/seed:** upgraded to 1.0.0-alpha.27

## @lunora/cli [1.0.0-alpha.89](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.88...%40lunora%2Fcli%401.0.0-alpha.89) (2026-07-19)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.46
* **@lunora/config:** upgraded to 1.0.0-alpha.70
* **@lunora/d1:** upgraded to 1.0.0-alpha.32
* **@lunora/seed:** upgraded to 1.0.0-alpha.26

## @lunora/cli [1.0.0-alpha.88](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.87...%40lunora%2Fcli%401.0.0-alpha.88) (2026-07-18)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.45
* **@lunora/config:** upgraded to 1.0.0-alpha.69
* **@lunora/d1:** upgraded to 1.0.0-alpha.31
* **@lunora/seed:** upgraded to 1.0.0-alpha.25

## @lunora/cli [1.0.0-alpha.87](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.86...%40lunora%2Fcli%401.0.0-alpha.87) (2026-07-17)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.44
* **@lunora/config:** upgraded to 1.0.0-alpha.68
* **@lunora/container:** upgraded to 1.0.0-alpha.12
* **@lunora/d1:** upgraded to 1.0.0-alpha.30
* **@lunora/errors:** upgraded to 1.0.0-alpha.5
* **@lunora/seed:** upgraded to 1.0.0-alpha.24

## @lunora/cli [1.0.0-alpha.86](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.85...%40lunora%2Fcli%401.0.0-alpha.86) (2026-07-13)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.67
* **@lunora/d1:** upgraded to 1.0.0-alpha.29

## @lunora/cli [1.0.0-alpha.85](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.84...%40lunora%2Fcli%401.0.0-alpha.85) (2026-07-13)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.43
* **@lunora/config:** upgraded to 1.0.0-alpha.66
* **@lunora/d1:** upgraded to 1.0.0-alpha.28
* **@lunora/seed:** upgraded to 1.0.0-alpha.23

## @lunora/cli [1.0.0-alpha.84](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.83...%40lunora%2Fcli%401.0.0-alpha.84) (2026-07-12)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.42
* **@lunora/config:** upgraded to 1.0.0-alpha.65
* **@lunora/container:** upgraded to 1.0.0-alpha.11
* **@lunora/d1:** upgraded to 1.0.0-alpha.27

## @lunora/cli [1.0.0-alpha.83](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.82...%40lunora%2Fcli%401.0.0-alpha.83) (2026-07-12)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.64

## @lunora/cli [1.0.0-alpha.82](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.81...%40lunora%2Fcli%401.0.0-alpha.82) (2026-07-11)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.41
* **@lunora/config:** upgraded to 1.0.0-alpha.63
* **@lunora/container:** upgraded to 1.0.0-alpha.10

## @lunora/cli [1.0.0-alpha.81](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.80...%40lunora%2Fcli%401.0.0-alpha.81) (2026-07-11)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.40
* **@lunora/config:** upgraded to 1.0.0-alpha.62
* **@lunora/container:** upgraded to 1.0.0-alpha.9
* **@lunora/d1:** upgraded to 1.0.0-alpha.26
* **@lunora/errors:** upgraded to 1.0.0-alpha.4
* **@lunora/seed:** upgraded to 1.0.0-alpha.22

## @lunora/cli [1.0.0-alpha.80](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.79...%40lunora%2Fcli%401.0.0-alpha.80) (2026-07-10)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.39
* **@lunora/config:** upgraded to 1.0.0-alpha.61
* **@lunora/seed:** upgraded to 1.0.0-alpha.21

## @lunora/cli [1.0.0-alpha.79](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.78...%40lunora%2Fcli%401.0.0-alpha.79) (2026-07-08)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.38
* **@lunora/config:** upgraded to 1.0.0-alpha.60
* **@lunora/container:** upgraded to 1.0.0-alpha.8
* **@lunora/d1:** upgraded to 1.0.0-alpha.25
* **@lunora/errors:** upgraded to 1.0.0-alpha.3
* **@lunora/seed:** upgraded to 1.0.0-alpha.20

## @lunora/cli [1.0.0-alpha.78](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.77...%40lunora%2Fcli%401.0.0-alpha.78) (2026-07-08)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.37
* **@lunora/config:** upgraded to 1.0.0-alpha.59
* **@lunora/seed:** upgraded to 1.0.0-alpha.19

## @lunora/cli [1.0.0-alpha.77](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.76...%40lunora%2Fcli%401.0.0-alpha.77) (2026-07-08)

## @lunora/cli [1.0.0-alpha.76](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.75...%40lunora%2Fcli%401.0.0-alpha.76) (2026-07-08)

## @lunora/cli [1.0.0-alpha.75](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.74...%40lunora%2Fcli%401.0.0-alpha.75) (2026-07-08)

## @lunora/cli [1.0.0-alpha.74](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.73...%40lunora%2Fcli%401.0.0-alpha.74) (2026-07-07)

## @lunora/cli [1.0.0-alpha.73](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.72...%40lunora%2Fcli%401.0.0-alpha.73) (2026-07-07)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.36
* **@lunora/config:** upgraded to 1.0.0-alpha.58
* **@lunora/seed:** upgraded to 1.0.0-alpha.18

## @lunora/cli [1.0.0-alpha.72](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.71...%40lunora%2Fcli%401.0.0-alpha.72) (2026-07-06)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.35
* **@lunora/config:** upgraded to 1.0.0-alpha.57

## @lunora/cli [1.0.0-alpha.71](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.70...%40lunora%2Fcli%401.0.0-alpha.71) (2026-07-06)

## @lunora/cli [1.0.0-alpha.70](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.69...%40lunora%2Fcli%401.0.0-alpha.70) (2026-07-05)

## @lunora/cli [1.0.0-alpha.69](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.68...%40lunora%2Fcli%401.0.0-alpha.69) (2026-07-05)

## @lunora/cli [1.0.0-alpha.68](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.67...%40lunora%2Fcli%401.0.0-alpha.68) (2026-07-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.34
* **@lunora/config:** upgraded to 1.0.0-alpha.56
* **@lunora/container:** upgraded to 1.0.0-alpha.7
* **@lunora/d1:** upgraded to 1.0.0-alpha.24
* **@lunora/errors:** upgraded to 1.0.0-alpha.2
* **@lunora/seed:** upgraded to 1.0.0-alpha.17

## @lunora/cli [1.0.0-alpha.67](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.66...%40lunora%2Fcli%401.0.0-alpha.67) (2026-07-04)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.55

## @lunora/cli [1.0.0-alpha.66](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.65...%40lunora%2Fcli%401.0.0-alpha.66) (2026-07-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.33
* **@lunora/config:** upgraded to 1.0.0-alpha.54

## @lunora/cli [1.0.0-alpha.65](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.64...%40lunora%2Fcli%401.0.0-alpha.65) (2026-07-04)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.53

## @lunora/cli [1.0.0-alpha.64](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.63...%40lunora%2Fcli%401.0.0-alpha.64) (2026-07-04)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.52

## @lunora/cli [1.0.0-alpha.63](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.62...%40lunora%2Fcli%401.0.0-alpha.63) (2026-07-04)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.51

## @lunora/cli [1.0.0-alpha.62](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.61...%40lunora%2Fcli%401.0.0-alpha.62) (2026-07-04)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.32
* **@lunora/config:** upgraded to 1.0.0-alpha.50
* **@lunora/seed:** upgraded to 1.0.0-alpha.16

## @lunora/cli [1.0.0-alpha.61](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.60...%40lunora%2Fcli%401.0.0-alpha.61) (2026-07-03)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.49

## @lunora/cli [1.0.0-alpha.60](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.59...%40lunora%2Fcli%401.0.0-alpha.60) (2026-07-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.30
* **@lunora/config:** upgraded to 1.0.0-alpha.48
* **@lunora/seed:** upgraded to 1.0.0-alpha.15

## @lunora/cli [1.0.0-alpha.59](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.58...%40lunora%2Fcli%401.0.0-alpha.59) (2026-07-03)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.47

## @lunora/cli [1.0.0-alpha.58](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.57...%40lunora%2Fcli%401.0.0-alpha.58) (2026-07-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.29
* **@lunora/config:** upgraded to 1.0.0-alpha.46
* **@lunora/container:** upgraded to 1.0.0-alpha.6
* **@lunora/d1:** upgraded to 1.0.0-alpha.22
* **@lunora/errors:** upgraded to 1.0.0-alpha.1
* **@lunora/seed:** upgraded to 1.0.0-alpha.14

## @lunora/cli [1.0.0-alpha.57](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.56...%40lunora%2Fcli%401.0.0-alpha.57) (2026-07-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.28
* **@lunora/config:** upgraded to 1.0.0-alpha.45
* **@lunora/d1:** upgraded to 1.0.0-alpha.21

## @lunora/cli [1.0.0-alpha.56](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.55...%40lunora%2Fcli%401.0.0-alpha.56) (2026-07-03)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.44

## @lunora/cli [1.0.0-alpha.55](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.54...%40lunora%2Fcli%401.0.0-alpha.55) (2026-07-03)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.43

## @lunora/cli [1.0.0-alpha.54](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.53...%40lunora%2Fcli%401.0.0-alpha.54) (2026-07-03)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.27
* **@lunora/config:** upgraded to 1.0.0-alpha.42
* **@lunora/d1:** upgraded to 1.0.0-alpha.20
* **@lunora/seed:** upgraded to 1.0.0-alpha.13

## @lunora/cli [1.0.0-alpha.53](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.52...%40lunora%2Fcli%401.0.0-alpha.53) (2026-07-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.26
* **@lunora/config:** upgraded to 1.0.0-alpha.41
* **@lunora/d1:** upgraded to 1.0.0-alpha.19

## @lunora/cli [1.0.0-alpha.52](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.51...%40lunora%2Fcli%401.0.0-alpha.52) (2026-07-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.25
* **@lunora/config:** upgraded to 1.0.0-alpha.40
* **@lunora/d1:** upgraded to 1.0.0-alpha.18
* **@lunora/seed:** upgraded to 1.0.0-alpha.12

## @lunora/cli [1.0.0-alpha.51](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.50...%40lunora%2Fcli%401.0.0-alpha.51) (2026-07-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.24
* **@lunora/config:** upgraded to 1.0.0-alpha.39
* **@lunora/d1:** upgraded to 1.0.0-alpha.17

## @lunora/cli [1.0.0-alpha.50](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.49...%40lunora%2Fcli%401.0.0-alpha.50) (2026-07-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.23
* **@lunora/config:** upgraded to 1.0.0-alpha.38
* **@lunora/seed:** upgraded to 1.0.0-alpha.11

## @lunora/cli [1.0.0-alpha.49](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.48...%40lunora%2Fcli%401.0.0-alpha.49) (2026-07-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.22
* **@lunora/config:** upgraded to 1.0.0-alpha.37
* **@lunora/d1:** upgraded to 1.0.0-alpha.16
* **@lunora/seed:** upgraded to 1.0.0-alpha.10

## @lunora/cli [1.0.0-alpha.48](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.47...%40lunora%2Fcli%401.0.0-alpha.48) (2026-07-02)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.21
* **@lunora/config:** upgraded to 1.0.0-alpha.36
* **@lunora/d1:** upgraded to 1.0.0-alpha.15
* **@lunora/seed:** upgraded to 1.0.0-alpha.9

## @lunora/cli [1.0.0-alpha.47](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.46...%40lunora%2Fcli%401.0.0-alpha.47) (2026-07-01)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.35

## @lunora/cli [1.0.0-alpha.46](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.45...%40lunora%2Fcli%401.0.0-alpha.46) (2026-07-01)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.20
* **@lunora/config:** upgraded to 1.0.0-alpha.34
* **@lunora/d1:** upgraded to 1.0.0-alpha.14
* **@lunora/seed:** upgraded to 1.0.0-alpha.8

## @lunora/cli [1.0.0-alpha.45](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.44...%40lunora%2Fcli%401.0.0-alpha.45) (2026-06-30)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.33

## @lunora/cli [1.0.0-alpha.44](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.43...%40lunora%2Fcli%401.0.0-alpha.44) (2026-06-30)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.32
* **@lunora/d1:** upgraded to 1.0.0-alpha.13

## @lunora/cli [1.0.0-alpha.43](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.42...%40lunora%2Fcli%401.0.0-alpha.43) (2026-06-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.19
* **@lunora/config:** upgraded to 1.0.0-alpha.31
* **@lunora/d1:** upgraded to 1.0.0-alpha.12

## @lunora/cli [1.0.0-alpha.42](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.41...%40lunora%2Fcli%401.0.0-alpha.42) (2026-06-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.18
* **@lunora/config:** upgraded to 1.0.0-alpha.30

## @lunora/cli [1.0.0-alpha.41](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.40...%40lunora%2Fcli%401.0.0-alpha.41) (2026-06-30)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.29
* **@lunora/d1:** upgraded to 1.0.0-alpha.11

## @lunora/cli [1.0.0-alpha.40](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.39...%40lunora%2Fcli%401.0.0-alpha.40) (2026-06-30)


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.10

## @lunora/cli [1.0.0-alpha.39](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.38...%40lunora%2Fcli%401.0.0-alpha.39) (2026-06-30)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.28

## @lunora/cli [1.0.0-alpha.38](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.37...%40lunora%2Fcli%401.0.0-alpha.38) (2026-06-30)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.17
* **@lunora/config:** upgraded to 1.0.0-alpha.27
* **@lunora/d1:** upgraded to 1.0.0-alpha.9
* **@lunora/seed:** upgraded to 1.0.0-alpha.7

## @lunora/cli [1.0.0-alpha.37](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.36...%40lunora%2Fcli%401.0.0-alpha.37) (2026-06-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.16
* **@lunora/config:** upgraded to 1.0.0-alpha.26
* **@lunora/container:** upgraded to 1.0.0-alpha.5

## @lunora/cli [1.0.0-alpha.36](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.35...%40lunora%2Fcli%401.0.0-alpha.36) (2026-06-29)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.25

## @lunora/cli [1.0.0-alpha.35](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.34...%40lunora%2Fcli%401.0.0-alpha.35) (2026-06-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.15
* **@lunora/config:** upgraded to 1.0.0-alpha.24
* **@lunora/d1:** upgraded to 1.0.0-alpha.8

## @lunora/cli [1.0.0-alpha.34](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.33...%40lunora%2Fcli%401.0.0-alpha.34) (2026-06-29)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.23

## @lunora/cli [1.0.0-alpha.33](https://github.com/anolilab/lunora/compare/%40lunora%2Fcli%401.0.0-alpha.32...%40lunora%2Fcli%401.0.0-alpha.33) (2026-06-29)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.14
* **@lunora/config:** upgraded to 1.0.0-alpha.22
* **@lunora/seed:** upgraded to 1.0.0-alpha.6

## @lunora/cli [1.0.0-alpha.32](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.31...@lunora/cli@1.0.0-alpha.32) (2026-06-28)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.21

## @lunora/cli [1.0.0-alpha.31](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.30...@lunora/cli@1.0.0-alpha.31) (2026-06-28)

### Features

* **vite:** error-overlay solution finders ([#42](https://github.com/anolilab/lunora/issues/42)) ([33097e2](https://github.com/anolilab/lunora/commit/33097e2d5638b3e924c506eb5e161e9a20ea6f6f))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.13
* **@lunora/config:** upgraded to 1.0.0-alpha.20

## @lunora/cli [1.0.0-alpha.30](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.29...@lunora/cli@1.0.0-alpha.30) (2026-06-28)

### Features

* **config:** stream dev container logs to terminal ([#38](https://github.com/anolilab/lunora/issues/38)) ([c34dbc6](https://github.com/anolilab/lunora/commit/c34dbc6f40f9e31ce291dbd31c6c4d9e596b4127))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.19

## @lunora/cli [1.0.0-alpha.29](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.28...@lunora/cli@1.0.0-alpha.29) (2026-06-28)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.12
* **@lunora/config:** upgraded to 1.0.0-alpha.18
* **@lunora/container:** upgraded to 1.0.0-alpha.4

## @lunora/cli [1.0.0-alpha.28](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.27...@lunora/cli@1.0.0-alpha.28) (2026-06-28)

### Documentation

* fix package doc bugs and dead cross-links ([205d74c](https://github.com/anolilab/lunora/commit/205d74c3b730e201e822141191b45015f303336b))


### Dependencies

* **@lunora/d1:** upgraded to 1.0.0-alpha.7

## @lunora/cli [1.0.0-alpha.27](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.26...@lunora/cli@1.0.0-alpha.27) (2026-06-27)

### Features

* **queue:** add queues, pipelines, secrets bindings + studio queues page ([#30](https://github.com/anolilab/lunora/issues/30)) ([131460c](https://github.com/anolilab/lunora/commit/131460c5826f2ef600fa0ef81248ede91835dd0c)), closes [#29](https://github.com/anolilab/lunora/issues/29) [#31](https://github.com/anolilab/lunora/issues/31) [visulima#714](https://github.com/visulima/visulima/issues/714)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.11
* **@lunora/config:** upgraded to 1.0.0-alpha.17
* **@lunora/container:** upgraded to 1.0.0-alpha.3
* **@lunora/d1:** upgraded to 1.0.0-alpha.6
* **@lunora/seed:** upgraded to 1.0.0-alpha.5

## @lunora/cli [1.0.0-alpha.26](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.25...@lunora/cli@1.0.0-alpha.26) (2026-06-27)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.10
* **@lunora/config:** upgraded to 1.0.0-alpha.16
* **@lunora/container:** upgraded to 1.0.0-alpha.2
* **@lunora/seed:** upgraded to 1.0.0-alpha.4

## @lunora/cli [1.0.0-alpha.25](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.24...@lunora/cli@1.0.0-alpha.25) (2026-06-27)

### Miscellaneous Chores

* update our og pacakge image ([63e6811](https://github.com/anolilab/lunora/commit/63e6811e2dfb94bc2cc38c05292b527e884660b5))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.9
* **@lunora/config:** upgraded to 1.0.0-alpha.15
* **@lunora/d1:** upgraded to 1.0.0-alpha.5
* **@lunora/seed:** upgraded to 1.0.0-alpha.3

## @lunora/cli [1.0.0-alpha.24](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.23...@lunora/cli@1.0.0-alpha.24) (2026-06-26)

### Features

* **cli:** add --format json to lunora add ([9bb5291](https://github.com/anolilab/lunora/commit/9bb529139844619d11fd12ba9fcc360d6b50103d))
* **cli:** classify init template-download failures with next steps ([2c27c85](https://github.com/anolilab/lunora/commit/2c27c85bf9a03cd83638c577adef1e9ec1395a7b))

### Bug Fixes

* **cli:** exit cleanly when an interactive prompt is cancelled ([6bbc412](https://github.com/anolilab/lunora/commit/6bbc412daec3ce6e1261003e770d436ed3a63f17))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.8
* **@lunora/config:** upgraded to 1.0.0-alpha.14

## @lunora/cli [1.0.0-alpha.23](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.22...@lunora/cli@1.0.0-alpha.23) (2026-06-25)

### Features

* **cli:** env generate + deploy-time missing-secret gate ([c0f6c6f](https://github.com/anolilab/lunora/commit/c0f6c6f68a125c112263237eba8ecb3ac9efdc3e))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.13

## @lunora/cli [1.0.0-alpha.22](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.21...@lunora/cli@1.0.0-alpha.22) (2026-06-25)

### Features

* **config:** generate empty dev secrets + admin token on dev ([c4f729f](https://github.com/anolilab/lunora/commit/c4f729f51bc0a68a356e2750ce49cc7a1edbf9a2))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.12

## @lunora/cli [1.0.0-alpha.21](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.20...@lunora/cli@1.0.0-alpha.21) (2026-06-25)

### Features

* **cli:** branded welcome + advisor-clean messages for create-vite overlay ([d522a91](https://github.com/anolilab/lunora/commit/d522a91f7aed50d00404af6b0f93a918dae7cbc2))

## @lunora/cli [1.0.0-alpha.20](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.19...@lunora/cli@1.0.0-alpha.20) (2026-06-25)

### Bug Fixes

* **cli:** pnpm allowBuilds + overlay [#lunora](https://github.com/anolilab/lunora/issues/lunora) imports mapping ([e437eee](https://github.com/anolilab/lunora/commit/e437eee71369b141677a813eb4be2dce8819be75))

## @lunora/cli [1.0.0-alpha.19](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.18...@lunora/cli@1.0.0-alpha.19) (2026-06-25)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.11

## @lunora/cli [1.0.0-alpha.18](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.17...@lunora/cli@1.0.0-alpha.18) (2026-06-25)


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.10

## @lunora/cli [1.0.0-alpha.17](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.16...@lunora/cli@1.0.0-alpha.17) (2026-06-25)

### Bug Fixes

* **cli:** write pnpm-workspace.yaml for build approval ([c6572ae](https://github.com/anolilab/lunora/commit/c6572ae7cbee5b0e79f7a24a48f0c9bf075b5dda))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.7
* **@lunora/config:** upgraded to 1.0.0-alpha.9

## @lunora/cli [1.0.0-alpha.16](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.15...@lunora/cli@1.0.0-alpha.16) (2026-06-25)

### Bug Fixes

* **cli:** fix init install UX and pnpm builds ([8ad019c](https://github.com/anolilab/lunora/commit/8ad019c1b02262d494aa5e9a2ebb9ecbbfd1b771))
* **cli:** scaffold @lunora/studio for /__lunora ([a92299c](https://github.com/anolilab/lunora/commit/a92299c34192f21a0db58a9f62a20c512f3abbc6))

## @lunora/cli [1.0.0-alpha.15](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.14...@lunora/cli@1.0.0-alpha.15) (2026-06-25)


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.6
* **@lunora/config:** upgraded to 1.0.0-alpha.8

## @lunora/cli [1.0.0-alpha.14](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.13...@lunora/cli@1.0.0-alpha.14) (2026-06-25)

### Bug Fixes

* **cli:** pin overlay deps to concrete version ([eb71417](https://github.com/anolilab/lunora/commit/eb714173bcb4f273f17cf41732a1cd32c4408024))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.5
* **@lunora/config:** upgraded to 1.0.0-alpha.7

## @lunora/cli [1.0.0-alpha.13](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.12...@lunora/cli@1.0.0-alpha.13) (2026-06-25)

### Bug Fixes

* **cli:** pin scaffold deps to concrete version ([54cd8ae](https://github.com/anolilab/lunora/commit/54cd8ae441bd48042bc0d63d83717e75821d911b))

## @lunora/cli [1.0.0-alpha.12](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.11...@lunora/cli@1.0.0-alpha.12) (2026-06-25)

### Bug Fixes

* **cli:** align task rows to the badge gutter ([55a380e](https://github.com/anolilab/lunora/commit/55a380edd7c0b82e8ded08fab03d48d5c189457d))
* **cli:** merge schema extension into default export ([4530f38](https://github.com/anolilab/lunora/commit/4530f38390ebbfa481b3e0f96a6bf568d7220ec9))

## @lunora/cli [1.0.0-alpha.11](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.10...@lunora/cli@1.0.0-alpha.11) (2026-06-25)

### Bug Fixes

* **cli:** align progress bar and fix overwrite ([7ce48fd](https://github.com/anolilab/lunora/commit/7ce48fd3e59e64d93a9e23d0b49b5b7e9f4e33fe))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.4
* **@lunora/config:** upgraded to 1.0.0-alpha.6
* **@lunora/seed:** upgraded to 1.0.0-alpha.2

## @lunora/cli [1.0.0-alpha.10](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.9...@lunora/cli@1.0.0-alpha.10) (2026-06-25)

### Features

* **cli:** rebuild init DX in create-astro style ([36638dc](https://github.com/anolilab/lunora/commit/36638dc6b08978509da90861f3b9292205c10300))

### Bug Fixes

* remove not needed package ([d254595](https://github.com/anolilab/lunora/commit/d254595cbc0eb689724fecb87345dbbb30a2245f))


### Dependencies

* **@lunora/config:** upgraded to 1.0.0-alpha.5

## @lunora/cli [1.0.0-alpha.9](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.8...@lunora/cli@1.0.0-alpha.9) (2026-06-24)

### Features

* **cli:** prompt for binding values on init/add instead of shipping placeholders ([f7538db](https://github.com/anolilab/lunora/commit/f7538dbc3e43ad94416e86255976a94606228e16))

## @lunora/cli [1.0.0-alpha.8](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.7...@lunora/cli@1.0.0-alpha.8) (2026-06-24)

### Features

* **r2sql:** typed R2 SQL client with window functions, DISTINCT and set ops ([#26](https://github.com/anolilab/lunora/issues/26)) ([fe9546b](https://github.com/anolilab/lunora/commit/fe9546bb3473875d47939bf93e6fbb81084a07aa))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.3
* **@lunora/config:** upgraded to 1.0.0-alpha.4
* **@lunora/d1:** upgraded to 1.0.0-alpha.4

## @lunora/cli [1.0.0-alpha.7](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.6...@lunora/cli@1.0.0-alpha.7) (2026-06-23)

### Bug Fixes

* **templates:** replace hardcoded worker port with VITE_LUNORA_URL env ([98e539d](https://github.com/anolilab/lunora/commit/98e539de32acf07c2cabd1ce73c5e52522dae3a1))

## @lunora/cli [1.0.0-alpha.6](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.5...@lunora/cli@1.0.0-alpha.6) (2026-06-23)

### Features

* **cli:** branded init flow — name prompt, spinners, install offer ([fcdfee4](https://github.com/anolilab/lunora/commit/fcdfee450b1ee26b1c9733c50919821dc13e79ed))
* **cli:** create-vite overlay init for SPA frameworks ([fd394c1](https://github.com/anolilab/lunora/commit/fd394c17583dea3059344c2c04188f8cee32e506))
* **cli:** extend the init feature offer beyond auth + email ([e3c4507](https://github.com/anolilab/lunora/commit/e3c4507889e3787b76c61214faacedc163cce5e5))
* **cli:** interactive template picker, ASCII title, non-interactive guard ([ac3f7f3](https://github.com/anolilab/lunora/commit/ac3f7f3c0d2b3d8374a5ff4829810d3f54d60e0d))
* **cli:** offer analog and react-router in the init picker ([8da95b1](https://github.com/anolilab/lunora/commit/8da95b1769c3e759e7bf18a0ed616d9ec44f5fde))

### Bug Fixes

* **cli:** clearer non-interactive init error + tidy test name ([b477b26](https://github.com/anolilab/lunora/commit/b477b26d068d67b5669b025c0b3d0fd2fbff6d7b))
* **cli:** install dependencies as the last init step ([185108d](https://github.com/anolilab/lunora/commit/185108de3ac6138230e286e2d430fb1ecd0d32e8))
* fixed packem config ([633cfe6](https://github.com/anolilab/lunora/commit/633cfe6bb0a3c05e6b00607340013e957c0000bb))
* **templates:** conform vite-react template; stabilize cli deploy CI test ([39d7a0e](https://github.com/anolilab/lunora/commit/39d7a0eccfc8a98154e1a0c66d97956d3273a6ae))

### Documentation

* **cli:** design for the create-vite overlay init engine ([4d196dc](https://github.com/anolilab/lunora/commit/4d196dcf7cc19d560b62bbd40543960376d1942f))

### Code Refactoring

* **cli:** drop bespoke vite-react template, default to create-vite overlay ([bebf7e7](https://github.com/anolilab/lunora/commit/bebf7e7f3c47f3309a59377fb8e75299b1c503ab))

## @lunora/cli [1.0.0-alpha.5](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.4...@lunora/cli@1.0.0-alpha.5) (2026-06-22)

### Features

* **cli:** branded TUI wizard, spinners, searchable lists, all confirms ([4333e01](https://github.com/anolilab/lunora/commit/4333e01e4808d568a3115af4beae9d8f09562562))
* **cli:** rebuild the vite template into a working realtime starter ([ad9ec90](https://github.com/anolilab/lunora/commit/ad9ec907eb56ecebddd2b44f9f0344146258241a))
* **cli:** rich @visulima/tui prompts for init/add selection ([964c7ef](https://github.com/anolilab/lunora/commit/964c7efb02735bbf1d5ad2d5755e5d334cec1fb6))

### Bug Fixes

* **cli:** address thermos review of the TUI prompts ([4777356](https://github.com/anolilab/lunora/commit/47773569f2d6c1870729bde3b837a46a1b70e257))

### Code Refactoring

* **cli:** rename the vite template to vite-react ([05a0573](https://github.com/anolilab/lunora/commit/05a057371581cc7f10bf050f07325be2f71870aa))

## @lunora/cli [1.0.0-alpha.4](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.3...@lunora/cli@1.0.0-alpha.4) (2026-06-22)

### Bug Fixes

* **cli:** make scaffolded projects installable ([7f0d172](https://github.com/anolilab/lunora/commit/7f0d172f6629cc1ac836ea862206e1bab23ef9ff))

## @lunora/cli [1.0.0-alpha.3](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.2...@lunora/cli@1.0.0-alpha.3) (2026-06-22)

### Features

* **cli:** add --ref to init and registry commands ([ffe26aa](https://github.com/anolilab/lunora/commit/ffe26aa726babb9f587ac3403856fc35ce60e4f9))

### Miscellaneous Chores

* **deps:** wire fallow into every package ([896a81d](https://github.com/anolilab/lunora/commit/896a81d39a064293234bba3b734cde1036e81a67))

### Code Refactoring

* remove dead code flagged by fallow ([be57eca](https://github.com/anolilab/lunora/commit/be57ecaf4d6f3bc95d7b1a5876305dfb2af80e45))

## @lunora/cli [1.0.0-alpha.2](https://github.com/anolilab/lunora/compare/@lunora/cli@1.0.0-alpha.1...@lunora/cli@1.0.0-alpha.2) (2026-06-22)

### Documentation

* fix homepage/cli scaffold command to lunorash@alpha ([8b69b5a](https://github.com/anolilab/lunora/commit/8b69b5af1ad8c2fd6f8bbc96292bc05cc067ffd7))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.2
* **@lunora/config:** upgraded to 1.0.0-alpha.2
* **@lunora/d1:** upgraded to 1.0.0-alpha.2

## @lunora/cli 1.0.0-alpha.1 (2026-06-21)

### Features

* publish all packages publicly for the initial alpha release ([91781b4](https://github.com/anolilab/lunora/commit/91781b485bf7a9891805c6851fe393de5f87ef40))

### Styles

* format source with prettier and ignore generated artifacts ([c63b52a](https://github.com/anolilab/lunora/commit/c63b52a05578b8476cf627babe246acd9730c0f9))

### Miscellaneous Chores

* lunora start ([786b573](https://github.com/anolilab/lunora/commit/786b5735d986bca4df64ccf642273a085bf7d574))
* normalize package.json key order ([d7a25f0](https://github.com/anolilab/lunora/commit/d7a25f00e0f665dd113ad17e98081b9bd69a1989))

### Build System

* **deps:** update @visulima/* packages to latest alpha ([b1c1f14](https://github.com/anolilab/lunora/commit/b1c1f140f79b1804c12ea4e4b08b3ebe5d3e39ef))


### Dependencies

* **@lunora/codegen:** upgraded to 1.0.0-alpha.1
* **@lunora/config:** upgraded to 1.0.0-alpha.1
* **@lunora/container:** upgraded to 1.0.0-alpha.1
* **@lunora/d1:** upgraded to 1.0.0-alpha.1
* **@lunora/seed:** upgraded to 1.0.0-alpha.1
* **@lunora/server:** upgraded to 1.0.0-alpha.1
* **@lunora/studio:** upgraded to 1.0.0-alpha.1
* **@lunora/values:** upgraded to 1.0.0-alpha.1
