## @lunora/codegen [1.0.0-alpha.502](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.501...@lunora/codegen@1.0.0-alpha.502) (2026-12-22)

- fix(codegen): read a map spread again after another spread (#2133)

## @lunora/codegen [1.0.0-alpha.501](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.500...@lunora/codegen@1.0.0-alpha.501) (2026-12-22)

- fix(codegen): stop dropping declarations and settings without a word (#2106)

## @lunora/codegen [1.0.0-alpha.500](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.499...@lunora/codegen@1.0.0-alpha.500) (2026-12-22)

- fix(codegen): expand tuple return types over module-local types (#2119)

## @lunora/codegen [1.0.0-alpha.499](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.498...@lunora/codegen@1.0.0-alpha.499) (2026-12-22)

- fix(do): file logs, spans and query metrics under the call that made them (#2112)
- fix(codegen): generate SDK types that match the function they belong to (#2111)
- fix(sql-store)!: make tables with a min or max index writable on postgres and mysql (#2102)
- build(deps)!: update dependencies and fix all audit findings (#2113)
- fix(seed)!: seed tables with bigint, bytes, geo and unique boolean columns (#2080)

## @lunora/codegen [1.0.0-alpha.498](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.497...@lunora/codegen@1.0.0-alpha.498) (2026-12-22)

- fix(advisor): keep a prefix index that findMany or a relation load walks in order (#2116)

## @lunora/codegen [1.0.0-alpha.497](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.496...@lunora/codegen@1.0.0-alpha.497) (2026-12-22)

- fix(agent)!: release threads held by cancelled, timed-out and voice runs (#2077)
- fix(codegen): stop dropping cron arguments and null from generated output (#2087)
- fix(codegen): stop local types in Omit/Pick/Record return types breaking the generated API (#2115)
- fix(advisor): keep a prefix index that a read takes in its own order (#2114)

## @lunora/codegen [1.0.0-alpha.496](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.495...@lunora/codegen@1.0.0-alpha.496) (2026-12-22)

- fix: close the review findings left open on service identity and named databases (#2079)

## @lunora/codegen [1.0.0-alpha.495](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.494...@lunora/codegen@1.0.0-alpha.495) (2026-12-22)

- release every package

## @lunora/codegen [1.0.0-alpha.494](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.493...@lunora/codegen@1.0.0-alpha.494) (2026-12-22)

- feat(server): let a global table live in a named D1 database (#2066)

## @lunora/codegen [1.0.0-alpha.493](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.492...@lunora/codegen@1.0.0-alpha.493) (2026-12-22)

- feat(server): let a service call prove which app is calling (#2063)

## @lunora/codegen [1.0.0-alpha.492](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.491...@lunora/codegen@1.0.0-alpha.492) (2026-12-21)

- fix(codegen, server)!: refuse an rls policy for an undeclared table (#2036)

## @lunora/codegen [1.0.0-alpha.491](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.490...@lunora/codegen@1.0.0-alpha.491) (2026-12-21)

- fix(shard-engine): stop declared renames splitting data, hiding rolled-back rows, or breaking replay (#2010)

## @lunora/codegen [1.0.0-alpha.490](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.489...@lunora/codegen@1.0.0-alpha.490) (2026-12-21)

- security: stop masks, export signatures and approval prompts silently not applying (#2011)

## @lunora/codegen [1.0.0-alpha.489](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.488...@lunora/codegen@1.0.0-alpha.489) (2026-12-20)

- fix(live): stop a client choosing its replay window and fix the retained-topic replay path (#2007)

## @lunora/codegen [1.0.0-alpha.488](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.487...@lunora/codegen@1.0.0-alpha.488) (2026-12-20)

- refactor(do)!: take a topic's retention from the worker's subscribe call (#2000)

## @lunora/codegen [1.0.0-alpha.487](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.486...@lunora/codegen@1.0.0-alpha.487) (2026-12-20)

- feat(live): keep recent messages on opt-in topics (#1988)

## @lunora/codegen [1.0.0-alpha.486](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.485...@lunora/codegen@1.0.0-alpha.486) (2026-12-20)

- feat(do): evaluate alert rules on the shard alarm and list them in Studio (#1993)

## @lunora/codegen [1.0.0-alpha.485](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.484...@lunora/codegen@1.0.0-alpha.485) (2026-12-20)

- feat(shard-engine)!: derive mask index fields from the writer's schema (#1980)

## @lunora/codegen [1.0.0-alpha.484](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.483...@lunora/codegen@1.0.0-alpha.484) (2026-12-20)

- feat(advisor): flag masked tables with undeclared index fields (#1977)

## @lunora/codegen [1.0.0-alpha.483](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.482...@lunora/codegen@1.0.0-alpha.483) (2026-12-20)

- feat(schema): rename a table or column in place with .renamedFrom() (#1986)

## @lunora/codegen [1.0.0-alpha.482](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.481...@lunora/codegen@1.0.0-alpha.482) (2026-12-19)

- feat(live)!: add ctx.live.revoke to end a user's open subscriptions (#1968)

## @lunora/codegen [1.0.0-alpha.481](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.480...@lunora/codegen@1.0.0-alpha.481) (2026-12-18)

- feat(cloudflare-access): sign Access visitors in across the browser and server (#1940)

## @lunora/codegen [1.0.0-alpha.480](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.479...@lunora/codegen@1.0.0-alpha.480) (2026-12-18)

- fix(codegen): follow assignments to a let that holds a sink key (#1954)

## @lunora/codegen [1.0.0-alpha.479](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.478...@lunora/codegen@1.0.0-alpha.479) (2026-12-18)

- fix(codegen): judge getMany batches built by filter, flat and flatMap (#1952)

## @lunora/codegen [1.0.0-alpha.478](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.477...@lunora/codegen@1.0.0-alpha.478) (2026-12-18)

- feat(bindings): read many KV keys in one operation with ctx.kv.getMany (#1942)

## @lunora/codegen [1.0.0-alpha.477](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.476...@lunora/codegen@1.0.0-alpha.477) (2026-12-18)

- fix(auth): stop sharing in-flight migration promises across requests (#1948)

## @lunora/codegen [1.0.0-alpha.476](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.475...@lunora/codegen@1.0.0-alpha.476) (2026-12-18)

- fix(shard-engine): replay remote-write updates as the rows the mirror stored (#1939)

## @lunora/codegen [1.0.0-alpha.475](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.474...@lunora/codegen@1.0.0-alpha.475) (2026-12-17)

- feat(cli): commit lunora dev mutations to deployed shards under --allow-remote-writes (#1930)

## @lunora/codegen [1.0.0-alpha.474](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.473...@lunora/codegen@1.0.0-alpha.474) (2026-12-17)

- fix(bindings): stop deletes leaving vectors behind for deleted rows (#1918)

## @lunora/codegen [1.0.0-alpha.473](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.472...@lunora/codegen@1.0.0-alpha.473) (2026-12-17)

- feat(cli): follow deployed shard data live under lunora dev --remote-data (#1927)

## @lunora/codegen [1.0.0-alpha.472](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.471...@lunora/codegen@1.0.0-alpha.472) (2026-12-16)

- fix(codegen): stop tracing listener events through getters and name their file (#1926)

## @lunora/codegen [1.0.0-alpha.471](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.470...@lunora/codegen@1.0.0-alpha.471) (2026-12-16)

- feat(codegen): trace listener events through const objects and warn when one cannot be traced (#1925)

## @lunora/codegen [1.0.0-alpha.470](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.469...@lunora/codegen@1.0.0-alpha.470) (2026-12-16)

- feat(server): add typed application events (#1898)

## @lunora/codegen [1.0.0-alpha.469](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.468...@lunora/codegen@1.0.0-alpha.469) (2026-12-16)

- feat(server): add forbid() policies and nudge towards rls("required") (#1901)
- feat(cli)!: app secrets in the gate, `doctor --strict` replaces `env doctor`, `alchemy init` (#1881)
- feat: explain an RLS decision from Studio, MCP and the CLI (#1895)
- feat(runtime)!: follow declared jurisdiction in clients (#1890)

## @lunora/codegen [1.0.0-alpha.468](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.467...@lunora/codegen@1.0.0-alpha.468) (2026-12-15)

- fix(runtime): skip jurisdiction pin in local dev (#1889)

## @lunora/codegen [1.0.0-alpha.467](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.466...@lunora/codegen@1.0.0-alpha.467) (2026-12-09)

- feat(server)!: add defineLock for non-blocking action locks (#1868)

## @lunora/codegen [1.0.0-alpha.466](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.465...@lunora/codegen@1.0.0-alpha.466) (2026-12-06)

- fix(server): judge write policies on the row the store writes (#1865)

## @lunora/codegen [1.0.0-alpha.465](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.464...@lunora/codegen@1.0.0-alpha.465) (2026-12-06)

- fix(values)!: type a write by what a v.from schema accepts (#1862)

## @lunora/codegen [1.0.0-alpha.464](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.463...@lunora/codegen@1.0.0-alpha.464) (2026-12-06)

- feat(notify)!: per-tenant chat and webhook destinations with a guard (#1863)

## @lunora/codegen [1.0.0-alpha.463](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.462...@lunora/codegen@1.0.0-alpha.463) (2026-12-06)

- feat(queue): reject malformed queue and topic messages with a schema (#1856)

## @lunora/codegen [1.0.0-alpha.462](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.461...@lunora/codegen@1.0.0-alpha.462) (2026-12-06)

- feat(workflow): reject bad workflow params before the run starts (#1854)

## @lunora/codegen [1.0.0-alpha.461](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.460...@lunora/codegen@1.0.0-alpha.461) (2026-12-05)

- fix(codegen): keep the registry loading when an export goes missing (#1852)

## @lunora/codegen [1.0.0-alpha.460](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.459...@lunora/codegen@1.0.0-alpha.460) (2026-12-05)

- fix: make silent failures loud across packages (#1846)

## @lunora/codegen [1.0.0-alpha.459](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.458...@lunora/codegen@1.0.0-alpha.459) (2026-12-04)

- fix(auth): let .auth() serve an app whose schema declares the auth tables (#1820)

## @lunora/codegen [1.0.0-alpha.458](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.457...@lunora/codegen@1.0.0-alpha.458) (2026-12-01)

- refactor(ai)!: move off the deprecated workers-ai-provider (#1805)

## @lunora/codegen [1.0.0-alpha.457](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.456...@lunora/codegen@1.0.0-alpha.457) (2026-12-01)

- deps(test)!: update vitest to 5 and CodSpeed to 6 (#1804)

## @lunora/codegen [1.0.0-alpha.456](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.455...@lunora/codegen@1.0.0-alpha.456) (2026-12-01)

- perf(codegen)!: keep drizzle typings out of apps with global tables (#1787)

## @lunora/codegen [1.0.0-alpha.455](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.454...@lunora/codegen@1.0.0-alpha.455) (2026-11-30)

- perf(codegen)!: keep drizzle typings out of apps that do not use drizzle (#1783)

## @lunora/codegen [1.0.0-alpha.454](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.453...@lunora/codegen@1.0.0-alpha.454) (2026-11-30)

- fix(platform-node): let queries wait for an open mutation instead of failing with 503 (#1784)

## @lunora/codegen [1.0.0-alpha.453](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.452...@lunora/codegen@1.0.0-alpha.453) (2026-11-30)

- perf(cli): print help without loading the sdk generators (#1779)

## @lunora/codegen [1.0.0-alpha.452](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.451...@lunora/codegen@1.0.0-alpha.452) (2026-11-30)

- perf(do): remember that a shard has no changelog (#1773)

## @lunora/codegen [1.0.0-alpha.451](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.450...@lunora/codegen@1.0.0-alpha.451) (2026-11-29)

- perf(server)!: install ctx.db table accessors from one shared map (#1770)

## @lunora/codegen [1.0.0-alpha.450](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.449...@lunora/codegen@1.0.0-alpha.450) (2026-11-29)

- perf(cli): keep a large backend's dev start within the default heap (#1752)

## @lunora/codegen [1.0.0-alpha.449](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.448...@lunora/codegen@1.0.0-alpha.449) (2026-11-29)

- perf(vite): keep the codegen project after a failed run (#1762)

## @lunora/codegen [1.0.0-alpha.448](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.447...@lunora/codegen@1.0.0-alpha.448) (2026-11-29)

- perf(codegen): converge the inference fixpoint on the first pass (#1759)

## @lunora/codegen [1.0.0-alpha.447](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.446...@lunora/codegen@1.0.0-alpha.447) (2026-11-29)

- perf(codegen): cut the export scan and the per-save re-read and re-resolve (#1754)

## @lunora/codegen [1.0.0-alpha.446](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.445...@lunora/codegen@1.0.0-alpha.446) (2026-11-29)

- feat(server): add typed routes for the HTTP QUERY method (#1748)

## @lunora/codegen [1.0.0-alpha.445](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.444...@lunora/codegen@1.0.0-alpha.445) (2026-11-28)

- Updated dependency @lunora/container@1.0.0-alpha.109

## @lunora/codegen [1.0.0-alpha.444](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.443...@lunora/codegen@1.0.0-alpha.444) (2026-11-27)

- fix(scheduler)!: scope a fixed dedupKey by user and function (#1722)

## @lunora/codegen [1.0.0-alpha.443](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.442...@lunora/codegen@1.0.0-alpha.443) (2026-11-25)

- feat(payment)!: add getSubscriptionStatus, a live provider read (#1706)

## @lunora/codegen [1.0.0-alpha.442](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.441...@lunora/codegen@1.0.0-alpha.442) (2026-11-24)

- feat(payment)!: add scoped facade for server work (#1704)

## @lunora/codegen [1.0.0-alpha.441](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.440...@lunora/codegen@1.0.0-alpha.441) (2026-11-24)

- fix(advisor): keep table accepts exact and skip CAPTCHA on admin actions (#1690)

## @lunora/codegen [1.0.0-alpha.440](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.439...@lunora/codegen@1.0.0-alpha.440) (2026-11-24)

- fix(advisor): let reviewed WARN and INFO findings be accepted (#1685)

## @lunora/codegen [1.0.0-alpha.439](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.438...@lunora/codegen@1.0.0-alpha.439) (2026-11-24)

- fix(auth)!: match duplicate emails on a canonical column (#1681)

## @lunora/codegen [1.0.0-alpha.438](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.437...@lunora/codegen@1.0.0-alpha.438) (2026-11-24)

- fix(do)!: stop subscribers being rate-limited for other users' writes (#1661)
- security(codegen): fail the build when a whisper authorizer is dropped (#1664)

## @lunora/codegen [1.0.0-alpha.437](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.436...@lunora/codegen@1.0.0-alpha.437) (2026-11-23)

- fix: keep migrate generate from overwriting, make presence follow room changes (#1643)

## @lunora/codegen [1.0.0-alpha.436](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.435...@lunora/codegen@1.0.0-alpha.436) (2026-11-23)

- fix(scheduler): run a job scheduled under an id that already fired (#1652)

## @lunora/codegen [1.0.0-alpha.435](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.434...@lunora/codegen@1.0.0-alpha.435) (2026-11-23)

- fix(payment)!: stop double refunds and a paid subscriber losing access (#1653)

## @lunora/codegen [1.0.0-alpha.434](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.433...@lunora/codegen@1.0.0-alpha.434) (2026-11-23)

- security(auth): record admin operations in the audit trail (#1660)

## @lunora/codegen [1.0.0-alpha.433](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.432...@lunora/codegen@1.0.0-alpha.433) (2026-11-23)

- security(agent)!: stop a reused tool-call id skipping approval (#1657)

## @lunora/codegen [1.0.0-alpha.432](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.431...@lunora/codegen@1.0.0-alpha.432) (2026-11-23)

- fix(do): close the gaps reviewers found in the global refresh (#1674)

## @lunora/codegen [1.0.0-alpha.431](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.430...@lunora/codegen@1.0.0-alpha.431) (2026-11-23)

- fix(auth)!: stop banned users and failed key revokes passing silently (#1634)

## @lunora/codegen [1.0.0-alpha.430](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.429...@lunora/codegen@1.0.0-alpha.430) (2026-11-23)

- fix(do): refresh live queries on other shards after global writes (#1673)

## @lunora/codegen [1.0.0-alpha.429](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.428...@lunora/codegen@1.0.0-alpha.429) (2026-11-22)

- fix: publish correct dependency ranges and stop typing absent global columns as null (#1669)

## @lunora/codegen [1.0.0-alpha.428](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.427...@lunora/codegen@1.0.0-alpha.428) (2026-11-20)

- feat(cloud)!: lunora cloud control plane on workers for platforms (#85)

## @lunora/codegen [1.0.0-alpha.427](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.426...@lunora/codegen@1.0.0-alpha.427) (2026-11-20)

- feat(platform-node): deliver mail on the Node target (#1551) (#1624)

## @lunora/codegen [1.0.0-alpha.426](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.425...@lunora/codegen@1.0.0-alpha.426) (2026-11-18)

- feat(cli): deploy a Node app as a container (#1551) (#1625)

## @lunora/codegen [1.0.0-alpha.425](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.424...@lunora/codegen@1.0.0-alpha.425) (2026-11-18)

- fix(codegen): see reassigned callback parameters in isReassignedBinding (#1627)

## @lunora/codegen [1.0.0-alpha.424](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.423...@lunora/codegen@1.0.0-alpha.424) (2026-11-18)

- fix(codegen)!: finish the identity-scope follow-ups (#1605) (#1614)

## @lunora/codegen [1.0.0-alpha.423](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.422...@lunora/codegen@1.0.0-alpha.423) (2026-11-18)

- feat(platform-node): run crons, secrets and Hyperdrive on the Node target (#1551) (#1618)

## @lunora/codegen [1.0.0-alpha.422](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.421...@lunora/codegen@1.0.0-alpha.422) (2026-11-17)

- fix(codegen): fail closed on ctx paths the ip-read analysis loses (#1605) (#1613)

## @lunora/codegen [1.0.0-alpha.421](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.420...@lunora/codegen@1.0.0-alpha.421) (2026-11-17)

- fix(codegen): refine identity-scope rules and wrangler directive keys (#1612)

## @lunora/codegen [1.0.0-alpha.420](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.419...@lunora/codegen@1.0.0-alpha.420) (2026-11-16)

- perf(codegen)!: load studio documents on their routes and ship them as static assets (#1499)

## @lunora/codegen [1.0.0-alpha.419](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.418...@lunora/codegen@1.0.0-alpha.419) (2026-11-16)

- security(codegen): accept only identity fields as an owner-field guard (#1603)

## @lunora/codegen [1.0.0-alpha.418](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.417...@lunora/codegen@1.0.0-alpha.418) (2026-11-14)

- feat(team-chat): gate channels on membership and drop the attachment suppression (#1593)

## @lunora/codegen [1.0.0-alpha.417](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.416...@lunora/codegen@1.0.0-alpha.417) (2026-11-14)

- fix(codegen): accept an identity-bound guard that dominates an IDOR sink (#1592)

## @lunora/codegen [1.0.0-alpha.416](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.415...@lunora/codegen@1.0.0-alpha.416) (2026-11-14)

- fix(codegen): scope kv, storage and container keys by identity only (#1588)

## @lunora/codegen [1.0.0-alpha.415](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.414...@lunora/codegen@1.0.0-alpha.415) (2026-11-14)

- feat(advisor): suppress one finding at one site with an inline directive (#1587)

## @lunora/codegen [1.0.0-alpha.414](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.413...@lunora/codegen@1.0.0-alpha.414) (2026-11-14)

- feat(advisor): report source locations on schema and config findings (#1586)

## @lunora/codegen [1.0.0-alpha.413](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.412...@lunora/codegen@1.0.0-alpha.413) (2026-11-14)

- feat(advisor): report declaration file and line on declaration findings (#1584)

## @lunora/codegen [1.0.0-alpha.412](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.411...@lunora/codegen@1.0.0-alpha.412) (2026-11-14)

- fix(codegen): follow body destructures and composed locals in the args taint (#1569)
- fix(codegen): follow sql text through consts and casts for sql_injection_risk (#1565)
- fix(codegen): see aliased rls() middleware, definePolicies tables and const base builders (#1572)
- fix(codegen): see ctx.db facade writes in the identity and insert feeders (#1566)
- fix(codegen): resolve tables defined outside the defineSchema literal (#1589)
- fix(codegen): follow more handler shapes for privileged dispatches (#1574)
- fix(codegen): fold numeric duration arithmetic for expiry and tolerance lints (#1577)

## @lunora/codegen [1.0.0-alpha.411](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.410...@lunora/codegen@1.0.0-alpha.411) (2026-11-14)

- security(storage): add authorizeSignedGet for serveStorageObject (#1542)

## @lunora/codegen [1.0.0-alpha.410](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.409...@lunora/codegen@1.0.0-alpha.410) (2026-11-13)

- feat(codegen): emit a watch stream form for every query (#1598)

## @lunora/codegen [1.0.0-alpha.409](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.408...@lunora/codegen@1.0.0-alpha.409) (2026-11-13)

- security(payment)!: owner-checked subscription changes, replace the raw adapter with provider (#1544)

## @lunora/codegen [1.0.0-alpha.408](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.407...@lunora/codegen@1.0.0-alpha.408) (2026-11-11)

- feat(auth): add API keys via the apiKey() plugin (#1526)

## @lunora/codegen [1.0.0-alpha.407](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.406...@lunora/codegen@1.0.0-alpha.407) (2026-11-10)

- feat(codegen): type user-column claims on ctx.auth from the auth config (#1525)

## @lunora/codegen [1.0.0-alpha.406](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.405...@lunora/codegen@1.0.0-alpha.406) (2026-11-09)

- feat(cli): apply generated SQL migrations per stage (#1516)

## @lunora/codegen [1.0.0-alpha.405](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.404...@lunora/codegen@1.0.0-alpha.405) (2026-11-07)

- feat(notify): forward FCM platform fields, add topic sends (#1505)

## @lunora/codegen [1.0.0-alpha.404](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.403...@lunora/codegen@1.0.0-alpha.404) (2026-11-05)

- feat(vite): dev-loop hints, binding-drift notice and env.ts check (#1494)

## @lunora/codegen [1.0.0-alpha.403](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.402...@lunora/codegen@1.0.0-alpha.403) (2026-11-05)

- fix(codegen): read the lunora.config booleans the validator accepts (#1500)
- feat(codegen): validate lunora.config; Access-aware health probe; env queue warning (#1492)

## @lunora/codegen [1.0.0-alpha.402](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.401...@lunora/codegen@1.0.0-alpha.402) (2026-11-05)

- feat(config): security and cache headers for static assets, scoped run_worker_first (#1487)

## @lunora/codegen [1.0.0-alpha.401](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.400...@lunora/codegen@1.0.0-alpha.401) (2026-11-05)

- fix(client): restart a paginated feed when the server refuses its cursor (#1496)

## @lunora/codegen [1.0.0-alpha.400](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.399...@lunora/codegen@1.0.0-alpha.400) (2026-11-04)

- feat(config): ask an fcm channel with its own token only for FCM_PROJECT_ID (#1479)

## @lunora/codegen [1.0.0-alpha.399](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.398...@lunora/codegen@1.0.0-alpha.399) (2026-11-04)

- Serve the advisor procedure list from a generated sidecar and an opt-in companion Worker instead of the generated worker (#1465, #1473). Breaking on alpha: `__lunora_admin__:getAdvisorProcedures`, `ShardDO.advisorProcedures()` and the `LUNORA_ADVISOR_PROCEDURES` literal are removed; re-run `lunora codegen` after upgrading, or `tsc` fails with TS4113 on the old `_generated/shard.ts`.

## @lunora/codegen [1.0.0-alpha.398](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.397...@lunora/codegen@1.0.0-alpha.398) (2026-11-03)

- fix(ci): mark test fixtures so the secrets scan passes (#1470)

## @lunora/codegen [1.0.0-alpha.397](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.396...@lunora/codegen@1.0.0-alpha.397) (2026-11-03)

- fix: resolve open review defects across agent, client, codegen and SDKs (#1460)

## @lunora/codegen 1.0.0-alpha.397 (2026-11-03)

- fix: resolve open review defects across agent, client, codegen and SDKs (#1460)

## @lunora/codegen [1.0.0-alpha.396](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.395...@lunora/codegen@1.0.0-alpha.396) (2026-11-03)

### Build System

* **typecheck:** check lint:types with tsrs instead of tsc ([#1450](https://github.com/anolilab/lunora/issues/1450)) ([34dab36](https://github.com/anolilab/lunora/commit/34dab36db2d19fdfa95dcedf470994fa660002b4))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.286
* **@lunora/agent:** upgraded to 1.0.0-alpha.280
* **@lunora/client:** upgraded to 1.0.0-alpha.285
* **@lunora/do:** upgraded to 1.0.0-alpha.280
* **@lunora/payment:** upgraded to 1.0.0-alpha.268
* **@lunora/server:** upgraded to 1.0.0-alpha.267
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.186

## @lunora/codegen [1.0.0-alpha.395](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.394...@lunora/codegen@1.0.0-alpha.395) (2026-11-03)

### Bug Fixes

* **sql-store:** let global reads ask for the primary ([#1449](https://github.com/anolilab/lunora/issues/1449)) ([490a8fa](https://github.com/anolilab/lunora/commit/490a8fa203fe2f170e62d71239ca5d54b0b28051))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.285
* **@lunora/agent:** upgraded to 1.0.0-alpha.279
* **@lunora/platform:** upgraded to 1.0.0-alpha.80
* **@lunora/queue:** upgraded to 1.0.0-alpha.143
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.168
* **@lunora/bindings:** upgraded to 1.0.0-alpha.151
* **@lunora/client:** upgraded to 1.0.0-alpha.284
* **@lunora/do:** upgraded to 1.0.0-alpha.279
* **@lunora/payment:** upgraded to 1.0.0-alpha.267
* **@lunora/server:** upgraded to 1.0.0-alpha.266
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.185

## @lunora/codegen [1.0.0-alpha.394](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.393...@lunora/codegen@1.0.0-alpha.394) (2026-11-02)

### Bug Fixes

* **agent:** run agent tools on the shard the run started from ([#1416](https://github.com/anolilab/lunora/issues/1416)) ([2a2d233](https://github.com/anolilab/lunora/commit/2a2d233dc53973fffb5d4df2ccbf0755d52a7923))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.278
* **@lunora/client:** upgraded to 1.0.0-alpha.283

## @lunora/codegen [1.0.0-alpha.393](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.392...@lunora/codegen@1.0.0-alpha.393) (2026-11-02)

### Bug Fixes

* **codegen:** type lazy manifest cache policy as required ([#1448](https://github.com/anolilab/lunora/issues/1448)) ([dfb3df4](https://github.com/anolilab/lunora/commit/dfb3df4d06a184327a728f40e19bb939fec6f93f))

## @lunora/codegen [1.0.0-alpha.392](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.391...@lunora/codegen@1.0.0-alpha.392) (2026-11-02)

### Bug Fixes

* **cli,codegen:** restore doc comments and treat an empty config as a change ([#1447](https://github.com/anolilab/lunora/issues/1447)) ([4d29823](https://github.com/anolilab/lunora/commit/4d29823c41883c73fd0528f37ad38e3f43c65c19))

## @lunora/codegen [1.0.0-alpha.391](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.390...@lunora/codegen@1.0.0-alpha.391) (2026-11-02)

### Bug Fixes

* **codegen:** read lazy functions where codegen reads excludes ([#1444](https://github.com/anolilab/lunora/issues/1444)) ([d4f9d49](https://github.com/anolilab/lunora/commit/d4f9d490a7c04cf93a5f451319fef03da7354f4c))

### Performance Improvements

* **agent:** add a startup-light @lunora/agent/core entry ([#1415](https://github.com/anolilab/lunora/issues/1415)) ([59261a3](https://github.com/anolilab/lunora/commit/59261a32dbd6046c6a6591a2327698b6dbc9baa2))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.277

## @lunora/codegen [1.0.0-alpha.390](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.389...@lunora/codegen@1.0.0-alpha.390) (2026-11-02)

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

## @lunora/codegen [1.0.0-alpha.389](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.388...@lunora/codegen@1.0.0-alpha.389) (2026-11-02)

### Features

* **runtime:** named, revocable admin tokens ([#1402](https://github.com/anolilab/lunora/issues/1402)) ([6efd702](https://github.com/anolilab/lunora/commit/6efd70285fcfe0dd5525b298494bca771c3f6a8c))

### Bug Fixes

* **do:** hold the shard while a lazy function module loads ([#1413](https://github.com/anolilab/lunora/issues/1413)) ([8001d68](https://github.com/anolilab/lunora/commit/8001d68cee0b9da2cbebe9b781f7cd05762512b8))


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.282
* **@lunora/do:** upgraded to 1.0.0-alpha.278

## @lunora/codegen [1.0.0-alpha.388](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.387...@lunora/codegen@1.0.0-alpha.388) (2026-11-02)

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
* **@lunora/agent:** upgraded to 1.0.0-alpha.275
* **@lunora/container:** upgraded to 1.0.0-alpha.107
* **@lunora/errors:** upgraded to 1.0.0-alpha.84
* **@lunora/queue:** upgraded to 1.0.0-alpha.141
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.166
* **@lunora/values:** upgraded to 1.0.0-alpha.93
* **@lunora/workflow:** upgraded to 1.0.0-alpha.109
* **@lunora/bindings:** upgraded to 1.0.0-alpha.149
* **@lunora/client:** upgraded to 1.0.0-alpha.281
* **@lunora/do:** upgraded to 1.0.0-alpha.276
* **@lunora/payment:** upgraded to 1.0.0-alpha.266
* **@lunora/server:** upgraded to 1.0.0-alpha.264
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.183

## @lunora/codegen [1.0.0-alpha.387](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.386...@lunora/codegen@1.0.0-alpha.387) (2026-11-02)

### Features

* **scheduler:** add retry.forever and an outbox admin surface ([#1378](https://github.com/anolilab/lunora/issues/1378)) ([b83a9ea](https://github.com/anolilab/lunora/commit/b83a9eacccb29b90981f4b55c30066ef4636e2a2))
* **shard-engine,do:** read-byte cap, near-limit and unawaited-work warnings, scheduler lag ([#1398](https://github.com/anolilab/lunora/issues/1398)) ([19a42b8](https://github.com/anolilab/lunora/commit/19a42b8c9adf9ecf99b85eab27ceb954a2310687))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.282
* **@lunora/agent:** upgraded to 1.0.0-alpha.274
* **@lunora/container:** upgraded to 1.0.0-alpha.106
* **@lunora/errors:** upgraded to 1.0.0-alpha.83
* **@lunora/platform:** upgraded to 1.0.0-alpha.78
* **@lunora/queue:** upgraded to 1.0.0-alpha.140
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.165
* **@lunora/values:** upgraded to 1.0.0-alpha.92
* **@lunora/workflow:** upgraded to 1.0.0-alpha.108
* **@lunora/bindings:** upgraded to 1.0.0-alpha.148
* **@lunora/client:** upgraded to 1.0.0-alpha.280
* **@lunora/do:** upgraded to 1.0.0-alpha.275
* **@lunora/payment:** upgraded to 1.0.0-alpha.265
* **@lunora/server:** upgraded to 1.0.0-alpha.263
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.182

## @lunora/codegen [1.0.0-alpha.386](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.385...@lunora/codegen@1.0.0-alpha.386) (2026-11-02)

### Bug Fixes

* **codegen:** type lazy function manifest entries for sensitive args ([#1441](https://github.com/anolilab/lunora/issues/1441)) ([d7e239e](https://github.com/anolilab/lunora/commit/d7e239eb0d15eb4c618c841a353940891a54c52f))

## @lunora/codegen [1.0.0-alpha.385](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.384...@lunora/codegen@1.0.0-alpha.385) (2026-11-02)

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
* **@lunora/agent:** upgraded to 1.0.0-alpha.273
* **@lunora/container:** upgraded to 1.0.0-alpha.105
* **@lunora/errors:** upgraded to 1.0.0-alpha.82
* **@lunora/queue:** upgraded to 1.0.0-alpha.139
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.164
* **@lunora/values:** upgraded to 1.0.0-alpha.91
* **@lunora/workflow:** upgraded to 1.0.0-alpha.107
* **@lunora/bindings:** upgraded to 1.0.0-alpha.147
* **@lunora/client:** upgraded to 1.0.0-alpha.279
* **@lunora/do:** upgraded to 1.0.0-alpha.274
* **@lunora/payment:** upgraded to 1.0.0-alpha.264
* **@lunora/server:** upgraded to 1.0.0-alpha.262
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.181

## @lunora/codegen [1.0.0-alpha.384](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.383...@lunora/codegen@1.0.0-alpha.384) (2026-10-31)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.280
* **@lunora/agent:** upgraded to 1.0.0-alpha.272
* **@lunora/container:** upgraded to 1.0.0-alpha.104
* **@lunora/errors:** upgraded to 1.0.0-alpha.81
* **@lunora/queue:** upgraded to 1.0.0-alpha.138
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.163
* **@lunora/values:** upgraded to 1.0.0-alpha.90
* **@lunora/workflow:** upgraded to 1.0.0-alpha.106
* **@lunora/bindings:** upgraded to 1.0.0-alpha.146
* **@lunora/client:** upgraded to 1.0.0-alpha.277
* **@lunora/do:** upgraded to 1.0.0-alpha.273
* **@lunora/payment:** upgraded to 1.0.0-alpha.263
* **@lunora/server:** upgraded to 1.0.0-alpha.261
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.180

## @lunora/codegen [1.0.0-alpha.383](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.382...@lunora/codegen@1.0.0-alpha.383) (2026-10-31)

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
* **@lunora/agent:** upgraded to 1.0.0-alpha.271
* **@lunora/client:** upgraded to 1.0.0-alpha.276
* **@lunora/do:** upgraded to 1.0.0-alpha.272
* **@lunora/payment:** upgraded to 1.0.0-alpha.262
* **@lunora/server:** upgraded to 1.0.0-alpha.260
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.179

## @lunora/codegen [1.0.0-alpha.382](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.381...@lunora/codegen@1.0.0-alpha.382) (2026-10-31)

### Performance Improvements

* **codegen:** defer queues, email agents, workflows and agents in lazy mode ([#1408](https://github.com/anolilab/lunora/issues/1408)) ([e11e8c2](https://github.com/anolilab/lunora/commit/e11e8c26302de22af4995f0905ca5648e8dc6f8e)), closes [#1166](https://github.com/anolilab/lunora/issues/1166)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.270
* **@lunora/workflow:** upgraded to 1.0.0-alpha.105
* **@lunora/client:** upgraded to 1.0.0-alpha.275

## @lunora/codegen [1.0.0-alpha.381](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.380...@lunora/codegen@1.0.0-alpha.381) (2026-10-31)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.278
* **@lunora/agent:** upgraded to 1.0.0-alpha.269
* **@lunora/container:** upgraded to 1.0.0-alpha.103
* **@lunora/errors:** upgraded to 1.0.0-alpha.80
* **@lunora/platform:** upgraded to 1.0.0-alpha.77
* **@lunora/queue:** upgraded to 1.0.0-alpha.137
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.162
* **@lunora/values:** upgraded to 1.0.0-alpha.89
* **@lunora/workflow:** upgraded to 1.0.0-alpha.104
* **@lunora/bindings:** upgraded to 1.0.0-alpha.145
* **@lunora/client:** upgraded to 1.0.0-alpha.274
* **@lunora/do:** upgraded to 1.0.0-alpha.271
* **@lunora/payment:** upgraded to 1.0.0-alpha.261
* **@lunora/server:** upgraded to 1.0.0-alpha.259
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.178

## @lunora/codegen [1.0.0-alpha.380](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.379...@lunora/codegen@1.0.0-alpha.380) (2026-10-31)

### Performance Improvements

* **do,codegen:** share live queries that never read the caller ([#1401](https://github.com/anolilab/lunora/issues/1401)) ([d57a64c](https://github.com/anolilab/lunora/commit/d57a64cc0d292fab0d01a4f0b394842cf2d0bff8))


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.273
* **@lunora/do:** upgraded to 1.0.0-alpha.270

## @lunora/codegen [1.0.0-alpha.379](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.378...@lunora/codegen@1.0.0-alpha.379) (2026-10-30)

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

* **react,codegen:** cache page keys and evaluate flags concurrently ([#1391](https://github.com/anolilab/lunora/issues/1391)) ([aa302ec](https://github.com/anolilab/lunora/commit/aa302ec401c41ba573a6e772591cc8399f2f56ee))
* **runtime:** build a composed worker once per env, not per request ([#1392](https://github.com/anolilab/lunora/issues/1392)) ([4add08b](https://github.com/anolilab/lunora/commit/4add08bfb05eac62f95bf5ef404843ca92fe5b40))


### Dependencies

* **@lunora/client:** upgraded to 1.0.0-alpha.272

## @lunora/codegen [1.0.0-alpha.378](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.377...@lunora/codegen@1.0.0-alpha.378) (2026-10-30)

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

## @lunora/codegen [1.0.0-alpha.377](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.376...@lunora/codegen@1.0.0-alpha.377) (2026-10-30)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.275
* **@lunora/agent:** upgraded to 1.0.0-alpha.266
* **@lunora/client:** upgraded to 1.0.0-alpha.269
* **@lunora/do:** upgraded to 1.0.0-alpha.267
* **@lunora/payment:** upgraded to 1.0.0-alpha.258
* **@lunora/server:** upgraded to 1.0.0-alpha.256
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.175

## @lunora/codegen [1.0.0-alpha.376](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.375...@lunora/codegen@1.0.0-alpha.376) (2026-10-30)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.274
* **@lunora/agent:** upgraded to 1.0.0-alpha.265
* **@lunora/container:** upgraded to 1.0.0-alpha.100
* **@lunora/queue:** upgraded to 1.0.0-alpha.134
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.159
* **@lunora/workflow:** upgraded to 1.0.0-alpha.101
* **@lunora/client:** upgraded to 1.0.0-alpha.267
* **@lunora/do:** upgraded to 1.0.0-alpha.265
* **@lunora/payment:** upgraded to 1.0.0-alpha.257
* **@lunora/server:** upgraded to 1.0.0-alpha.255
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.174

## @lunora/codegen [1.0.0-alpha.374](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.373...@lunora/codegen@1.0.0-alpha.374) (2026-10-30)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.272
* **@lunora/agent:** upgraded to 1.0.0-alpha.263
* **@lunora/client:** upgraded to 1.0.0-alpha.265
* **@lunora/do:** upgraded to 1.0.0-alpha.263
* **@lunora/payment:** upgraded to 1.0.0-alpha.255
* **@lunora/server:** upgraded to 1.0.0-alpha.253
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.172

## @lunora/codegen [1.0.0-alpha.373](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.372...@lunora/codegen@1.0.0-alpha.373) (2026-10-29)

### Bug Fixes

* **registry:** scope presence rooms to the caller's tenant ([#1419](https://github.com/anolilab/lunora/issues/1419)) ([cb3a4f5](https://github.com/anolilab/lunora/commit/cb3a4f567aa9c06956a136d1d03968065dd574e2))

### Documentation

* add a page for the 1 s startup CPU limit (error 10021) ([#1411](https://github.com/anolilab/lunora/issues/1411)) ([6729aeb](https://github.com/anolilab/lunora/commit/6729aeb05bf94aefcdead0f1b6eb55e043876336))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.271
* **@lunora/agent:** upgraded to 1.0.0-alpha.262
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.157
* **@lunora/client:** upgraded to 1.0.0-alpha.264
* **@lunora/do:** upgraded to 1.0.0-alpha.262
* **@lunora/payment:** upgraded to 1.0.0-alpha.254
* **@lunora/server:** upgraded to 1.0.0-alpha.252
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.171

## @lunora/codegen [1.0.0-alpha.372](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.371...@lunora/codegen@1.0.0-alpha.372) (2026-10-29)

### Bug Fixes

* **auth:** keep the session and identity in step with org membership ([#1417](https://github.com/anolilab/lunora/issues/1417)) ([d8dc0a5](https://github.com/anolilab/lunora/commit/d8dc0a57ebfb2c5dfa74271614e0109063984e60))

### Performance Improvements

* **codegen:** share parsed lib files across test projects ([#1403](https://github.com/anolilab/lunora/issues/1403)) ([d37bfbd](https://github.com/anolilab/lunora/commit/d37bfbddabb92242f9e75f354200ff949ccc2ead))

## @lunora/codegen [1.0.0-alpha.371](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.370...@lunora/codegen@1.0.0-alpha.371) (2026-10-29)

### Features

* **saas-ui,templates:** add the composed SaaS kit ([#761](https://github.com/anolilab/lunora/issues/761)) ([35f662d](https://github.com/anolilab/lunora/commit/35f662d24e5992e606a86f989f55bda210dfdd11))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.270
* **@lunora/agent:** upgraded to 1.0.0-alpha.261
* **@lunora/platform:** upgraded to 1.0.0-alpha.76
* **@lunora/queue:** upgraded to 1.0.0-alpha.132
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.156
* **@lunora/bindings:** upgraded to 1.0.0-alpha.141
* **@lunora/client:** upgraded to 1.0.0-alpha.263
* **@lunora/do:** upgraded to 1.0.0-alpha.261
* **@lunora/payment:** upgraded to 1.0.0-alpha.252
* **@lunora/server:** upgraded to 1.0.0-alpha.251
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.170

## @lunora/codegen [1.0.0-alpha.370](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.369...@lunora/codegen@1.0.0-alpha.370) (2026-10-29)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.269
* **@lunora/agent:** upgraded to 1.0.0-alpha.260
* **@lunora/client:** upgraded to 1.0.0-alpha.262
* **@lunora/do:** upgraded to 1.0.0-alpha.260
* **@lunora/payment:** upgraded to 1.0.0-alpha.251
* **@lunora/server:** upgraded to 1.0.0-alpha.250
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.169

## @lunora/codegen [1.0.0-alpha.369](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.368...@lunora/codegen@1.0.0-alpha.369) (2026-10-29)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.268
* **@lunora/agent:** upgraded to 1.0.0-alpha.259
* **@lunora/client:** upgraded to 1.0.0-alpha.261
* **@lunora/do:** upgraded to 1.0.0-alpha.259
* **@lunora/payment:** upgraded to 1.0.0-alpha.250
* **@lunora/server:** upgraded to 1.0.0-alpha.249
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.168

## @lunora/codegen [1.0.0-alpha.368](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.367...@lunora/codegen@1.0.0-alpha.368) (2026-10-29)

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

## @lunora/codegen [1.0.0-alpha.367](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.366...@lunora/codegen@1.0.0-alpha.367) (2026-10-28)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.267
* **@lunora/agent:** upgraded to 1.0.0-alpha.258
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.155
* **@lunora/client:** upgraded to 1.0.0-alpha.260
* **@lunora/do:** upgraded to 1.0.0-alpha.258
* **@lunora/payment:** upgraded to 1.0.0-alpha.249
* **@lunora/server:** upgraded to 1.0.0-alpha.248

## @lunora/codegen [1.0.0-alpha.366](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.365...@lunora/codegen@1.0.0-alpha.366) (2026-10-28)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.266
* **@lunora/agent:** upgraded to 1.0.0-alpha.257
* **@lunora/values:** upgraded to 1.0.0-alpha.85
* **@lunora/workflow:** upgraded to 1.0.0-alpha.99
* **@lunora/client:** upgraded to 1.0.0-alpha.259
* **@lunora/do:** upgraded to 1.0.0-alpha.257
* **@lunora/payment:** upgraded to 1.0.0-alpha.248
* **@lunora/server:** upgraded to 1.0.0-alpha.247

## @lunora/codegen [1.0.0-alpha.365](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.364...@lunora/codegen@1.0.0-alpha.365) (2026-10-28)

### ⚠ BREAKING CHANGES

* **hyperdrive:** `runMigrateToHyperdriveCommand` is now `runMigrateBackendCommand`
and requires a `direction`.
* **hyperdrive:** ImportShardResult and the global ImportResult gain a required
`replaced` count; `streamingImport` takes an `onConflict` argument.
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


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.265
* **@lunora/agent:** upgraded to 1.0.0-alpha.256
* **@lunora/client:** upgraded to 1.0.0-alpha.258
* **@lunora/do:** upgraded to 1.0.0-alpha.256
* **@lunora/payment:** upgraded to 1.0.0-alpha.247
* **@lunora/server:** upgraded to 1.0.0-alpha.246
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.167

## @lunora/codegen [1.0.0-alpha.364](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.363...@lunora/codegen@1.0.0-alpha.364) (2026-10-27)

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

* cut per-request CPU on the DO dispatch and fan-out path ([#1351](https://github.com/anolilab/lunora/issues/1351)) ([2f94aa9](https://github.com/anolilab/lunora/commit/2f94aa9bafb63d15288730a8dea7f408db97a760)), closes [#1370](https://github.com/anolilab/lunora/issues/1370) [Array#some](https://github.com/anolilab/Array/issues/some)
* cut Worker startup CPU (refs [#1166](https://github.com/anolilab/lunora/issues/1166)) ([#1352](https://github.com/anolilab/lunora/issues/1352)) ([12dc5a4](https://github.com/anolilab/lunora/commit/12dc5a4a0f469b4c9c67754ca715e8fcffdfba5c)), closes [#1165](https://github.com/anolilab/lunora/issues/1165) [#1165](https://github.com/anolilab/lunora/issues/1165) [#1175](https://github.com/anolilab/lunora/issues/1175)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.263
* **@lunora/agent:** upgraded to 1.0.0-alpha.254
* **@lunora/client:** upgraded to 1.0.0-alpha.257
* **@lunora/do:** upgraded to 1.0.0-alpha.254
* **@lunora/payment:** upgraded to 1.0.0-alpha.246
* **@lunora/server:** upgraded to 1.0.0-alpha.244
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.165

## @lunora/codegen [1.0.0-alpha.363](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.362...@lunora/codegen@1.0.0-alpha.363) (2026-10-27)

### Bug Fixes

* **server:** reject nested-path index fields with a coded error ([#1364](https://github.com/anolilab/lunora/issues/1364)) ([b2c3be9](https://github.com/anolilab/lunora/commit/b2c3be9f456208e1aa514bff1d1baf38f2371e54))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.262
* **@lunora/agent:** upgraded to 1.0.0-alpha.253
* **@lunora/container:** upgraded to 1.0.0-alpha.94
* **@lunora/errors:** upgraded to 1.0.0-alpha.73
* **@lunora/queue:** upgraded to 1.0.0-alpha.130
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.153
* **@lunora/values:** upgraded to 1.0.0-alpha.83
* **@lunora/workflow:** upgraded to 1.0.0-alpha.97
* **@lunora/bindings:** upgraded to 1.0.0-alpha.137
* **@lunora/client:** upgraded to 1.0.0-alpha.256
* **@lunora/do:** upgraded to 1.0.0-alpha.253
* **@lunora/payment:** upgraded to 1.0.0-alpha.245
* **@lunora/server:** upgraded to 1.0.0-alpha.243
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.164

## @lunora/codegen [1.0.0-alpha.362](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.361...@lunora/codegen@1.0.0-alpha.362) (2026-10-26)

### Features

* **server:** require the table for ctx.db by-id reads and writes ([#1344](https://github.com/anolilab/lunora/issues/1344)) ([97244c5](https://github.com/anolilab/lunora/commit/97244c5eae27fb0c9ab19a71e7e0b50b02b13782))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.261
* **@lunora/agent:** upgraded to 1.0.0-alpha.252
* **@lunora/client:** upgraded to 1.0.0-alpha.254
* **@lunora/do:** upgraded to 1.0.0-alpha.251
* **@lunora/payment:** upgraded to 1.0.0-alpha.244
* **@lunora/server:** upgraded to 1.0.0-alpha.242
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.163

## @lunora/codegen [1.0.0-alpha.361](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.360...@lunora/codegen@1.0.0-alpha.361) (2026-10-26)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.251
* **@visulima/fs:** 6.0.29 → 7.0.0

## @lunora/codegen [1.0.0-alpha.360](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.359...@lunora/codegen@1.0.0-alpha.360) (2026-10-26)

### Performance Improvements

* **codegen:** cheaper reused-Project passes (classification memo, cached handler walks, import scan) ([#1350](https://github.com/anolilab/lunora/issues/1350)) ([0c8713f](https://github.com/anolilab/lunora/commit/0c8713f0bc922356e82b0838dae2ba736b17d6e1))

## @lunora/codegen [1.0.0-alpha.359](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.358...@lunora/codegen@1.0.0-alpha.359) (2026-10-26)

### Performance Improvements

* drop unused TypeScript programs from dev startup binding scan ([#1349](https://github.com/anolilab/lunora/issues/1349)) ([8aa7725](https://github.com/anolilab/lunora/commit/8aa772521e2f101f5ad4585c49882df064ccaa8f))

## @lunora/codegen [1.0.0-alpha.358](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.357...@lunora/codegen@1.0.0-alpha.358) (2026-10-26)

### Bug Fixes

* **config:** bound the binding-scan parse cache to one project ([#1345](https://github.com/anolilab/lunora/issues/1345)) ([a2c777e](https://github.com/anolilab/lunora/commit/a2c777ed4262a5aa33df6d580552f7aa1b2e731e))

### Performance Improvements

* **codegen:** cheaper codegen passes, no agent/seed graphs at load ([#1346](https://github.com/anolilab/lunora/issues/1346)) ([6df95da](https://github.com/anolilab/lunora/commit/6df95da21c42b2be079a968b90d9192c3808aff2))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.260
* **@lunora/agent:** upgraded to 1.0.0-alpha.250
* **@lunora/container:** upgraded to 1.0.0-alpha.93
* **@lunora/errors:** upgraded to 1.0.0-alpha.72
* **@lunora/queue:** upgraded to 1.0.0-alpha.129
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.152
* **@lunora/values:** upgraded to 1.0.0-alpha.82
* **@lunora/workflow:** upgraded to 1.0.0-alpha.96
* **@lunora/bindings:** upgraded to 1.0.0-alpha.136
* **@lunora/client:** upgraded to 1.0.0-alpha.253
* **@lunora/do:** upgraded to 1.0.0-alpha.250
* **@lunora/payment:** upgraded to 1.0.0-alpha.243
* **@lunora/server:** upgraded to 1.0.0-alpha.241
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.162

## @lunora/codegen [1.0.0-alpha.357](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.356...@lunora/codegen@1.0.0-alpha.357) (2026-10-26)

### Bug Fixes

* **privacy:** erasure replay, coverage, retention and persistence fixes ([#1286](https://github.com/anolilab/lunora/issues/1286)) ([1ef4e1b](https://github.com/anolilab/lunora/commit/1ef4e1be46596c97f576e125cdf6c11d2d86b324))

## @lunora/codegen [1.0.0-alpha.356](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.355...@lunora/codegen@1.0.0-alpha.356) (2026-10-26)

### Features

* **server:** require the table in ctx.db.get(table, id) ([#1342](https://github.com/anolilab/lunora/issues/1342)) ([92cca06](https://github.com/anolilab/lunora/commit/92cca0604d33fc93db2ad49530572e8b99508f3b))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.259
* **@lunora/agent:** upgraded to 1.0.0-alpha.249
* **@lunora/client:** upgraded to 1.0.0-alpha.252
* **@lunora/do:** upgraded to 1.0.0-alpha.249
* **@lunora/payment:** upgraded to 1.0.0-alpha.242
* **@lunora/server:** upgraded to 1.0.0-alpha.240
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.161

## @lunora/codegen [1.0.0-alpha.355](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.354...@lunora/codegen@1.0.0-alpha.355) (2026-10-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.258
* **@lunora/agent:** upgraded to 1.0.0-alpha.248
* **@lunora/client:** upgraded to 1.0.0-alpha.251
* **@lunora/do:** upgraded to 1.0.0-alpha.248
* **@lunora/payment:** upgraded to 1.0.0-alpha.241
* **@lunora/server:** upgraded to 1.0.0-alpha.239
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.160

## @lunora/codegen [1.0.0-alpha.354](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.353...@lunora/codegen@1.0.0-alpha.354) (2026-10-26)

### Bug Fixes

* **seed:** validator bounds, unique indexes and dangling FKs ([#1284](https://github.com/anolilab/lunora/issues/1284)) ([8ede8ab](https://github.com/anolilab/lunora/commit/8ede8abc2e7434bc71443ad95388315ff4ec7dee))

## @lunora/codegen [1.0.0-alpha.353](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.352...@lunora/codegen@1.0.0-alpha.353) (2026-10-26)

### Features

* **studio:** import a CSV file into a table ([#1321](https://github.com/anolilab/lunora/issues/1321)) ([360930a](https://github.com/anolilab/lunora/commit/360930a9edc00a56f90c5cdf6a9d3218e428aeea))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.257
* **@lunora/agent:** upgraded to 1.0.0-alpha.247
* **@lunora/container:** upgraded to 1.0.0-alpha.92
* **@lunora/errors:** upgraded to 1.0.0-alpha.71
* **@lunora/queue:** upgraded to 1.0.0-alpha.128
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.151
* **@lunora/values:** upgraded to 1.0.0-alpha.81
* **@lunora/workflow:** upgraded to 1.0.0-alpha.95
* **@lunora/bindings:** upgraded to 1.0.0-alpha.135
* **@lunora/client:** upgraded to 1.0.0-alpha.250
* **@lunora/do:** upgraded to 1.0.0-alpha.247
* **@lunora/payment:** upgraded to 1.0.0-alpha.240
* **@lunora/server:** upgraded to 1.0.0-alpha.238
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.159

## @lunora/codegen [1.0.0-alpha.352](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.351...@lunora/codegen@1.0.0-alpha.352) (2026-10-25)

### Bug Fixes

* **config:** celld audit fixes ([#1283](https://github.com/anolilab/lunora/issues/1283)) ([6fd7854](https://github.com/anolilab/lunora/commit/6fd78547928d41d3569ba71cf94683dac7f49b94))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.256
* **@lunora/agent:** upgraded to 1.0.0-alpha.246
* **@lunora/platform:** upgraded to 1.0.0-alpha.75
* **@lunora/queue:** upgraded to 1.0.0-alpha.127
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.150
* **@lunora/bindings:** upgraded to 1.0.0-alpha.134
* **@lunora/client:** upgraded to 1.0.0-alpha.249
* **@lunora/do:** upgraded to 1.0.0-alpha.246
* **@lunora/payment:** upgraded to 1.0.0-alpha.239
* **@lunora/server:** upgraded to 1.0.0-alpha.237
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.158

## @lunora/codegen [1.0.0-alpha.351](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.350...@lunora/codegen@1.0.0-alpha.351) (2026-10-25)

### Bug Fixes

* bug, security and perf fixes from the 2026-10-19 audit ([#1272](https://github.com/anolilab/lunora/issues/1272)) ([7f9d455](https://github.com/anolilab/lunora/commit/7f9d455405fc23686ee253a404b7e231dc5bb702))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.255
* **@lunora/agent:** upgraded to 1.0.0-alpha.245
* **@lunora/container:** upgraded to 1.0.0-alpha.91
* **@lunora/errors:** upgraded to 1.0.0-alpha.70
* **@lunora/queue:** upgraded to 1.0.0-alpha.126
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.149
* **@lunora/values:** upgraded to 1.0.0-alpha.80
* **@lunora/workflow:** upgraded to 1.0.0-alpha.94
* **@lunora/bindings:** upgraded to 1.0.0-alpha.133
* **@lunora/client:** upgraded to 1.0.0-alpha.247
* **@lunora/do:** upgraded to 1.0.0-alpha.244
* **@lunora/payment:** upgraded to 1.0.0-alpha.238
* **@lunora/server:** upgraded to 1.0.0-alpha.236
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.157

## @lunora/codegen [1.0.0-alpha.350](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.349...@lunora/codegen@1.0.0-alpha.350) (2026-10-24)

### Features

* **mcp:** serve each app function as an MCP tool, with progress for streams ([#1315](https://github.com/anolilab/lunora/issues/1315)) ([5202bfb](https://github.com/anolilab/lunora/commit/5202bfb2f4508d7e03f64cd96e0edd20aa58dab5))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.254
* **@lunora/agent:** upgraded to 1.0.0-alpha.244
* **@lunora/container:** upgraded to 1.0.0-alpha.90
* **@lunora/errors:** upgraded to 1.0.0-alpha.69
* **@lunora/queue:** upgraded to 1.0.0-alpha.125
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.148
* **@lunora/values:** upgraded to 1.0.0-alpha.79
* **@lunora/workflow:** upgraded to 1.0.0-alpha.93
* **@lunora/bindings:** upgraded to 1.0.0-alpha.132
* **@lunora/client:** upgraded to 1.0.0-alpha.246
* **@lunora/do:** upgraded to 1.0.0-alpha.243
* **@lunora/payment:** upgraded to 1.0.0-alpha.237
* **@lunora/server:** upgraded to 1.0.0-alpha.235
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.156

## @lunora/codegen [1.0.0-alpha.349](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.348...@lunora/codegen@1.0.0-alpha.349) (2026-10-23)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.253
* **@lunora/agent:** upgraded to 1.0.0-alpha.243
* **@lunora/client:** upgraded to 1.0.0-alpha.245
* **@lunora/do:** upgraded to 1.0.0-alpha.242
* **@lunora/payment:** upgraded to 1.0.0-alpha.236
* **@lunora/server:** upgraded to 1.0.0-alpha.234
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.155

## @lunora/codegen [1.0.0-alpha.348](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.347...@lunora/codegen@1.0.0-alpha.348) (2026-10-23)

### Features

* **server:** mount declared live streams without app routes ([#1314](https://github.com/anolilab/lunora/issues/1314)) ([45f31b6](https://github.com/anolilab/lunora/commit/45f31b6781c3e0bfe300264b9d8f59175424d47a)), closes [#1204](https://github.com/anolilab/lunora/issues/1204)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.252
* **@lunora/agent:** upgraded to 1.0.0-alpha.242
* **@lunora/client:** upgraded to 1.0.0-alpha.244
* **@lunora/payment:** upgraded to 1.0.0-alpha.235
* **@lunora/server:** upgraded to 1.0.0-alpha.233

## @lunora/codegen [1.0.0-alpha.347](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.346...@lunora/codegen@1.0.0-alpha.347) (2026-10-22)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.251
* **@lunora/agent:** upgraded to 1.0.0-alpha.241
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.147
* **@lunora/client:** upgraded to 1.0.0-alpha.243
* **@lunora/do:** upgraded to 1.0.0-alpha.241
* **@lunora/payment:** upgraded to 1.0.0-alpha.234
* **@lunora/server:** upgraded to 1.0.0-alpha.232
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.154

## @lunora/codegen [1.0.0-alpha.346](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.345...@lunora/codegen@1.0.0-alpha.346) (2026-10-22)

### Bug Fixes

* **client:** keep the session WebSocket credential out of the URL ([#1282](https://github.com/anolilab/lunora/issues/1282)) ([be89863](https://github.com/anolilab/lunora/commit/be89863726b49c0f5d8e8bb7e479b793f93197d9))

### Performance Improvements

* **codegen:** cache rpc service declaration emit ([#1302](https://github.com/anolilab/lunora/issues/1302)) ([448e02f](https://github.com/anolilab/lunora/commit/448e02f56cec15390138844e2f16299ae31dc568))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.250
* **@lunora/agent:** upgraded to 1.0.0-alpha.240
* **@lunora/client:** upgraded to 1.0.0-alpha.242
* **@lunora/do:** upgraded to 1.0.0-alpha.240
* **@lunora/payment:** upgraded to 1.0.0-alpha.233
* **@lunora/server:** upgraded to 1.0.0-alpha.231
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.153

## @lunora/codegen [1.0.0-alpha.345](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.344...@lunora/codegen@1.0.0-alpha.345) (2026-10-22)

### Performance Improvements

* **config:** reuse codegen project for studio edits ([#1301](https://github.com/anolilab/lunora/issues/1301)) ([a990bb3](https://github.com/anolilab/lunora/commit/a990bb3015c27921863d32a329faaa43f30601d7))

## @lunora/codegen [1.0.0-alpha.344](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.343...@lunora/codegen@1.0.0-alpha.344) (2026-10-22)

### Performance Improvements

* **codegen:** resolve relative targets with TypeScript's resolver, without a program ([#1299](https://github.com/anolilab/lunora/issues/1299)) ([d360cd8](https://github.com/anolilab/lunora/commit/d360cd814241787e9647c5d2562988b35dbebf27))

## @lunora/codegen [1.0.0-alpha.343](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.342...@lunora/codegen@1.0.0-alpha.343) (2026-10-22)

### Features

* **do:** add ctx.random, seeded by the replay key ([#1288](https://github.com/anolilab/lunora/issues/1288)) ([7130f4e](https://github.com/anolilab/lunora/commit/7130f4e136732fe39198ad989f4e6a1f3460fe94))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.249
* **@lunora/agent:** upgraded to 1.0.0-alpha.239
* **@lunora/platform:** upgraded to 1.0.0-alpha.74
* **@lunora/queue:** upgraded to 1.0.0-alpha.124
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.146
* **@lunora/bindings:** upgraded to 1.0.0-alpha.131
* **@lunora/do:** upgraded to 1.0.0-alpha.239
* **@lunora/payment:** upgraded to 1.0.0-alpha.232
* **@lunora/server:** upgraded to 1.0.0-alpha.230
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.152

## @lunora/codegen [1.0.0-alpha.342](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.341...@lunora/codegen@1.0.0-alpha.342) (2026-10-22)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.248
* **@lunora/agent:** upgraded to 1.0.0-alpha.238
* **@lunora/do:** upgraded to 1.0.0-alpha.238
* **@lunora/payment:** upgraded to 1.0.0-alpha.231
* **@lunora/server:** upgraded to 1.0.0-alpha.229
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.151

## @lunora/codegen [1.0.0-alpha.341](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.340...@lunora/codegen@1.0.0-alpha.341) (2026-10-22)

### Features

* **agent:** add owner-scoped approvals inbox ([#1255](https://github.com/anolilab/lunora/issues/1255)) ([5ee5072](https://github.com/anolilab/lunora/commit/5ee5072b2e51a9ac79bf846efeb0fc3347a5b429))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.237

## @lunora/codegen [1.0.0-alpha.340](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.339...@lunora/codegen@1.0.0-alpha.340) (2026-10-20)

### Bug Fixes

* **codegen:** refuse ctx.fetch outside actions ([#1253](https://github.com/anolilab/lunora/issues/1253)) ([3f138bf](https://github.com/anolilab/lunora/commit/3f138bf7328c87769810c1815a43688ab2dd5295))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.247
* **@lunora/agent:** upgraded to 1.0.0-alpha.236
* **@lunora/container:** upgraded to 1.0.0-alpha.89
* **@lunora/errors:** upgraded to 1.0.0-alpha.68
* **@lunora/queue:** upgraded to 1.0.0-alpha.123
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.145
* **@lunora/values:** upgraded to 1.0.0-alpha.78
* **@lunora/workflow:** upgraded to 1.0.0-alpha.92
* **@lunora/bindings:** upgraded to 1.0.0-alpha.130
* **@lunora/do:** upgraded to 1.0.0-alpha.237
* **@lunora/payment:** upgraded to 1.0.0-alpha.230
* **@lunora/server:** upgraded to 1.0.0-alpha.228
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.150

## @lunora/codegen [1.0.0-alpha.339](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.338...@lunora/codegen@1.0.0-alpha.339) (2026-10-20)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.246

## @lunora/codegen [1.0.0-alpha.338](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.337...@lunora/codegen@1.0.0-alpha.338) (2026-10-20)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.245
* **@lunora/agent:** upgraded to 1.0.0-alpha.235
* **@lunora/platform:** upgraded to 1.0.0-alpha.73
* **@lunora/queue:** upgraded to 1.0.0-alpha.122
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.144
* **@lunora/bindings:** upgraded to 1.0.0-alpha.129
* **@lunora/do:** upgraded to 1.0.0-alpha.236
* **@lunora/payment:** upgraded to 1.0.0-alpha.229
* **@lunora/server:** upgraded to 1.0.0-alpha.227
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.149

## @lunora/codegen [1.0.0-alpha.337](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.336...@lunora/codegen@1.0.0-alpha.337) (2026-10-20)

### Bug Fixes

* **shard-engine:** correct unique-index, rank, FK and parsed-write handling ([#1264](https://github.com/anolilab/lunora/issues/1264)) ([067708e](https://github.com/anolilab/lunora/commit/067708e4c8f823a363d77809a77d4386041efdfc))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.244
* **@lunora/agent:** upgraded to 1.0.0-alpha.234
* **@lunora/container:** upgraded to 1.0.0-alpha.88
* **@lunora/queue:** upgraded to 1.0.0-alpha.121
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.143
* **@lunora/workflow:** upgraded to 1.0.0-alpha.91
* **@lunora/do:** upgraded to 1.0.0-alpha.235
* **@lunora/payment:** upgraded to 1.0.0-alpha.228
* **@lunora/server:** upgraded to 1.0.0-alpha.226
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.148

## @lunora/codegen [1.0.0-alpha.336](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.335...@lunora/codegen@1.0.0-alpha.336) (2026-10-20)

### Features

* **agent:** human-supplied secrets, sensitive-argument masking and usage metering ([#1251](https://github.com/anolilab/lunora/issues/1251)) ([85cb84b](https://github.com/anolilab/lunora/commit/85cb84b8afb23d7c3654d640eb2a5cd2492074df))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.243
* **@lunora/agent:** upgraded to 1.0.0-alpha.233
* **@lunora/container:** upgraded to 1.0.0-alpha.87
* **@lunora/errors:** upgraded to 1.0.0-alpha.67
* **@lunora/platform:** upgraded to 1.0.0-alpha.72
* **@lunora/queue:** upgraded to 1.0.0-alpha.120
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.142
* **@lunora/values:** upgraded to 1.0.0-alpha.77
* **@lunora/workflow:** upgraded to 1.0.0-alpha.90
* **@lunora/bindings:** upgraded to 1.0.0-alpha.128
* **@lunora/do:** upgraded to 1.0.0-alpha.234
* **@lunora/payment:** upgraded to 1.0.0-alpha.227
* **@lunora/server:** upgraded to 1.0.0-alpha.225
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.147

## @lunora/codegen [1.0.0-alpha.335](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.334...@lunora/codegen@1.0.0-alpha.335) (2026-10-20)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.242
* **@lunora/agent:** upgraded to 1.0.0-alpha.232
* **@lunora/container:** upgraded to 1.0.0-alpha.86
* **@lunora/errors:** upgraded to 1.0.0-alpha.66
* **@lunora/platform:** upgraded to 1.0.0-alpha.71
* **@lunora/queue:** upgraded to 1.0.0-alpha.119
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.141
* **@lunora/values:** upgraded to 1.0.0-alpha.76
* **@lunora/workflow:** upgraded to 1.0.0-alpha.89
* **@lunora/bindings:** upgraded to 1.0.0-alpha.127
* **@lunora/do:** upgraded to 1.0.0-alpha.233
* **@lunora/payment:** upgraded to 1.0.0-alpha.226
* **@lunora/server:** upgraded to 1.0.0-alpha.224
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.146

## @lunora/codegen [1.0.0-alpha.334](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.333...@lunora/codegen@1.0.0-alpha.334) (2026-10-19)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.241
* **@lunora/agent:** upgraded to 1.0.0-alpha.231
* **@lunora/container:** upgraded to 1.0.0-alpha.85
* **@lunora/errors:** upgraded to 1.0.0-alpha.65
* **@lunora/queue:** upgraded to 1.0.0-alpha.118
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.140
* **@lunora/values:** upgraded to 1.0.0-alpha.75
* **@lunora/workflow:** upgraded to 1.0.0-alpha.88
* **@lunora/bindings:** upgraded to 1.0.0-alpha.126
* **@lunora/do:** upgraded to 1.0.0-alpha.232
* **@lunora/payment:** upgraded to 1.0.0-alpha.225
* **@lunora/server:** upgraded to 1.0.0-alpha.223
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.145

## @lunora/codegen [1.0.0-alpha.333](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.332...@lunora/codegen@1.0.0-alpha.333) (2026-10-19)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.240
* **@lunora/agent:** upgraded to 1.0.0-alpha.230
* **@lunora/container:** upgraded to 1.0.0-alpha.84
* **@lunora/errors:** upgraded to 1.0.0-alpha.64
* **@lunora/queue:** upgraded to 1.0.0-alpha.117
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.139
* **@lunora/values:** upgraded to 1.0.0-alpha.74
* **@lunora/workflow:** upgraded to 1.0.0-alpha.87
* **@lunora/bindings:** upgraded to 1.0.0-alpha.125
* **@lunora/do:** upgraded to 1.0.0-alpha.231
* **@lunora/payment:** upgraded to 1.0.0-alpha.224
* **@lunora/server:** upgraded to 1.0.0-alpha.222
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.144

## @lunora/codegen [1.0.0-alpha.332](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.331...@lunora/codegen@1.0.0-alpha.332) (2026-10-19)

### Performance Improvements

* **codegen:** seed the type program from lunora/ and its global declarations ([#1259](https://github.com/anolilab/lunora/issues/1259)) ([1003c51](https://github.com/anolilab/lunora/commit/1003c518ef0f2e24660995fe4b9aa22eebb8ec10))

## @lunora/codegen [1.0.0-alpha.331](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.330...@lunora/codegen@1.0.0-alpha.331) (2026-10-19)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.239

## @lunora/codegen [1.0.0-alpha.330](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.329...@lunora/codegen@1.0.0-alpha.330) (2026-10-19)

### Features

* **live:** typed live topics with declared names, keys and payloads ([#1267](https://github.com/anolilab/lunora/issues/1267)) ([507658e](https://github.com/anolilab/lunora/commit/507658e10fe346d9f213c61e01450e6ca75b92ef))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.238
* **@lunora/agent:** upgraded to 1.0.0-alpha.229
* **@lunora/container:** upgraded to 1.0.0-alpha.83
* **@lunora/errors:** upgraded to 1.0.0-alpha.63
* **@lunora/platform:** upgraded to 1.0.0-alpha.70
* **@lunora/queue:** upgraded to 1.0.0-alpha.116
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.138
* **@lunora/values:** upgraded to 1.0.0-alpha.73
* **@lunora/workflow:** upgraded to 1.0.0-alpha.86
* **@lunora/bindings:** upgraded to 1.0.0-alpha.124
* **@lunora/do:** upgraded to 1.0.0-alpha.230
* **@lunora/payment:** upgraded to 1.0.0-alpha.223
* **@lunora/server:** upgraded to 1.0.0-alpha.221
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.143

## @lunora/codegen [1.0.0-alpha.329](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.328...@lunora/codegen@1.0.0-alpha.329) (2026-10-19)

### Features

* **cli:** add a cloudflare cost audit skill and a cron cadence lint ([#1269](https://github.com/anolilab/lunora/issues/1269)) ([365571a](https://github.com/anolilab/lunora/commit/365571a2c39e366e3ba9826ce5656ff1526d8015))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.237

## @lunora/codegen [1.0.0-alpha.328](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.327...@lunora/codegen@1.0.0-alpha.328) (2026-10-19)

### Features

* **cli:** smoke-load lazy modules before deploy ([#1257](https://github.com/anolilab/lunora/issues/1257)) ([b758e17](https://github.com/anolilab/lunora/commit/b758e17a3e4fbae34f6830d1b4eee09d56e77b4e))

## @lunora/codegen [1.0.0-alpha.327](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.326...@lunora/codegen@1.0.0-alpha.327) (2026-10-18)

### Features

* **client:** share one live stream connection and add live topic bindings ([#1252](https://github.com/anolilab/lunora/issues/1252)) ([d108d5a](https://github.com/anolilab/lunora/commit/d108d5af5fa7f8dc099d7a30c42deeeb956fdebe))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.236
* **@lunora/agent:** upgraded to 1.0.0-alpha.228
* **@lunora/payment:** upgraded to 1.0.0-alpha.222
* **@lunora/server:** upgraded to 1.0.0-alpha.220

## @lunora/codegen [1.0.0-alpha.326](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.325...@lunora/codegen@1.0.0-alpha.326) (2026-10-18)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.234
* **@lunora/agent:** upgraded to 1.0.0-alpha.226
* **@lunora/do:** upgraded to 1.0.0-alpha.228
* **@lunora/payment:** upgraded to 1.0.0-alpha.221
* **@lunora/server:** upgraded to 1.0.0-alpha.218
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.141

## @lunora/codegen [1.0.0-alpha.325](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.324...@lunora/codegen@1.0.0-alpha.325) (2026-10-18)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.233
* **@lunora/agent:** upgraded to 1.0.0-alpha.225
* **@lunora/container:** upgraded to 1.0.0-alpha.82
* **@lunora/errors:** upgraded to 1.0.0-alpha.62
* **@lunora/platform:** upgraded to 1.0.0-alpha.69
* **@lunora/queue:** upgraded to 1.0.0-alpha.115
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.137
* **@lunora/values:** upgraded to 1.0.0-alpha.72
* **@lunora/workflow:** upgraded to 1.0.0-alpha.84
* **@lunora/bindings:** upgraded to 1.0.0-alpha.122
* **@lunora/do:** upgraded to 1.0.0-alpha.227
* **@lunora/payment:** upgraded to 1.0.0-alpha.220
* **@lunora/server:** upgraded to 1.0.0-alpha.217
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.140

## @lunora/codegen [1.0.0-alpha.324](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.323...@lunora/codegen@1.0.0-alpha.324) (2026-10-18)

### Bug Fixes

* harden live stream delivery on the server and node host ([#1247](https://github.com/anolilab/lunora/issues/1247)) ([0074c55](https://github.com/anolilab/lunora/commit/0074c55e1a7910f89b6d4b2b4275b4dbe8113edf))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.232
* **@lunora/agent:** upgraded to 1.0.0-alpha.224
* **@lunora/container:** upgraded to 1.0.0-alpha.81
* **@lunora/errors:** upgraded to 1.0.0-alpha.61
* **@lunora/queue:** upgraded to 1.0.0-alpha.114
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.136
* **@lunora/values:** upgraded to 1.0.0-alpha.71
* **@lunora/workflow:** upgraded to 1.0.0-alpha.83
* **@lunora/bindings:** upgraded to 1.0.0-alpha.121
* **@lunora/do:** upgraded to 1.0.0-alpha.226
* **@lunora/payment:** upgraded to 1.0.0-alpha.219
* **@lunora/server:** upgraded to 1.0.0-alpha.216
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.139

## @lunora/codegen [1.0.0-alpha.323](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.322...@lunora/codegen@1.0.0-alpha.323) (2026-10-18)

### Bug Fixes

* **codegen:** gate deliveryAuthorization by target ([#1245](https://github.com/anolilab/lunora/issues/1245)) ([8a8410c](https://github.com/anolilab/lunora/commit/8a8410c5cfaee3f7df1df2fc5a4c3ae80b639141))

## @lunora/codegen [1.0.0-alpha.322](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.321...@lunora/codegen@1.0.0-alpha.322) (2026-10-18)

### ⚠ BREAKING CHANGES

* **server:** createNodeHttpServer rejects a non-loopback host without an
origin option, and no longer caps request bodies at 1 MiB.

Co-authored-by: Claude Opus 5.5 <noreply@anthropic.com>

### Features

* **server:** live topic streams over one SSE connection ([#1218](https://github.com/anolilab/lunora/issues/1218)) ([59056ea](https://github.com/anolilab/lunora/commit/59056ea6c5d23de1bd5633a7da3ac680eb622344))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.231
* **@lunora/agent:** upgraded to 1.0.0-alpha.223
* **@lunora/container:** upgraded to 1.0.0-alpha.80
* **@lunora/errors:** upgraded to 1.0.0-alpha.60
* **@lunora/platform:** upgraded to 1.0.0-alpha.68
* **@lunora/queue:** upgraded to 1.0.0-alpha.113
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.135
* **@lunora/values:** upgraded to 1.0.0-alpha.70
* **@lunora/workflow:** upgraded to 1.0.0-alpha.82
* **@lunora/bindings:** upgraded to 1.0.0-alpha.120
* **@lunora/do:** upgraded to 1.0.0-alpha.225
* **@lunora/payment:** upgraded to 1.0.0-alpha.218
* **@lunora/server:** upgraded to 1.0.0-alpha.215
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.138

## @lunora/codegen [1.0.0-alpha.321](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.320...@lunora/codegen@1.0.0-alpha.321) (2026-10-18)

### Bug Fixes

* **codegen:** address review of the lazy function registry ([#1236](https://github.com/anolilab/lunora/issues/1236)) ([#1239](https://github.com/anolilab/lunora/issues/1239)) ([424449a](https://github.com/anolilab/lunora/commit/424449a14263e4714fb19185c323cbb3892ac901))
* **do:** address review of delivery authorization ([#1235](https://github.com/anolilab/lunora/issues/1235)) ([#1238](https://github.com/anolilab/lunora/issues/1238)) ([d73863b](https://github.com/anolilab/lunora/commit/d73863bd1e442675a751453284d5498ec4383a87))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.230
* **@lunora/agent:** upgraded to 1.0.0-alpha.222
* **@lunora/platform:** upgraded to 1.0.0-alpha.67
* **@lunora/queue:** upgraded to 1.0.0-alpha.112
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.134
* **@lunora/bindings:** upgraded to 1.0.0-alpha.119
* **@lunora/do:** upgraded to 1.0.0-alpha.224
* **@lunora/payment:** upgraded to 1.0.0-alpha.217
* **@lunora/server:** upgraded to 1.0.0-alpha.214
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.137

## @lunora/codegen [1.0.0-alpha.320](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.319...@lunora/codegen@1.0.0-alpha.320) (2026-10-18)

### Features

* **codegen:** load procedure modules on demand ([#1236](https://github.com/anolilab/lunora/issues/1236)) ([655247d](https://github.com/anolilab/lunora/commit/655247d2c806433e656aec35ec69e2fa5133071c))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.222

## @lunora/codegen [1.0.0-alpha.319](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.318...@lunora/codegen@1.0.0-alpha.319) (2026-10-18)

### Features

* **do:** authorize RPC and subscription delivery with durable fences ([#1235](https://github.com/anolilab/lunora/issues/1235)) ([c1e354b](https://github.com/anolilab/lunora/commit/c1e354b7f392399da898bb19c444051412c9ac05))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.228
* **@lunora/agent:** upgraded to 1.0.0-alpha.220
* **@lunora/container:** upgraded to 1.0.0-alpha.79
* **@lunora/errors:** upgraded to 1.0.0-alpha.59
* **@lunora/queue:** upgraded to 1.0.0-alpha.111
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.133
* **@lunora/values:** upgraded to 1.0.0-alpha.69
* **@lunora/workflow:** upgraded to 1.0.0-alpha.81
* **@lunora/bindings:** upgraded to 1.0.0-alpha.118
* **@lunora/do:** upgraded to 1.0.0-alpha.221
* **@lunora/server:** upgraded to 1.0.0-alpha.212
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.135

## @lunora/codegen [1.0.0-alpha.318](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.317...@lunora/codegen@1.0.0-alpha.318) (2026-10-17)

### Bug Fixes

* **codegen:** honor exact optional properties ([#1233](https://github.com/anolilab/lunora/issues/1233)) ([049ff3c](https://github.com/anolilab/lunora/commit/049ff3c998158133f3058baaa9e8381cb13dbb8e))

## @lunora/codegen [1.0.0-alpha.317](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.316...@lunora/codegen@1.0.0-alpha.317) (2026-10-17)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.227
* **@lunora/agent:** upgraded to 1.0.0-alpha.219
* **@lunora/container:** upgraded to 1.0.0-alpha.78
* **@lunora/errors:** upgraded to 1.0.0-alpha.58
* **@lunora/queue:** upgraded to 1.0.0-alpha.110
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.132
* **@lunora/values:** upgraded to 1.0.0-alpha.68
* **@lunora/workflow:** upgraded to 1.0.0-alpha.80
* **@lunora/bindings:** upgraded to 1.0.0-alpha.117
* **@lunora/do:** upgraded to 1.0.0-alpha.220
* **@lunora/server:** upgraded to 1.0.0-alpha.211
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.134

## @lunora/codegen [1.0.0-alpha.316](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.315...@lunora/codegen@1.0.0-alpha.316) (2026-10-17)

### Features

* **server:** typed rooms (defineRoom) over the whisper transport ([#1217](https://github.com/anolilab/lunora/issues/1217)) ([51f66b8](https://github.com/anolilab/lunora/commit/51f66b8d940ea4f876ff2380225d172a95265922))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.226
* **@lunora/agent:** upgraded to 1.0.0-alpha.218
* **@lunora/platform:** upgraded to 1.0.0-alpha.66
* **@lunora/queue:** upgraded to 1.0.0-alpha.109
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.131
* **@lunora/bindings:** upgraded to 1.0.0-alpha.116
* **@lunora/do:** upgraded to 1.0.0-alpha.219
* **@lunora/server:** upgraded to 1.0.0-alpha.210
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.133

## @lunora/codegen [1.0.0-alpha.315](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.314...@lunora/codegen@1.0.0-alpha.315) (2026-10-16)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.217

## @lunora/codegen [1.0.0-alpha.314](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.313...@lunora/codegen@1.0.0-alpha.314) (2026-10-16)

### Features

* **server:** SSE event ids and Last-Event-ID resume ([#1216](https://github.com/anolilab/lunora/issues/1216)) ([4cd7000](https://github.com/anolilab/lunora/commit/4cd70004f4094d7c1ead9a9f7963b14eee5a7b11))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.225
* **@lunora/agent:** upgraded to 1.0.0-alpha.216
* **@lunora/server:** upgraded to 1.0.0-alpha.209

## @lunora/codegen [1.0.0-alpha.313](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.312...@lunora/codegen@1.0.0-alpha.313) (2026-10-16)

### Performance Improvements

* **cli:** load commands on demand and keep ts-morph off the light import path ([#1224](https://github.com/anolilab/lunora/issues/1224)) ([695a17d](https://github.com/anolilab/lunora/commit/695a17d5255c650ff20d8618ff92d06ee729de9a))

## @lunora/codegen [1.0.0-alpha.312](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.311...@lunora/codegen@1.0.0-alpha.312) (2026-10-16)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.223
* **@lunora/agent:** upgraded to 1.0.0-alpha.214
* **@lunora/server:** upgraded to 1.0.0-alpha.207

## @lunora/codegen [1.0.0-alpha.311](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.310...@lunora/codegen@1.0.0-alpha.311) (2026-10-15)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.222
* **@lunora/agent:** upgraded to 1.0.0-alpha.213
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.129
* **@lunora/server:** upgraded to 1.0.0-alpha.206

## @lunora/codegen [1.0.0-alpha.310](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.309...@lunora/codegen@1.0.0-alpha.310) (2026-10-15)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.221
* **@lunora/agent:** upgraded to 1.0.0-alpha.212
* **@lunora/server:** upgraded to 1.0.0-alpha.205

## @lunora/codegen [1.0.0-alpha.309](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.308...@lunora/codegen@1.0.0-alpha.309) (2026-10-15)

### Bug Fixes

* **rls:** re-locate chunked-erase rows outside a mutation transaction ([#1201](https://github.com/anolilab/lunora/issues/1201)) ([6b81bb1](https://github.com/anolilab/lunora/commit/6b81bb1c6a6aa692624b7d3b3cdef2b8256a8ebe))

### Performance Improvements

* **scheduler:** parse cron expressions with @visulima/cron-parser ([#1213](https://github.com/anolilab/lunora/issues/1213)) ([32fffb3](https://github.com/anolilab/lunora/commit/32fffb368a1ed443b61577a69cc7d2981eb0eaca))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.220
* **@lunora/agent:** upgraded to 1.0.0-alpha.211
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.128
* **@lunora/do:** upgraded to 1.0.0-alpha.217
* **@lunora/server:** upgraded to 1.0.0-alpha.204
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.131

## @lunora/codegen [1.0.0-alpha.308](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.307...@lunora/codegen@1.0.0-alpha.308) (2026-10-15)

### Performance Improvements

* **wire:** publish the wire codec once instead of inlining it into every package ([#1198](https://github.com/anolilab/lunora/issues/1198)) ([7020e2c](https://github.com/anolilab/lunora/commit/7020e2cec53c3e5c0f28ab8e569b33ee0ae3a55b))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.219
* **@lunora/agent:** upgraded to 1.0.0-alpha.210
* **@lunora/container:** upgraded to 1.0.0-alpha.76
* **@lunora/errors:** upgraded to 1.0.0-alpha.56
* **@lunora/queue:** upgraded to 1.0.0-alpha.107
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.127
* **@lunora/values:** upgraded to 1.0.0-alpha.66
* **@lunora/workflow:** upgraded to 1.0.0-alpha.78
* **@lunora/bindings:** upgraded to 1.0.0-alpha.114
* **@lunora/do:** upgraded to 1.0.0-alpha.216
* **@lunora/server:** upgraded to 1.0.0-alpha.203
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.130

## @lunora/codegen [1.0.0-alpha.307](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.306...@lunora/codegen@1.0.0-alpha.307) (2026-10-15)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.209

## @lunora/codegen [1.0.0-alpha.306](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.305...@lunora/codegen@1.0.0-alpha.306) (2026-10-15)

### Performance Improvements

* **codegen:** memoise identity resolution per credential ([#1192](https://github.com/anolilab/lunora/issues/1192)) ([1192b53](https://github.com/anolilab/lunora/commit/1192b53ca5719c8ad6b400086e95f6a959fe25dc))

## @lunora/codegen [1.0.0-alpha.305](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.304...@lunora/codegen@1.0.0-alpha.305) (2026-10-15)

### Performance Improvements

* **ai:** add a create entry that never loads the ai root ([#1197](https://github.com/anolilab/lunora/issues/1197)) ([c5a7001](https://github.com/anolilab/lunora/commit/c5a70013986b99c0f2f340f1a24bbffb18f20ae5))
* **ai:** write rag chunks in upsertMany batches ([#1179](https://github.com/anolilab/lunora/issues/1179)) ([4f34594](https://github.com/anolilab/lunora/commit/4f34594f8fa3d4b1c1f397ba01a331dcf000969e)), closes [#0](https://github.com/anolilab/lunora/issues/0) [#0](https://github.com/anolilab/lunora/issues/0) [#0](https://github.com/anolilab/lunora/issues/0) [#0](https://github.com/anolilab/lunora/issues/0)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.218
* **@lunora/agent:** upgraded to 1.0.0-alpha.208
* **@lunora/bindings:** upgraded to 1.0.0-alpha.113
* **@lunora/server:** upgraded to 1.0.0-alpha.202

## @lunora/codegen [1.0.0-alpha.304](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.303...@lunora/codegen@1.0.0-alpha.304) (2026-10-15)

### Performance Improvements

* **agent:** persist the thread summary and compact only the new delta ([#1183](https://github.com/anolilab/lunora/issues/1183)) ([b61496b](https://github.com/anolilab/lunora/commit/b61496b7977d733a9b619729fb53398600ec9730))
* **server:** authorise chunked rls deletes on the rows already read ([#1188](https://github.com/anolilab/lunora/issues/1188)) ([244c992](https://github.com/anolilab/lunora/commit/244c9926cd594dfeed3b192274004adb6a553650))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.217
* **@lunora/agent:** upgraded to 1.0.0-alpha.207
* **@lunora/do:** upgraded to 1.0.0-alpha.215
* **@lunora/server:** upgraded to 1.0.0-alpha.201
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.129

## @lunora/codegen [1.0.0-alpha.303](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.302...@lunora/codegen@1.0.0-alpha.303) (2026-10-15)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.206
* **@lunora/do:** upgraded to 1.0.0-alpha.214

## @lunora/codegen [1.0.0-alpha.302](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.301...@lunora/codegen@1.0.0-alpha.302) (2026-10-15)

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
* **codegen:** parse admin payloads on first use and dedupe advisory rule text ([#1175](https://github.com/anolilab/lunora/issues/1175)) ([bdde65a](https://github.com/anolilab/lunora/commit/bdde65afc69e2dd3644a78c297887ee438716730))
* **scheduler:** validate cron grammar without cron-parser on the runtime path ([#1174](https://github.com/anolilab/lunora/issues/1174)) ([ce7110e](https://github.com/anolilab/lunora/commit/ce7110eb9e0cac6c059c2c600e8045ade44147cd))

### Tests

* **codegen:** keep the large codegen bench inside the CodSpeed job budget ([#1187](https://github.com/anolilab/lunora/issues/1187)) ([d63e6be](https://github.com/anolilab/lunora/commit/d63e6beba14c20b621b6e11509d99b9d03d3a52e))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.216
* **@lunora/agent:** upgraded to 1.0.0-alpha.205
* **@lunora/container:** upgraded to 1.0.0-alpha.75
* **@lunora/errors:** upgraded to 1.0.0-alpha.55
* **@lunora/queue:** upgraded to 1.0.0-alpha.106
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.126
* **@lunora/values:** upgraded to 1.0.0-alpha.65
* **@lunora/workflow:** upgraded to 1.0.0-alpha.77
* **@lunora/bindings:** upgraded to 1.0.0-alpha.112
* **@lunora/do:** upgraded to 1.0.0-alpha.213
* **@lunora/server:** upgraded to 1.0.0-alpha.200
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.128

## @lunora/codegen [1.0.0-alpha.301](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.300...@lunora/codegen@1.0.0-alpha.301) (2026-10-14)

### Bug Fixes

* **codegen:** key the per-file diagnostics cache on the compiler node ([#1172](https://github.com/anolilab/lunora/issues/1172)) ([7c9af8d](https://github.com/anolilab/lunora/commit/7c9af8dfb9e8f3bf36a5d22d272da600bb2ae860))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.215
* **@lunora/agent:** upgraded to 1.0.0-alpha.204
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.125
* **@lunora/do:** upgraded to 1.0.0-alpha.212
* **@lunora/server:** upgraded to 1.0.0-alpha.199

## @lunora/codegen [1.0.0-alpha.300](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.299...@lunora/codegen@1.0.0-alpha.300) (2026-10-14)

### Bug Fixes

* **advisor:** clear count_without_index for index-backed counts and cover queue_dispatch_cycle end to end ([#1164](https://github.com/anolilab/lunora/issues/1164)) ([d53ae71](https://github.com/anolilab/lunora/commit/d53ae711ee9eedd9d93585a27dfadc5b470bc51e))
* **do:** count only sub-floor alarm re-arms and test the schedule budget end to end ([#1163](https://github.com/anolilab/lunora/issues/1163)) ([b311984](https://github.com/anolilab/lunora/commit/b3119847198238f39f7492fa121bd22bfa60dea6))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.214
* **@lunora/agent:** upgraded to 1.0.0-alpha.203
* **@lunora/platform:** upgraded to 1.0.0-alpha.64
* **@lunora/queue:** upgraded to 1.0.0-alpha.105
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.124
* **@lunora/bindings:** upgraded to 1.0.0-alpha.111
* **@lunora/do:** upgraded to 1.0.0-alpha.211
* **@lunora/server:** upgraded to 1.0.0-alpha.198
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.127

## @lunora/codegen [1.0.0-alpha.299](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.298...@lunora/codegen@1.0.0-alpha.299) (2026-10-14)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.213
* **@lunora/agent:** upgraded to 1.0.0-alpha.202
* **@lunora/platform:** upgraded to 1.0.0-alpha.63
* **@lunora/queue:** upgraded to 1.0.0-alpha.104
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.123
* **@lunora/bindings:** upgraded to 1.0.0-alpha.110
* **@lunora/do:** upgraded to 1.0.0-alpha.210
* **@lunora/server:** upgraded to 1.0.0-alpha.197
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.126

## @lunora/codegen [1.0.0-alpha.298](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.297...@lunora/codegen@1.0.0-alpha.298) (2026-10-14)

### Features

* **advisor:** lint queue cycles, unindexed count, short polls, idle containers ([#1150](https://github.com/anolilab/lunora/issues/1150)) ([062c895](https://github.com/anolilab/lunora/commit/062c89562bd6de4825e744f9d01f88b49fa711f0))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.212
* **@lunora/agent:** upgraded to 1.0.0-alpha.201
* **@lunora/platform:** upgraded to 1.0.0-alpha.62
* **@lunora/queue:** upgraded to 1.0.0-alpha.103
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.122
* **@lunora/bindings:** upgraded to 1.0.0-alpha.109
* **@lunora/do:** upgraded to 1.0.0-alpha.209
* **@lunora/server:** upgraded to 1.0.0-alpha.196
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.125

## @lunora/codegen [1.0.0-alpha.297](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.296...@lunora/codegen@1.0.0-alpha.297) (2026-10-14)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.211
* **@lunora/agent:** upgraded to 1.0.0-alpha.200
* **@lunora/container:** upgraded to 1.0.0-alpha.74
* **@lunora/errors:** upgraded to 1.0.0-alpha.54
* **@lunora/queue:** upgraded to 1.0.0-alpha.102
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.121
* **@lunora/values:** upgraded to 1.0.0-alpha.64
* **@lunora/workflow:** upgraded to 1.0.0-alpha.76
* **@lunora/bindings:** upgraded to 1.0.0-alpha.108
* **@lunora/do:** upgraded to 1.0.0-alpha.207
* **@lunora/server:** upgraded to 1.0.0-alpha.195
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.124

## @lunora/codegen [1.0.0-alpha.296](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.295...@lunora/codegen@1.0.0-alpha.296) (2026-10-13)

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
* **@lunora/agent:** upgraded to 1.0.0-alpha.199
* **@lunora/platform:** upgraded to 1.0.0-alpha.61
* **@lunora/queue:** upgraded to 1.0.0-alpha.101
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.120
* **@lunora/bindings:** upgraded to 1.0.0-alpha.107
* **@lunora/do:** upgraded to 1.0.0-alpha.206
* **@lunora/server:** upgraded to 1.0.0-alpha.194
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.123

## @lunora/codegen [1.0.0-alpha.295](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.294...@lunora/codegen@1.0.0-alpha.295) (2026-10-13)

### Features

* **codegen:** warn on vector dimensions outside Vectorize's 32-1536 range ([#1145](https://github.com/anolilab/lunora/issues/1145)) ([31fc527](https://github.com/anolilab/lunora/commit/31fc52741a99e7daa0224f3121affdf4d284cb1f))

## @lunora/codegen [1.0.0-alpha.294](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.293...@lunora/codegen@1.0.0-alpha.294) (2026-10-12)

### Features

* **privacy:** add the @lunora/privacy data-rights package ([#1127](https://github.com/anolilab/lunora/issues/1127)) ([01ad496](https://github.com/anolilab/lunora/commit/01ad496fad562fbeddf3052e71ac6a3abeb38d0a))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.209
* **@lunora/agent:** upgraded to 1.0.0-alpha.198
* **@lunora/container:** upgraded to 1.0.0-alpha.73
* **@lunora/errors:** upgraded to 1.0.0-alpha.53
* **@lunora/queue:** upgraded to 1.0.0-alpha.100
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.119
* **@lunora/values:** upgraded to 1.0.0-alpha.63
* **@lunora/workflow:** upgraded to 1.0.0-alpha.75
* **@lunora/bindings:** upgraded to 1.0.0-alpha.106
* **@lunora/do:** upgraded to 1.0.0-alpha.205
* **@lunora/server:** upgraded to 1.0.0-alpha.193
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.122

## @lunora/codegen [1.0.0-alpha.293](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.292...@lunora/codegen@1.0.0-alpha.293) (2026-10-12)

### Bug Fixes

* **ratelimit:** make the D1-backed consume atomic with ctx.db.patchIf ([#1133](https://github.com/anolilab/lunora/issues/1133)) ([e137141](https://github.com/anolilab/lunora/commit/e137141443492eca6a7485341f4e6f8486864089))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.208
* **@lunora/agent:** upgraded to 1.0.0-alpha.197
* **@lunora/platform:** upgraded to 1.0.0-alpha.60
* **@lunora/queue:** upgraded to 1.0.0-alpha.99
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.118
* **@lunora/bindings:** upgraded to 1.0.0-alpha.105
* **@lunora/do:** upgraded to 1.0.0-alpha.204
* **@lunora/server:** upgraded to 1.0.0-alpha.192
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.121

## @lunora/codegen [1.0.0-alpha.292](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.291...@lunora/codegen@1.0.0-alpha.292) (2026-10-12)

### Features

* **advisor:** flag sweeps that re-read the same rows ([#1128](https://github.com/anolilab/lunora/issues/1128)) ([74d1afe](https://github.com/anolilab/lunora/commit/74d1afe69890497132a889d0a28f0d805c067d59))

### Bug Fixes

* close audit findings from the 2026-10-10 review ([#1129](https://github.com/anolilab/lunora/issues/1129)) ([9acca87](https://github.com/anolilab/lunora/commit/9acca8722e592f61060f872e1906af1e5f44fb62))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.207
* **@lunora/agent:** upgraded to 1.0.0-alpha.196
* **@lunora/platform:** upgraded to 1.0.0-alpha.59
* **@lunora/queue:** upgraded to 1.0.0-alpha.98
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.117
* **@lunora/bindings:** upgraded to 1.0.0-alpha.104
* **@lunora/do:** upgraded to 1.0.0-alpha.203
* **@lunora/server:** upgraded to 1.0.0-alpha.191
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.120

## @lunora/codegen [1.0.0-alpha.291](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.290...@lunora/codegen@1.0.0-alpha.291) (2026-10-10)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.195

## @lunora/codegen [1.0.0-alpha.290](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.289...@lunora/codegen@1.0.0-alpha.290) (2026-10-10)

### Features

* ctx.newId, a replay-stable id for mutations; one cyrb53 hash ([#1090](https://github.com/anolilab/lunora/issues/1090)) ([b59709a](https://github.com/anolilab/lunora/commit/b59709abba15f380fb2f8954b2f647d875d1fcfb))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.206
* **@lunora/agent:** upgraded to 1.0.0-alpha.194
* **@lunora/values:** upgraded to 1.0.0-alpha.62
* **@lunora/workflow:** upgraded to 1.0.0-alpha.74
* **@lunora/do:** upgraded to 1.0.0-alpha.202
* **@lunora/server:** upgraded to 1.0.0-alpha.190

## @lunora/codegen [1.0.0-alpha.289](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.288...@lunora/codegen@1.0.0-alpha.289) (2026-10-09)

### Features

* **codegen:** advisor.accept demotes reviewed ERRORs to INFO by rule, file and export ([#1088](https://github.com/anolilab/lunora/issues/1088)) ([a0f5916](https://github.com/anolilab/lunora/commit/a0f5916d1a24d625b38a27792cfd6802deb13a49))

## @lunora/codegen [1.0.0-alpha.288](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.287...@lunora/codegen@1.0.0-alpha.288) (2026-10-09)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.205
* **@lunora/agent:** upgraded to 1.0.0-alpha.193
* **@lunora/workflow:** upgraded to 1.0.0-alpha.73
* **@lunora/server:** upgraded to 1.0.0-alpha.189

## @lunora/codegen [1.0.0-alpha.287](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.286...@lunora/codegen@1.0.0-alpha.287) (2026-10-09)

### Bug Fixes

* **codegen:** read platformAdmin through an imported admin builder ([52b4e21](https://github.com/anolilab/lunora/commit/52b4e216addd7b887853fb93d81c6433d045e22e))

## @lunora/codegen [1.0.0-alpha.286](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.285...@lunora/codegen@1.0.0-alpha.286) (2026-10-09)

### Features

* **server,codegen:** platformAdmin admin marker and defineIdentityGuard declared guards ([#1085](https://github.com/anolilab/lunora/issues/1085)) ([b37d345](https://github.com/anolilab/lunora/commit/b37d3454e504d707e503c23b5f2af22ee5e3315c))

### Bug Fixes

* **advisor:** close module-load admin downgrade and resolve guard policy by type ([884a2b9](https://github.com/anolilab/lunora/commit/884a2b946d93a9438a842185821feaec8bbd113e))
* **advisor:** verify marker imports, await guards, and fail closed on untracked callers ([a993fdf](https://github.com/anolilab/lunora/commit/a993fdfef1795e752b4d4b1c8b2302ce5d6acad2))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.204
* **@lunora/agent:** upgraded to 1.0.0-alpha.192
* **@lunora/server:** upgraded to 1.0.0-alpha.188
* **@visulima/fs:** 6.0.28 → 6.0.29

## @lunora/codegen [1.0.0-alpha.285](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.284...@lunora/codegen@1.0.0-alpha.285) (2026-10-09)

### Bug Fixes

* **advisor:** action_without_error_handling recognizes guard helpers and allSettled fan-outs ([#1083](https://github.com/anolilab/lunora/issues/1083)) ([bcc3408](https://github.com/anolilab/lunora/commit/bcc3408ea1d0f8b0b64a35de626ce22782f13563))
* **codegen:** report a handler whose return type is unknown because of a type error ([#1084](https://github.com/anolilab/lunora/issues/1084)) ([a9eac12](https://github.com/anolilab/lunora/commit/a9eac122e35f034d32158606b7d119e628782727))

## @lunora/codegen [1.0.0-alpha.284](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.283...@lunora/codegen@1.0.0-alpha.284) (2026-10-09)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.191
* **@lunora/container:** upgraded to 1.0.0-alpha.72

## @lunora/codegen [1.0.0-alpha.283](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.282...@lunora/codegen@1.0.0-alpha.283) (2026-10-09)

### Bug Fixes

* **advisor:** owner_field_from_args_not_auth recognizes guards and admin builders ([#1076](https://github.com/anolilab/lunora/issues/1076)) ([9371f94](https://github.com/anolilab/lunora/commit/9371f9473e4b8705b4409831bfe0271504fc00b9))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.203

## @lunora/codegen [1.0.0-alpha.282](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.281...@lunora/codegen@1.0.0-alpha.282) (2026-10-09)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.190

## @lunora/codegen [1.0.0-alpha.281](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.280...@lunora/codegen@1.0.0-alpha.281) (2026-10-09)

### Bug Fixes

* **codegen:** bind a labeled continue to the loop under its label ([#1056](https://github.com/anolilab/lunora/issues/1056)) ([c5a32db](https://github.com/anolilab/lunora/commit/c5a32db7fce8a66e4c5ba7f64a1f36c860dda47b))

## @lunora/codegen [1.0.0-alpha.280](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.279...@lunora/codegen@1.0.0-alpha.280) (2026-10-09)

### Features

* **advisor:** flag exitless loops and unguarded dispatch cycles ([#1047](https://github.com/anolilab/lunora/issues/1047)) ([9558953](https://github.com/anolilab/lunora/commit/95589536a1e474c65ccda45e4260ed3436de2362))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.202

## @lunora/codegen [1.0.0-alpha.279](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.278...@lunora/codegen@1.0.0-alpha.279) (2026-10-08)

### Bug Fixes

* **queue:** route renamed queues, add maxConcurrency, type ctx.queues ([#1041](https://github.com/anolilab/lunora/issues/1041)) ([57c6a86](https://github.com/anolilab/lunora/commit/57c6a867ca68630d8662fe78196c4afa6cf35517))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.201
* **@lunora/agent:** upgraded to 1.0.0-alpha.189
* **@lunora/platform:** upgraded to 1.0.0-alpha.58
* **@lunora/queue:** upgraded to 1.0.0-alpha.97
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.116
* **@lunora/bindings:** upgraded to 1.0.0-alpha.103
* **@lunora/do:** upgraded to 1.0.0-alpha.201
* **@lunora/server:** upgraded to 1.0.0-alpha.187
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.119

## @lunora/codegen [1.0.0-alpha.278](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.277...@lunora/codegen@1.0.0-alpha.278) (2026-10-08)

### Bug Fixes

* **notify:** errors range, per-message urgency, channel secrets, SW hang ([#1043](https://github.com/anolilab/lunora/issues/1043)) ([f0e6b1c](https://github.com/anolilab/lunora/commit/f0e6b1cea73d9f5f05b793a1ebf79306e159c148))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.200
* **@lunora/agent:** upgraded to 1.0.0-alpha.188
* **@lunora/container:** upgraded to 1.0.0-alpha.71
* **@lunora/errors:** upgraded to 1.0.0-alpha.52
* **@lunora/queue:** upgraded to 1.0.0-alpha.96
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.115
* **@lunora/values:** upgraded to 1.0.0-alpha.61
* **@lunora/workflow:** upgraded to 1.0.0-alpha.72
* **@lunora/bindings:** upgraded to 1.0.0-alpha.102
* **@lunora/do:** upgraded to 1.0.0-alpha.200
* **@lunora/server:** upgraded to 1.0.0-alpha.186
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.118

## @lunora/codegen [1.0.0-alpha.277](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.276...@lunora/codegen@1.0.0-alpha.277) (2026-10-08)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.187

## @lunora/codegen [1.0.0-alpha.276](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.275...@lunora/codegen@1.0.0-alpha.276) (2026-10-07)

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


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.199

## @lunora/codegen [1.0.0-alpha.275](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.274...@lunora/codegen@1.0.0-alpha.275) (2026-10-07)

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
* **@lunora/agent:** upgraded to 1.0.0-alpha.186
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.113
* **@lunora/server:** upgraded to 1.0.0-alpha.185

## @lunora/codegen [1.0.0-alpha.274](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.273...@lunora/codegen@1.0.0-alpha.274) (2026-10-07)

### Features

* **codegen:** type rpc services from a declaration snapshot ([#1024](https://github.com/anolilab/lunora/issues/1024)) ([6c6e766](https://github.com/anolilab/lunora/commit/6c6e7660fb4a33c48a6c3798254b4c6d91559593))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.197
* **@lunora/agent:** upgraded to 1.0.0-alpha.185
* **@lunora/server:** upgraded to 1.0.0-alpha.184

## @lunora/codegen [1.0.0-alpha.273](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.272...@lunora/codegen@1.0.0-alpha.273) (2026-10-07)

### Features

* **cli:** check artifacts namespace jurisdiction on deploy ([#1017](https://github.com/anolilab/lunora/issues/1017)) ([2a53718](https://github.com/anolilab/lunora/commit/2a53718e565c5b0f322b29915248940ab2b34e48))
* **codegen:** discover queues declared in a module's queues.ts ([#1018](https://github.com/anolilab/lunora/issues/1018)) ([f5dc76c](https://github.com/anolilab/lunora/commit/f5dc76c6acdde00f6bae02e4b56852619feedb16))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.196
* **@lunora/queue:** upgraded to 1.0.0-alpha.94
* **@lunora/bindings:** upgraded to 1.0.0-alpha.100

## @lunora/codegen [1.0.0-alpha.272](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.271...@lunora/codegen@1.0.0-alpha.272) (2026-10-06)

### Features

* **platform-celld:** publish the package and test against celld v0.6.1 ([#1013](https://github.com/anolilab/lunora/issues/1013)) ([e695d1c](https://github.com/anolilab/lunora/commit/e695d1ccf114755b1d8169d6ce635487eef11bbb))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.195
* **@lunora/agent:** upgraded to 1.0.0-alpha.184
* **@lunora/platform:** upgraded to 1.0.0-alpha.57
* **@lunora/queue:** upgraded to 1.0.0-alpha.93
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.112
* **@lunora/bindings:** upgraded to 1.0.0-alpha.99
* **@lunora/do:** upgraded to 1.0.0-alpha.199
* **@lunora/server:** upgraded to 1.0.0-alpha.183
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.116

## @lunora/codegen [1.0.0-alpha.271](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.270...@lunora/codegen@1.0.0-alpha.271) (2026-10-06)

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

## @lunora/codegen [1.0.0-alpha.270](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.269...@lunora/codegen@1.0.0-alpha.270) (2026-10-06)

### Bug Fixes

* **codegen:** resolve computed keys in object shapes ([#1008](https://github.com/anolilab/lunora/issues/1008)) ([3435db5](https://github.com/anolilab/lunora/commit/3435db5a25f8bff03a8f5ccbf5c8b0a3c835d597))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.194
* **@lunora/agent:** upgraded to 1.0.0-alpha.183
* **@lunora/do:** upgraded to 1.0.0-alpha.198
* **@lunora/server:** upgraded to 1.0.0-alpha.182
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.115

## @lunora/codegen [1.0.0-alpha.269](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.268...@lunora/codegen@1.0.0-alpha.269) (2026-10-06)

### Bug Fixes

* **payment:** lazy ctx.payments, context-aware authorize, multi-reference creem ([#1001](https://github.com/anolilab/lunora/issues/1001)) ([b7d6285](https://github.com/anolilab/lunora/commit/b7d6285cad41b9a6c8f64ef048362360a6c478d0))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.193
* **@lunora/agent:** upgraded to 1.0.0-alpha.182
* **@lunora/do:** upgraded to 1.0.0-alpha.197
* **@lunora/server:** upgraded to 1.0.0-alpha.181
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.114

## @lunora/codegen [1.0.0-alpha.268](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.267...@lunora/codegen@1.0.0-alpha.268) (2026-10-06)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.192
* **@lunora/agent:** upgraded to 1.0.0-alpha.181
* **@lunora/bindings:** upgraded to 1.0.0-alpha.98
* **@lunora/server:** upgraded to 1.0.0-alpha.180

## @lunora/codegen [1.0.0-alpha.267](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.266...@lunora/codegen@1.0.0-alpha.267) (2026-10-06)

### Features

* durable object class budget check and opt-in merged class ([#995](https://github.com/anolilab/lunora/issues/995)) ([fa5a78e](https://github.com/anolilab/lunora/commit/fa5a78ed39f03c5d39c9d209fc83c49f27bdb6f7))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.196

## @lunora/codegen [1.0.0-alpha.266](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.265...@lunora/codegen@1.0.0-alpha.266) (2026-10-06)

### Bug Fixes

* **codegen:** skip test files and judge ternary owner values by branch ([#993](https://github.com/anolilab/lunora/issues/993)) ([12f3a7a](https://github.com/anolilab/lunora/commit/12f3a7abeb7ff4e79b437b54a9b4530b70a0c3e0))

## @lunora/codegen [1.0.0-alpha.265](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.264...@lunora/codegen@1.0.0-alpha.265) (2026-10-05)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.190
* **@lunora/agent:** upgraded to 1.0.0-alpha.179
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.110
* **@lunora/do:** upgraded to 1.0.0-alpha.194
* **@lunora/server:** upgraded to 1.0.0-alpha.178
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.112

## @lunora/codegen [1.0.0-alpha.264](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.263...@lunora/codegen@1.0.0-alpha.264) (2026-10-05)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.178

## @lunora/codegen [1.0.0-alpha.263](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.262...@lunora/codegen@1.0.0-alpha.263) (2026-10-04)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.177

## @lunora/codegen [1.0.0-alpha.262](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.261...@lunora/codegen@1.0.0-alpha.262) (2026-10-04)

### Bug Fixes

* root-cause the rspack watch and cli registry-items CI timeouts ([#985](https://github.com/anolilab/lunora/issues/985)) ([b1938a5](https://github.com/anolilab/lunora/commit/b1938a5cca9b02f84b30858818dfaabf35e9591f))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.176

## @lunora/codegen [1.0.0-alpha.261](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.260...@lunora/codegen@1.0.0-alpha.261) (2026-10-04)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.175

## @lunora/codegen [1.0.0-alpha.260](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.259...@lunora/codegen@1.0.0-alpha.260) (2026-10-03)

### Bug Fixes

* **codegen:** owner-taint, ctx resolution and export-registration follow-ups ([#961](https://github.com/anolilab/lunora/issues/961)) ([ae5bed3](https://github.com/anolilab/lunora/commit/ae5bed3be46885cbc48eda675aa4a8da8bd7199a)), closes [#960](https://github.com/anolilab/lunora/issues/960) [#960](https://github.com/anolilab/lunora/issues/960) [#957](https://github.com/anolilab/lunora/issues/957)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.174

## @lunora/codegen [1.0.0-alpha.259](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.258...@lunora/codegen@1.0.0-alpha.259) (2026-10-03)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.172

## @lunora/codegen [1.0.0-alpha.258](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.257...@lunora/codegen@1.0.0-alpha.258) (2026-10-03)

### Bug Fixes

* **codegen:** owner-scope only the mutator's own args parameter ([#958](https://github.com/anolilab/lunora/issues/958)) ([cf4003a](https://github.com/anolilab/lunora/commit/cf4003a8df06ba4556e8f26688823f97dae3611f)), closes [#957](https://github.com/anolilab/lunora/issues/957)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.188
* **@lunora/agent:** upgraded to 1.0.0-alpha.171
* **@lunora/server:** upgraded to 1.0.0-alpha.177

## @lunora/codegen [1.0.0-alpha.257](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.256...@lunora/codegen@1.0.0-alpha.257) (2026-10-03)

### Bug Fixes

* **codegen:** attribute helper writes to their exported callers ([#954](https://github.com/anolilab/lunora/issues/954)) ([91467c4](https://github.com/anolilab/lunora/commit/91467c45d17123552f41e2c6caf8011ce74d911d))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.187
* **@lunora/agent:** upgraded to 1.0.0-alpha.170
* **@lunora/server:** upgraded to 1.0.0-alpha.176

## @lunora/codegen [1.0.0-alpha.256](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.255...@lunora/codegen@1.0.0-alpha.256) (2026-10-03)

### Features

* **observability:** set error status on failed host spans ([#953](https://github.com/anolilab/lunora/issues/953)) ([112ef1e](https://github.com/anolilab/lunora/commit/112ef1e8b2758dc6043a7470fa99a4e63a58bbd4)), closes [#939](https://github.com/anolilab/lunora/issues/939)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.186
* **@lunora/agent:** upgraded to 1.0.0-alpha.169
* **@lunora/platform:** upgraded to 1.0.0-alpha.55
* **@lunora/queue:** upgraded to 1.0.0-alpha.91
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.109
* **@lunora/bindings:** upgraded to 1.0.0-alpha.96
* **@lunora/do:** upgraded to 1.0.0-alpha.193
* **@lunora/server:** upgraded to 1.0.0-alpha.175
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.111

## @lunora/codegen [1.0.0-alpha.255](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.254...@lunora/codegen@1.0.0-alpha.255) (2026-10-03)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.168

## @lunora/codegen [1.0.0-alpha.254](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.253...@lunora/codegen@1.0.0-alpha.254) (2026-10-03)

### ⚠ BREAKING CHANGES

* capability inference and the codegen probe surface changed.

### Bug Fixes

* capability inference follow-up to [#945](https://github.com/anolilab/lunora/issues/945) ([#950](https://github.com/anolilab/lunora/issues/950)) ([e6c762e](https://github.com/anolilab/lunora/commit/e6c762e67e12aa15fb1f7ae1311c420d500f0d0b))

### Tests

* **codegen:** realign the analytics-sql golden with the storage stub ([#952](https://github.com/anolilab/lunora/issues/952)) ([4b7895d](https://github.com/anolilab/lunora/commit/4b7895dff460be4b2ecf13011c71de13f77e20a7)), closes [#947](https://github.com/anolilab/lunora/issues/947) [#946](https://github.com/anolilab/lunora/issues/946)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.185
* **@lunora/agent:** upgraded to 1.0.0-alpha.167
* **@lunora/container:** upgraded to 1.0.0-alpha.69
* **@lunora/platform:** upgraded to 1.0.0-alpha.54
* **@lunora/queue:** upgraded to 1.0.0-alpha.90
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.108
* **@lunora/bindings:** upgraded to 1.0.0-alpha.95
* **@lunora/do:** upgraded to 1.0.0-alpha.192
* **@lunora/server:** upgraded to 1.0.0-alpha.174
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.110

## @lunora/codegen [1.0.0-alpha.253](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.252...@lunora/codegen@1.0.0-alpha.253) (2026-10-03)

### Features

* **observability:** instrument ctx.sql with database telemetry ([#944](https://github.com/anolilab/lunora/issues/944)) ([2fd04d0](https://github.com/anolilab/lunora/commit/2fd04d07bbbb458d64e501f02cd353f79888aa3a)), closes [#private](https://github.com/anolilab/lunora/issues/private) [#private](https://github.com/anolilab/lunora/issues/private)

### Bug Fixes

* **server:** type multipart, list and upload on action ctx.storage ([#947](https://github.com/anolilab/lunora/issues/947)) ([36341e5](https://github.com/anolilab/lunora/commit/36341e5bd858b81f0d7299b661842d107bd831be)), closes [#940](https://github.com/anolilab/lunora/issues/940)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.184
* **@lunora/agent:** upgraded to 1.0.0-alpha.166
* **@lunora/do:** upgraded to 1.0.0-alpha.191
* **@lunora/server:** upgraded to 1.0.0-alpha.173

## @lunora/codegen [1.0.0-alpha.252](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.251...@lunora/codegen@1.0.0-alpha.252) (2026-10-03)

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
* **@lunora/agent:** upgraded to 1.0.0-alpha.165
* **@lunora/container:** upgraded to 1.0.0-alpha.68
* **@lunora/errors:** upgraded to 1.0.0-alpha.50
* **@lunora/platform:** upgraded to 1.0.0-alpha.52
* **@lunora/queue:** upgraded to 1.0.0-alpha.88
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.106
* **@lunora/values:** upgraded to 1.0.0-alpha.60
* **@lunora/workflow:** upgraded to 1.0.0-alpha.71
* **@lunora/bindings:** upgraded to 1.0.0-alpha.93
* **@lunora/do:** upgraded to 1.0.0-alpha.190
* **@lunora/server:** upgraded to 1.0.0-alpha.172
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.108

## @lunora/codegen [1.0.0-alpha.251](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.250...@lunora/codegen@1.0.0-alpha.251) (2026-10-03)

### Code Refactoring

* **codegen:** capability-table follow-up and config binding inference fix ([#945](https://github.com/anolilab/lunora/issues/945)) ([66b7d12](https://github.com/anolilab/lunora/commit/66b7d12d905bc98132f72c621e2823d6b1e2bcd7))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.182
* **@lunora/agent:** upgraded to 1.0.0-alpha.164
* **@lunora/container:** upgraded to 1.0.0-alpha.67
* **@lunora/platform:** upgraded to 1.0.0-alpha.51
* **@lunora/queue:** upgraded to 1.0.0-alpha.87
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.105
* **@lunora/bindings:** upgraded to 1.0.0-alpha.92
* **@lunora/do:** upgraded to 1.0.0-alpha.189
* **@lunora/server:** upgraded to 1.0.0-alpha.171
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.107

## @lunora/codegen [1.0.0-alpha.250](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.249...@lunora/codegen@1.0.0-alpha.250) (2026-10-02)

### Features

* cloudflare changelog 2026-10-01/02 parity ([#923](https://github.com/anolilab/lunora/issues/923)) ([23287d9](https://github.com/anolilab/lunora/commit/23287d97c0e041e35d7a000b5b0fbce79fbbb732))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.181
* **@lunora/agent:** upgraded to 1.0.0-alpha.163
* **@lunora/container:** upgraded to 1.0.0-alpha.66
* **@lunora/errors:** upgraded to 1.0.0-alpha.49
* **@lunora/platform:** upgraded to 1.0.0-alpha.50
* **@lunora/queue:** upgraded to 1.0.0-alpha.86
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.104
* **@lunora/values:** upgraded to 1.0.0-alpha.59
* **@lunora/workflow:** upgraded to 1.0.0-alpha.70
* **@lunora/bindings:** upgraded to 1.0.0-alpha.91
* **@lunora/do:** upgraded to 1.0.0-alpha.188
* **@lunora/server:** upgraded to 1.0.0-alpha.170
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.106

## @lunora/codegen [1.0.0-alpha.249](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.248...@lunora/codegen@1.0.0-alpha.249) (2026-10-02)

### Features

* fetch-only service entrypoints, ctx.services test fakes, resumable upload docs ([#938](https://github.com/anolilab/lunora/issues/938)) ([6b3ff8a](https://github.com/anolilab/lunora/commit/6b3ff8a2728663e053587ee03f9b8a059bcc1177))

## @lunora/codegen [1.0.0-alpha.248](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.247...@lunora/codegen@1.0.0-alpha.248) (2026-10-02)

### Bug Fixes

* services dev session, rpc fetch binding, and docs/codegen nits ([#935](https://github.com/anolilab/lunora/issues/935)) ([b89bbd3](https://github.com/anolilab/lunora/commit/b89bbd34c0a8d83cd8eae3d60abda3fe7cacdb88))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.180
* **@lunora/agent:** upgraded to 1.0.0-alpha.162
* **@lunora/server:** upgraded to 1.0.0-alpha.169

## @lunora/codegen [1.0.0-alpha.247](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.246...@lunora/codegen@1.0.0-alpha.247) (2026-10-02)

### Features

* **container:** Sandbox SDK 1.0 parity (spawn, terminal, files, backups, mounts) ([#932](https://github.com/anolilab/lunora/issues/932)) ([207b674](https://github.com/anolilab/lunora/commit/207b674982f2f2e722d0bad529acc88d09cc2f41))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.179
* **@lunora/agent:** upgraded to 1.0.0-alpha.161
* **@lunora/container:** upgraded to 1.0.0-alpha.65
* **@lunora/platform:** upgraded to 1.0.0-alpha.49
* **@lunora/queue:** upgraded to 1.0.0-alpha.85
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.103
* **@lunora/do:** upgraded to 1.0.0-alpha.187
* **@lunora/server:** upgraded to 1.0.0-alpha.168
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.105

## @lunora/codegen [1.0.0-alpha.246](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.245...@lunora/codegen@1.0.0-alpha.246) (2026-10-02)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.178
* **@lunora/agent:** upgraded to 1.0.0-alpha.160
* **@lunora/server:** upgraded to 1.0.0-alpha.167

## @lunora/codegen [1.0.0-alpha.245](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.244...@lunora/codegen@1.0.0-alpha.245) (2026-10-02)

### Features

* **codegen:** typed service bindings to sibling workers ([#918](https://github.com/anolilab/lunora/issues/918)) ([e57cf93](https://github.com/anolilab/lunora/commit/e57cf930ea443c21b1d1d6abf2600d031f010c5c))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.177
* **@lunora/agent:** upgraded to 1.0.0-alpha.159
* **@lunora/platform:** upgraded to 1.0.0-alpha.48
* **@lunora/queue:** upgraded to 1.0.0-alpha.84
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.102
* **@lunora/do:** upgraded to 1.0.0-alpha.186
* **@lunora/server:** upgraded to 1.0.0-alpha.166
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.104

## @lunora/codegen [1.0.0-alpha.244](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.243...@lunora/codegen@1.0.0-alpha.244) (2026-10-01)

### Features

* **codegen:** modules, a call-graph manifest and an architecture view ([#917](https://github.com/anolilab/lunora/issues/917)) ([522a779](https://github.com/anolilab/lunora/commit/522a7799d183c20d1edeb8cbd8b72939eb847fb2))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.176
* **@lunora/agent:** upgraded to 1.0.0-alpha.158
* **@lunora/queue:** upgraded to 1.0.0-alpha.83
* **@lunora/server:** upgraded to 1.0.0-alpha.165

## @lunora/codegen [1.0.0-alpha.243](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.242...@lunora/codegen@1.0.0-alpha.243) (2026-10-01)

### Features

* **queue:** add pub/sub topics over cloudflare queues ([#916](https://github.com/anolilab/lunora/issues/916)) ([eba0175](https://github.com/anolilab/lunora/commit/eba0175f586e804555d0e0c485a3a93d73f15d1f))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.175
* **@lunora/agent:** upgraded to 1.0.0-alpha.157
* **@lunora/platform:** upgraded to 1.0.0-alpha.47
* **@lunora/queue:** upgraded to 1.0.0-alpha.82
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.101
* **@lunora/do:** upgraded to 1.0.0-alpha.185
* **@lunora/server:** upgraded to 1.0.0-alpha.164
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.103

## @lunora/codegen [1.0.0-alpha.242](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.241...@lunora/codegen@1.0.0-alpha.242) (2026-09-30)

### Features

* cloudflare parity 1/3 — workflows, containers, browser run, tracing, ai, bindings ([#914](https://github.com/anolilab/lunora/issues/914)) ([e5297a9](https://github.com/anolilab/lunora/commit/e5297a97527f0863457e234e739a554b466750d1))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.174
* **@lunora/agent:** upgraded to 1.0.0-alpha.156
* **@lunora/container:** upgraded to 1.0.0-alpha.64
* **@lunora/errors:** upgraded to 1.0.0-alpha.48
* **@lunora/platform:** upgraded to 1.0.0-alpha.46
* **@lunora/queue:** upgraded to 1.0.0-alpha.81
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.100
* **@lunora/values:** upgraded to 1.0.0-alpha.58
* **@lunora/workflow:** upgraded to 1.0.0-alpha.69
* **@lunora/do:** upgraded to 1.0.0-alpha.184
* **@lunora/server:** upgraded to 1.0.0-alpha.163
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.102

## @lunora/codegen [1.0.0-alpha.241](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.240...@lunora/codegen@1.0.0-alpha.241) (2026-09-30)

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
* **@lunora/agent:** upgraded to 1.0.0-alpha.155
* **@lunora/platform:** upgraded to 1.0.0-alpha.45
* **@lunora/queue:** upgraded to 1.0.0-alpha.80
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.99
* **@lunora/do:** upgraded to 1.0.0-alpha.183
* **@lunora/server:** upgraded to 1.0.0-alpha.162
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.101

## @lunora/codegen [1.0.0-alpha.240](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.239...@lunora/codegen@1.0.0-alpha.240) (2026-09-30)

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
* **@lunora/agent:** upgraded to 1.0.0-alpha.154
* **@lunora/platform:** upgraded to 1.0.0-alpha.44
* **@lunora/queue:** upgraded to 1.0.0-alpha.79
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.98
* **@lunora/do:** upgraded to 1.0.0-alpha.182
* **@lunora/server:** upgraded to 1.0.0-alpha.161
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.100

## @lunora/codegen [1.0.0-alpha.239](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.238...@lunora/codegen@1.0.0-alpha.239) (2026-09-29)

### Features

* Rsbuild templates (React SPA + TanStack Start) with Studio under @lunora/rspack ([#909](https://github.com/anolilab/lunora/issues/909)) ([2d8b101](https://github.com/anolilab/lunora/commit/2d8b10146738ff8f1c06db9414006af69555b5f0))

## @lunora/codegen [1.0.0-alpha.238](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.237...@lunora/codegen@1.0.0-alpha.238) (2026-09-29)

### Features

* **platform-celld:** add celld as a platform host ([#359](https://github.com/anolilab/lunora/issues/359)) ([6391cbc](https://github.com/anolilab/lunora/commit/6391cbc295c64e0ffbab2eddf17eb36faa513767))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.171
* **@lunora/agent:** upgraded to 1.0.0-alpha.153
* **@lunora/platform:** upgraded to 1.0.0-alpha.43
* **@lunora/queue:** upgraded to 1.0.0-alpha.78
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.97
* **@lunora/do:** upgraded to 1.0.0-alpha.181
* **@lunora/server:** upgraded to 1.0.0-alpha.160
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.99

## @lunora/codegen [1.0.0-alpha.237](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.236...@lunora/codegen@1.0.0-alpha.237) (2026-09-29)

### ⚠ BREAKING CHANGES

* **codegen:** a query reached from a mutation or action (runQuery,
tracked or untracked, or createCaller) now has run* guarded as a query's,
so runMutation/runAction from it throws RUN_KIND_FORBIDDEN, and an untracked
sub-query from an action no longer carries action-only helpers.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* chore(examples): regenerate generated files for the composed-query view

Re-run codegen in every example so the committed _generated/functions.ts and
shard.ts match the emitter (lint:generated).

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

* refactor(codegen): split emit.ts into per-emitter modules

The 7k-line emit.ts becomes src/emit/, one module per emitter plus shared
helpers; src/emit/index.ts keeps every existing ./emit import working.
emitShard's static and feature-gated sections move out of its 2.2k-line
template into shard-context (buildCtx), shard-dispatch (dispatchRun, RPC and
subscription methods), shard-admin, shard-shapes, shard-sources and
shard-vectors. Every module is now under 1k lines.

Emitted output is byte-identical: the golden fixtures are unchanged and the
public API snapshot still matches. Comments elsewhere that pointed at
emit.ts now name the module that owns the code.

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>

### Bug Fixes

* **codegen:** give a composed ctx.runQuery its own query context ([#907](https://github.com/anolilab/lunora/issues/907)) ([3291182](https://github.com/anolilab/lunora/commit/3291182a45b111b25e8aa0c10897341863978296)), closes [#905](https://github.com/anolilab/lunora/issues/905)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.170
* **@lunora/agent:** upgraded to 1.0.0-alpha.152
* **@lunora/do:** upgraded to 1.0.0-alpha.180
* **@lunora/server:** upgraded to 1.0.0-alpha.159
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.98

## @lunora/codegen [1.0.0-alpha.236](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.235...@lunora/codegen@1.0.0-alpha.236) (2026-09-28)

### Features

* **rspack:** add an Rspack/webpack adapter ([#898](https://github.com/anolilab/lunora/issues/898)) ([79a869f](https://github.com/anolilab/lunora/commit/79a869fb488b7ddaadd284299f3c635d4fcd27d0)), closes [#906](https://github.com/anolilab/lunora/issues/906)

## @lunora/codegen [1.0.0-alpha.235](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.234...@lunora/codegen@1.0.0-alpha.235) (2026-09-28)

### Features

* **storage:** sign registry item urls against the request origin ([#904](https://github.com/anolilab/lunora/issues/904)) ([9a93310](https://github.com/anolilab/lunora/commit/9a9331038d9ca92c71dee82e17feb89ff58f0d0c))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.169
* **@lunora/agent:** upgraded to 1.0.0-alpha.151
* **@lunora/platform:** upgraded to 1.0.0-alpha.42
* **@lunora/queue:** upgraded to 1.0.0-alpha.77
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.96
* **@lunora/do:** upgraded to 1.0.0-alpha.178
* **@lunora/server:** upgraded to 1.0.0-alpha.158
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.97

## @lunora/codegen [1.0.0-alpha.234](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.233...@lunora/codegen@1.0.0-alpha.234) (2026-09-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.168
* **@lunora/agent:** upgraded to 1.0.0-alpha.150
* **@lunora/do:** upgraded to 1.0.0-alpha.177
* **@lunora/server:** upgraded to 1.0.0-alpha.157
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.96

## @lunora/codegen [1.0.0-alpha.233](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.232...@lunora/codegen@1.0.0-alpha.233) (2026-09-27)

### Code Refactoring

* **codegen:** remove unused re-exports and drizzle-orm devDependency ([#877](https://github.com/anolilab/lunora/issues/877)) ([1e9a6d6](https://github.com/anolilab/lunora/commit/1e9a6d662bddbd48115ecc569984f046387d9b3b))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.167
* **@lunora/agent:** upgraded to 1.0.0-alpha.149
* **@lunora/container:** upgraded to 1.0.0-alpha.62
* **@lunora/errors:** upgraded to 1.0.0-alpha.46
* **@lunora/queue:** upgraded to 1.0.0-alpha.75
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.94
* **@lunora/values:** upgraded to 1.0.0-alpha.57
* **@lunora/workflow:** upgraded to 1.0.0-alpha.68
* **@lunora/do:** upgraded to 1.0.0-alpha.176
* **@lunora/server:** upgraded to 1.0.0-alpha.156
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.95

## @lunora/codegen [1.0.0-alpha.232](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.231...@lunora/codegen@1.0.0-alpha.232) (2026-09-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.166
* **@lunora/agent:** upgraded to 1.0.0-alpha.148
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.93
* **@lunora/server:** upgraded to 1.0.0-alpha.155

## @lunora/codegen [1.0.0-alpha.231](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.230...@lunora/codegen@1.0.0-alpha.231) (2026-09-27)

### Bug Fixes

* **examples:** drop the placeholder storage base url ([#867](https://github.com/anolilab/lunora/issues/867)) ([252abce](https://github.com/anolilab/lunora/commit/252abce0c92d6d355fe52bffeb1157e200fb97ff))

## @lunora/codegen [1.0.0-alpha.230](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.229...@lunora/codegen@1.0.0-alpha.230) (2026-09-27)

### ⚠ BREAKING CHANGES

* **codegen:** generated SDK output changes. Swift models no longer carry
quicktype's convenience helpers (init(data:), init(fromURL:), jsonData(),
jsonString(), with(...)). A Rust function named `self`, `crate` or `super` is
emitted as `self_`, `crate_`, `super_`. Results and `{}` arguments that are not
plain objects are now untyped in Ruby (ids, numbers, arrays, records, null, and
any model reaching a scalar union), in Dart (arrays, records, nullable objects
and scalars), and in Go (scalar unions and models reaching one).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

### Bug Fixes

* **codegen:** generate SDK surfaces that compile and decode every shape ([#865](https://github.com/anolilab/lunora/issues/865)) ([c09e078](https://github.com/anolilab/lunora/commit/c09e07875ffebd5409ab9d29f3b49375bf6062c1))
* **examples:** storage origin, presence authz, message window, e2e specs ([#866](https://github.com/anolilab/lunora/issues/866)) ([86f9032](https://github.com/anolilab/lunora/commit/86f903253ed3017876443d30bf33100c766010df))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.175

## @lunora/codegen [1.0.0-alpha.229](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.228...@lunora/codegen@1.0.0-alpha.229) (2026-09-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.165
* **@lunora/agent:** upgraded to 1.0.0-alpha.147
* **@lunora/container:** upgraded to 1.0.0-alpha.61
* **@lunora/errors:** upgraded to 1.0.0-alpha.45
* **@lunora/queue:** upgraded to 1.0.0-alpha.74
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.92
* **@lunora/values:** upgraded to 1.0.0-alpha.56
* **@lunora/workflow:** upgraded to 1.0.0-alpha.67
* **@lunora/do:** upgraded to 1.0.0-alpha.174
* **@lunora/server:** upgraded to 1.0.0-alpha.154
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.94

## @lunora/codegen [1.0.0-alpha.228](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.227...@lunora/codegen@1.0.0-alpha.228) (2026-09-27)

### ⚠ BREAKING CHANGES

* **shard-engine:** listTables and the D1 global browser hide every table whose
name starts with `__` (previously only __lunora*/__miniflare*/__cdc* and
the migration table). parseTablePageFilters drops vacuous clauses, so a
deleteRows call carrying only an empty `contains` is now rejected with 400.
New exports from @lunora/shard-engine: isInternalTableName and
isVacuousFilterClause.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(shard-engine): refuse unfiltered bulk scans, speed up search

- selectMatchingIds (the id scan behind deleteRows/patchRows) silently
  dropped a filter on a column a plain table does not have, so a delete
  whose only clause named such a column ran unfiltered and removed every
  row. It now refuses an unknown column with a 400, and refuses filters
  that all compile to nothing rather than scanning the whole table.
- Values-only document search walked the __originals__ object, so terms
  like "bigint" or "wire" matched every row with a projected bigint/bytes
  field. That subtree is skipped (both fullkey spellings SQLite builds
  use); those fields match through their projected value.
- json_tree search cost 2-11x a plain instr over the text. The raw text
  is now tested first as a pre-filter, bound as '' when the term holds a
  character JSON escapes; the statement binds two params either way.
  10k x 1.7 KB rows, no match: 191 ms -> 22 ms; 20 docs x 200k fields:
  837 ms -> 74 ms.
- isInternalTableName moves to shared/ so schema discovery can reuse it;
  @lunora/observability's storage-correlation scan now uses it too instead
  of its own shorter prefix list, so it skips the same tables the data
  browser hides.
- isVacuousFilterClause's doc now says what each dropped clause used to
  match.
* **shard-engine:** selectMatchingIds throws BAD_REQUEST for a filter on an
unknown column, or when every filter is dropped as empty.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(codegen): reserve framework table names

A table named with a leading `__` or an `__agg_`/`__rank_`/`__geo_`/`__fts_`
infix passed schema discovery, then was hidden and refused by the Studio
and every admin op, which treat those names as framework storage. Schema
discovery now rejects them with a located diagnostic, using the same
isInternalTableName predicate as the runtime.
* **shard-engine:** schemas declaring such a table name now fail codegen.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

### Bug Fixes

* **shard-engine:** harden admin introspection reads ([#857](https://github.com/anolilab/lunora/issues/857)) ([873775a](https://github.com/anolilab/lunora/commit/873775a10e1877ba343d968c32128f91c2af42cc))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.173

## @lunora/codegen [1.0.0-alpha.227](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.226...@lunora/codegen@1.0.0-alpha.227) (2026-09-26)

### ⚠ BREAKING CHANGES

* **studio:** DataBrowser and TableEditor take a canGenerateRows prop
(default false); `editable` alone no longer shows "Generate rows".
StudioFeaturesResult gains an optional `platform` field.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(studio): hold capability-gated pages until the host is known

The capability gate failed open while the studioFeatures payload was in
flight. The default flags carry no host, so a direct link to /pitr on a Node
worker mounted the lazy PITR panel and fired getPitrBookmark before the gate
could apply. useStudioFeatures now reports `settled`, and a tab with a
capability gate renders the route skeleton until the worker has answered (or
failed, which still means no capability gating).

The usage table and the capability table are now one TAB_GATES table in
app/tab-gates.tsx. gateTab returns hidden / pending / unavailable(reason) / ok,
and resolveNav applies it to the whole nav, which takes the inline loop out of
the shell. The nav tooltips come from one merged description map.

- Payload: `platform` is now `{ id, name, unsupported: string[] }`, the keys
  the target's matrix rates unsupported. This drops the level coercion and the
  mirrored level type. buildStudioFeatures takes the target and builds it.
- Reasons read "Mail delivery is not supported on Node." from a per-capability
  label, never a raw matrix key.
- storageRules is no longer capability-gated: it shows codegen metadata and
  asks the host for nothing.
- The studio's capability keys are a typed union, pinned against both shipped
  matrices by a test (@lunora/platform is a new devDependency).
- The studio docs describe the capability gate next to the usage-flag gate.
* **studio:** StudioFeaturesResult.platform is `{ id, name, unsupported }`
instead of a per-feature level map.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(studio): drop a superseded studio features answer

A client swap re-runs the features effect, and the earlier fetch could still
land afterwards and overwrite the newer host's capabilities. The effect now
aborts its own run on cleanup and only applies an answer that is still current.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(studio): drop the previous worker's features on a client swap

The features hook kept the last client's answer until the new client's
arrived, so tabs, routes and the command palette were gated on the wrong
host in between. The stored answer is now keyed on the client that gave it,
and a different client reads as unsettled at once.

The PITR panel also disables preview, restore and undo once the host answers
PITR_UNAVAILABLE (local Wrangler keeps no bookmarks), and stops polling for a
bookmark it will never get, instead of leaving controls that can only fail.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* test(studio): assert the disabled PITR controls without a cast

Read the disabled state through the attribute, so the test typechecks under
the studio test tsconfig without an element cast.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(studio): keep the PITR panel on the current host's answer

A bookmark read started against the previous client could land after the
new client's and overwrite the panel's bookmark and availability, re-enabling
controls the current host refuses. The mount read now aborts when the client
or shard changes and drops its answer.

A restore that answers PITR_UNAVAILABLE now disables the controls too:
restore support is checked on its own, so a host can serve bookmarks and
still refuse to arm one.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

### Features

* **studio:** gate pages on the worker's host capabilities ([#851](https://github.com/anolilab/lunora/issues/851)) ([52b9e70](https://github.com/anolilab/lunora/commit/52b9e70969577c197d2d27f207a77f5d96924131))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.164
* **@lunora/agent:** upgraded to 1.0.0-alpha.146
* **@lunora/platform:** upgraded to 1.0.0-alpha.41
* **@lunora/queue:** upgraded to 1.0.0-alpha.73
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.91
* **@lunora/do:** upgraded to 1.0.0-alpha.172
* **@lunora/server:** upgraded to 1.0.0-alpha.153
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.92

## @lunora/codegen [1.0.0-alpha.226](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.225...@lunora/codegen@1.0.0-alpha.226) (2026-09-26)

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

## @lunora/codegen [1.0.0-alpha.225](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.224...@lunora/codegen@1.0.0-alpha.225) (2026-09-26)

### ⚠ BREAKING CHANGES

* **mail:** in an app declaring `.jurisdiction(...)`, `@lunora/mail` now resolves the
pinned shard with no option passed, and an explicit mail `jurisdiction` that differs from
the schema's throws.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(mail): fail a captured send on a jurisdiction misconfiguration

The capture sink resolved the jurisdiction inside its best-effort catch, so an
explicit `jurisdiction` contradicting the schema's, or a binding that cannot be
pinned, was logged and answered `{ id: "uncaptured" }`: a success-shaped result
for mail nobody recorded. Both callers now scope the namespace with
`applyJurisdiction` themselves and hand `postShardRpc` the scoped view; the
capture sink does it before the catch, so that error reaches the sender while a
failed RPC stays best-effort.

Test (fails without the change): a contradicting jurisdiction rejects the
captured send and makes no RPC.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

### security

* **mail:** pin mail's shard RPC to the schema's jurisdiction ([#848](https://github.com/anolilab/lunora/issues/848)) ([0191eee](https://github.com/anolilab/lunora/commit/0191eeeb7b504cb234bf01880929e9572966b71b))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.145

## @lunora/codegen [1.0.0-alpha.224](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.223...@lunora/codegen@1.0.0-alpha.224) (2026-09-26)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.163
* **@lunora/agent:** upgraded to 1.0.0-alpha.144
* **@lunora/container:** upgraded to 1.0.0-alpha.60
* **@lunora/errors:** upgraded to 1.0.0-alpha.44
* **@lunora/platform:** upgraded to 1.0.0-alpha.40
* **@lunora/queue:** upgraded to 1.0.0-alpha.72
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.90
* **@lunora/values:** upgraded to 1.0.0-alpha.55
* **@lunora/workflow:** upgraded to 1.0.0-alpha.66
* **@lunora/do:** upgraded to 1.0.0-alpha.171
* **@lunora/server:** upgraded to 1.0.0-alpha.152
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.91

## @lunora/codegen [1.0.0-alpha.223](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.222...@lunora/codegen@1.0.0-alpha.223) (2026-09-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.162
* **@lunora/agent:** upgraded to 1.0.0-alpha.143
* **@lunora/do:** upgraded to 1.0.0-alpha.170
* **@lunora/server:** upgraded to 1.0.0-alpha.151
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.90

## @lunora/codegen [1.0.0-alpha.222](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.221...@lunora/codegen@1.0.0-alpha.222) (2026-09-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.161
* **@lunora/agent:** upgraded to 1.0.0-alpha.142
* **@lunora/container:** upgraded to 1.0.0-alpha.59
* **@lunora/errors:** upgraded to 1.0.0-alpha.43
* **@lunora/queue:** upgraded to 1.0.0-alpha.71
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.89
* **@lunora/values:** upgraded to 1.0.0-alpha.54
* **@lunora/workflow:** upgraded to 1.0.0-alpha.65
* **@lunora/do:** upgraded to 1.0.0-alpha.169
* **@lunora/server:** upgraded to 1.0.0-alpha.150
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.89

## @lunora/codegen [1.0.0-alpha.221](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.220...@lunora/codegen@1.0.0-alpha.221) (2026-09-26)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.160
* **@lunora/agent:** upgraded to 1.0.0-alpha.141
* **@lunora/container:** upgraded to 1.0.0-alpha.58
* **@lunora/errors:** upgraded to 1.0.0-alpha.42
* **@lunora/queue:** upgraded to 1.0.0-alpha.70
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.88
* **@lunora/values:** upgraded to 1.0.0-alpha.53
* **@lunora/workflow:** upgraded to 1.0.0-alpha.64
* **@lunora/do:** upgraded to 1.0.0-alpha.168
* **@lunora/server:** upgraded to 1.0.0-alpha.149
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.88

## @lunora/codegen [1.0.0-alpha.220](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.219...@lunora/codegen@1.0.0-alpha.220) (2026-09-26)

### ⚠ BREAKING CHANGES

* **container:** `start({ envVars })` no longer replaces the container
environment; it is merged over `env`, `secrets` and `secretsStore`, and a
missing Secrets Store binding now fails such a start too.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(container): keep pool instances out of .get() names

`.any()` and `.pool()` picked instances named `pool-N`, the same namespace
`.get(name)` uses. An entity called `pool-0` shared a Durable Object, disk
and lifecycle with the pool's first instance, so `.get("pool-0").destroy()`
stopped a pool member.

Pool instances are now named `__lunora-pool-N`, and `.get()` rejects names
with that prefix (also in `createContainerTestContext`).
* **container:** pooled instances move to new Durable Object ids
(`__lunora-pool-N`); `.get()` rejects names starting with `__lunora-pool-`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(container): keep container spans on one trace without traceparent

Without an inbound `traceparent`, `createContainerTelemetry` minted a new
trace id for every span, so one job's spans landed as unrelated root traces,
and its log records carried no trace id at all. A dispatch that reached the
shard with no `traceparent` (an alarm, a subscription re-run, a non-Lunora
caller) always produced that case, because the shard forwarded nothing to
the container even though it had minted its own trace anchor.

- The telemetry instance mints one trace when there is no inbound parent;
  every span shares it as a root, and every log record is stamped with it.
- `ShardDO.getCurrentTraceparent()` falls back to the dispatch's minted
  anchor (its trace id and root span), so container spans join the shard's
  trace under its root span.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(container): keep the pool-N ids and reserve the prefix in .get()

The previous commit renamed pool instances to `__lunora-pool-N`. Instance
names are Durable Object ids, so a deploy would have started a second set of
pool instances while the warm `pool-N` ones kept counting against wrangler's
`max_instances` until `sleepAfter` (10m by default) — long enough for every
`.any()`/`.pool()` call to fail with "no Container instance available".

The pool keeps its `pool-N` ids. `.get(name)` now rejects any name starting
with `pool-`, with an error that says the prefix is reserved for the
instances `.any()`/`.pool()` pick.
* **container:** `.get(name)` throws for a name starting with `pool-`. This
only affects an app that already names an instance `pool-*`, and such an
instance was already sharing a Durable Object (disk, lifecycle, `destroy()`)
with a pool member, which is the bug this closes. Rename those instances.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(container): keep start({ envVars }) replacing the declared env

Reverts the merge semantics from 5810b4341. Replacing the env set is a
safety feature, not a bug: `start({ envVars })` is how an app boots an
untrusted or model-driven exec sandbox without the credentials the
definition declares (DATABASE_URL, Secrets Store values). With a merge the
only way left to withhold a declared secret was to override each one with
"", which fails open the moment a new secret is declared.

What was wrong was the documentation. `ContainerStartOptions.envVars` said
"merged over the definition's env/secrets"; it now says the per-instance
set replaces `env`, `secrets` and `secretsStore` for that start, and that
Secrets Store resolution is skipped. The container docs say the same and
show `start({ envVars: {} })` for a credential-free sandbox.

A new test pins the contract: a start with `envVars` passes exactly those
variables to the base class, with the declared env, Worker secret and
Secrets Store value all absent. It and the restored "skips Secrets Store
resolution" test fail against the merging implementation.

This undoes the BREAKING CHANGE recorded on 5810b4341: `start({ envVars })`
behaves as it did before this PR.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(container): mint one trace per instance only when it is anchored

f80628f7b gave every telemetry instance one trace even with no anchor. The
documented setup creates the instance once per process, so a long-running
container server put every span it ever made into one trace that never
ended: collectors truncate it, and per-request filtering stops working.

`createContainerTelemetry` is back to the anchored/unanchored split. With
an anchor (`traceparent` option, the `request`'s header, or
`LUNORA_TRACEPARENT`) every span hangs off it and every log carries its
trace id. Without one, each span starts its own trace and logs name none.
The shard still forwards its minted anchor when the dispatch arrived with
no traceparent, so containers called through `ctx.containers` stay
anchored to the shard's trace.

The telemetry JSDoc and the observability docs now say to create the
instance per request (`{ request }`) in a server and to keep a
module-scope instance for one-shot jobs started with LUNORA_TRACEPARENT.
The codegen comment on the forwarded traceparent no longer claims it is
undefined outside a propagated dispatch, and `getCurrentTraceparent`
documents the existing alarm-vs-RPC mis-attribution of the shared
per-instance trace field (not fixed: it needs the anchor passed into
buildCtx by value).

The one-trace test is split into an anchored and an unanchored case; the
unanchored one fails against f80628f7b.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* security(container): reach exec over an RPC, not a forgeable header

The container DO let a `/__lunora/*` request through when it carried
`x-lunora-container-exec: 1`. That header was a constant, so it was only as
strong as every path that could present it:

- an app forwarding an inbound request as-is
  (`env.CONTAINER_X.get(id).fetch(request)`) forwarded an attacker's header;
- `containerFetch` is a public RPC on the stub and skipped the `fetch`
  override entirely.

The exec route is now unreachable from request content:

- `LunoraContainer.fetch` and `containerFetch` both answer 403 for any path
  touching `/__lunora/*`, whatever headers the request carries.
- `handle.exec` is delivered through a new `lunoraExec(request)` RPC, which
  only code holding the binding can call. It serves only POST
  `/__lunora/exec`, honouring a `.port(n)` handle's target-port header.
- The header survives only as an in-worker routing mark: the stub sender
  strips it and calls `lunoraExec` instead of `fetch`. Every caller `fetch`,
  including on `.port()` and pooled handles, still strips it first.

Both guards now check every successive percent-decoding of the path (up to
five rounds), so a double-encoded `/%255F%255Flunora/exec` that a decoding
proxy would turn into `/__lunora/exec` is refused too.

Tests cover: the DO refusing the route with the header set to "1", "0" and
"true", `%2F`, double encoding and a websocket upgrade; `containerFetch`
refusing it; `lunoraExec` serving only the exec route on the targeted port;
exec going over `lunoraExec` and marked caller fetches (plain, `.port()`,
pooled) over `fetch`, with no mark on the wire; the double-encoded client
path. All fail against the previous commit.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(container): send exec over RPC without an AbortSignal

`handle.exec` puts its deadline signal on the Request, and cb7ad3337 passed
that Request to `stub.lunoraExec(...)` as an RPC argument. workerd refuses
to serialize an AbortSignal ("AbortSignal serialization is not enabled"),
so every exec with a `timeoutMs` or `signal` failed on real workerd, and
the error does not match the cold-start pattern, so it was not retried.
`@lunora/agent`'s sandbox always passes `timeoutMs`. The unit double calls
`lunoraExec` in-process, which is why the Node suite passed.

- The RPC request is rebuilt from url, method, headers and the (small,
  JSON) body, with no signal.
- The deadline is enforced in the worker by racing the RPC against the
  caller's signal. That signal is passed alongside the request rather than
  read off it: a Request built from `init.signal` only follows it through a
  weak reference in undici.
- A timed-out exec is abandoned, not cancelled: the call keeps running and
  the command keeps going in the container. The runner receives
  `timeoutMs` in the body and is the only place that can stop it. The
  container docs now say this.

A workerd-project test drives `handle.exec` through a real DO RPC
(`ExecProbe`, which exposes the same `lunoraExec` as `LunoraContainer`,
which cannot boot without a container runtime): one exec with
`timeoutMs` that answers, one that times out. Both failed with the
serialization error before this change.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* security(container): persist the start({ envVars }) override per instance

The docs advised `start({ envVars: {} })` for a credential-free sandbox,
but the override lived only for the one start it was passed to:

- after the container stopped (sleepAfter, a crash, hardTimeout), the next
  `exec`/`fetch` restarted it through `startAndWaitForPorts` with the full
  declared env and the Secrets Store values;
- on an instance that was already running, upstream returns early, so the
  call succeeded while the container kept its credentials.

`LunoraContainer` now persists the override in the Durable Object's
storage and every start of the instance reads it: explicit `start()`, and
the implicit restart, on this or any later DO instance. With an override
the Secrets Store is not read. `destroy()` drops it.

A `start({ envVars })` whose env differs from the one the container is
running (or starting) with is rejected with `CONFLICT` instead of being
reported as applied; `stop()` first. The start env is now computed per
start from the declared env plus a memoised Secrets Store map, rather
than by merging resolved secrets into `envVars` once.

Tests: restart after stop on a fresh DO instance keeps the override, and
a differing start on a running instance is refused (both fail without the
change), plus same-env repeat start and destroy() restoring the declared
env. The option, secretsStore docblock, README and container docs say the
same.
* **container:** a `start({ envVars })` override now persists across
restarts until `destroy()`, and a differing `start({ envVars })` on a
running instance throws CONFLICT.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* security(container): fail closed on malformed and endless path escapes

The reserved-path guards decode a path repeatedly and refuse `/__lunora/*`
in any decoded form. Two holes remained:

- A malformed escape anywhere made `decodeURIComponent` throw for the whole
  path, and decoding stopped. `/%5F%5Flunora/exec/%ZZ` was allowed through,
  while a lenient router (Hono's `tryDecodeURI`) decodes the valid escapes
  around `%ZZ` and routes it to exec. A failed round now decodes each
  `%XX` on its own, keeping the invalid ones.
- A path still changing after the 5-round cap was treated as safe. It now
  counts as reserved.

`pathMatchesAnyDecoding` replaces `decodedPathForms` in both the client
guard and the Durable Object guard.

Also fix(do): re-pin the dispatch trace anchor with the request scope.
`getCurrentTraceparent` falls back to `currentRequestTrace`, which
`restoreRequestScope` did not restore, so a mutation queued at the replay
gate forwarded to containers the trace of whichever dispatch ran while it
waited. It is now part of `RequestScope`.

Tests (each fails without the change): the malformed-escape and
non-converging paths on the client guard and the DO; a gate-queued
mutation forwarding its own trace rather than a sibling's.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* chore(container): update the api snapshot for LunoraContainer.destroy

`LunoraContainer` now overrides `destroy()` to drop the persisted
`start({ envVars })` override.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* docs(container): say a start({ envVars }) override cannot change mid-start

`persistEnvOverride` rejects a differing override with `CONFLICT` while the
container is running AND while a start is still in flight, but the README,
the container docs and the `ContainerStartOptions.envVars` JSDoc only named
the running case. They now say the override cannot change while the
container is running or still starting.

Also restructures `touchesReservedNamespace` so Prettier and ESLint's
list-newline rule agree on its formatting (it failed `Lint (prettier)`
after ESLint's fix pass re-wrapped the call).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

### security

* **container:** exec reached only over RPC, pool-prefix reserve, anchored container traces ([#832](https://github.com/anolilab/lunora/issues/832)) ([8361d38](https://github.com/anolilab/lunora/commit/8361d38c3376be251c738a840b7433dd2b7da136))


### Dependencies

* **@lunora/container:** upgraded to 1.0.0-alpha.57
* **@lunora/do:** upgraded to 1.0.0-alpha.167

## @lunora/codegen [1.0.0-alpha.219](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.218...@lunora/codegen@1.0.0-alpha.219) (2026-09-26)

### ⚠ BREAKING CHANGES

* **codegen:** defineSchema throws for a table that is both .global()
and .ttl(). Drop .ttl() and expire those rows from a cron. Codegen now
fails on a container config key it cannot read statically instead of
omitting it, and on two containers whose names map to one binding.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* docs(values): say what $type<T>() does and does not override

The JSDoc said $type<T>() overrides "the inferred select/insert type".
It overrides Infer<> only. The runtime parser is unchanged, so codegen's
Doc_* / Insert_* / procedure-arg types keep the base kind, which is the
type a stored value is actually guaranteed to have. The example used
Id<"users">, the one case with a checked alternative (v.id), so it now
points there instead.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* style(codegen): format the imports the key-name codemod touched

The codemod that routed object-literal keys through propertyKeyName /
findObjectProperty merged names into existing import lists without a space
after the comma; ESLint's import sort then ran after Prettier and left 16
files unformatted. Prettier, then ESLint, over packages/codegen/src.

The previous fix(codegen) commit's footer left one break out: nullable
columns are now typed nullable everywhere codegen renders a type.
* **codegen:** Doc_*, Insert_* and procedure-argument types now include
`| null` for `.nullable()` columns (and the injected `.softDelete()` marker
is `number | null`). Code that reads such a column without a null check,
e.g. `doc.note.length`, no longer typechecks.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(codegen): refuse container settings codegen would misread

Four shapes still let a wrangler-relevant container setting be dropped or
read with a value the app does not run with:

- A spread typed `T | undefined` or `any` has no properties to list, so the
  opaque-spread check found no guarded key and skipped it, dropping
  `max_instances`. Keys now come from the non-nullable apparent type (every
  member of a union), and an `any` / `unknown` spread is refused outright.
- `const base = { maxInstances: 2 }; base.maxInstances = 10;` wrote 2 to
  wrangler while the container ran with 10. A const object that is assigned
  through, incremented, deleted from or `Object.assign`ed anywhere in its
  file is now refused with a located error.
- `const a: any = { ...b }; const b: any = { ...a };` overflowed the stack.
  Spread resolution tracks the literals it is inside and reports the cycle.
- `const maxInstances = 3 as const` (or `satisfies`, a type assertion or
  parentheses) failed the "static number literal" check. Type-only wrappers
  are unwrapped before reading.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(codegen): read quoted destructuring keys without their quotes

The object-literal fix left the pattern side: destructuring readers took
`getPropertyNameNode().getText()`, which keeps a string-literal key's
quotes, so `({ "ctx": c })` or `const { "storage": bucket } = ctx` read as
the property `"ctx"` / `"storage"` and the read went unseen.

A `bindingKeyName` helper in discover/ast.ts reads the key through the same
`propertyNameText` as `propertyKeyName`. It replaces all seven sites:
argument-taint, ai-tool-side-effects, feature-usage (two),
functions/internal/resolve-call and http-action-guards (two). A
feature-usage test covers both spellings and fails without the fix.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(server): hold extension tables to the table-mode rules

`defineSchema` validates only the tables it is called with, and
`mergeSchemaExtension` re-ran only the index and vector checks. A table
contributed through `.extend()` or `installPlugins` could therefore be
`.global()` together with `.ttl()`, a `v.bigint()` column or
`.dropStalePatches()` — every combination `defineSchema` refuses for an
app's own tables — and the refusal silently did not apply.

The per-table mode checks (commitOrdered, dropStalePatches, global bigint,
global ttl, memory) are grouped as `validateTableModes`, run by
`defineSchema` and again by `mergeSchemaExtension` over the merged set.
Tests cover ttl, bigint and dropStalePatches through both `.extend()` and
`installPlugins`; all fail without the merge-time call.
* **codegen:** `.extend()` / `installPlugins` now throw for an extension
table combining `.global()` with `.ttl()`, `.commitOrdered()`,
`.dropStalePatches()` or a `v.bigint()` column, or `.memory()` with a
companion index, as `defineSchema` already did for app tables.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(codegen): resolve a shorthand container setting through const aliases

`{ maxInstances: LIMIT }` resolved LIMIT to its value, but the shorthand
`{ maxInstances }` over `const maxInstances = LIMIT` stopped at the first
initializer, handed the identifier `LIMIT` to the per-key reader, and
failed the static-number check. The same applied to guarded keys inside
`rollout`.

Both forms now go through one `resolveBinding`, which follows
`const a = b` aliases (and type-only wrappers) to the value, up to 16
hops, and applies the written-through check at each const object it
passes. A test covers a shorthand `maxInstances` and a two-hop,
`as const` `rollout.gracePeriodSeconds`; it fails without the change.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* test(codegen): pin numeric object keys to their runtime spelling

`{ 0x10: … }` is the key "16" at runtime, `{ 1e3: … }` "1000", `{ 1.50: … }`
"1.5". `propertyNameText` reads a numeric key through `getLiteralText()`,
and TypeScript's scanner already stores a numeric literal's text in that
normalised form (verified for hex, binary, exponent, separator, trailing
zero and >2^53 literals against `Object.keys` of the same object), so no
code change is needed. This test keeps it that way.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

### Bug Fixes

* **codegen:** read keys, nullability and ttl as the runtime does ([#838](https://github.com/anolilab/lunora/issues/838)) ([57c54d8](https://github.com/anolilab/lunora/commit/57c54d801da44dbbed2380b6b33976a6d8e078a4))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.159
* **@lunora/agent:** upgraded to 1.0.0-alpha.140
* **@lunora/values:** upgraded to 1.0.0-alpha.52
* **@lunora/workflow:** upgraded to 1.0.0-alpha.63
* **@lunora/server:** upgraded to 1.0.0-alpha.148

## @lunora/codegen [1.0.0-alpha.218](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.217...@lunora/codegen@1.0.0-alpha.218) (2026-09-25)

### ⚠ BREAKING CHANGES

* **queue,scheduler,workflow:** retryDeclinedMessage is now async and its message needs
`ack`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(workflow): end a decline wait before the step's timeout

A step's ctx.run waits out a DISPATCH_IN_PROGRESS decline in place for up to
the claim ceiling (15 minutes). A step whose timeout is shorter than that (the
engine default is 10 minutes) had the attempt timed out under the wait, and
the abandoned wait kept re-dispatching next to the retry.

Inside ctx.runStep the wait now reads the timeout from the config the engine
hands the attempt (Cloudflare's default when it names none), stops two seconds
before it, and rethrows the decline, so the attempt is charged once, to the
decline, and the next attempt picks the wait up. A rollback is bounded the
same way by its own config. A ctx.run in a raw ctx.step.do cannot see its
step's timeout and stays bounded by the claim alone; the docs say so.

On the real Workflows engine, with a 6s step timeout and eight declines, the
unfixed wait dispatched from attempt 1 after attempt 2 had begun.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* security(queue,scheduler): authenticate a re-enqueued copy's claimed id

A push consumer derives each message's replay-dedup ids from its id. The copy
it re-enqueues on a last-delivery decline carries the replaced message's id,
and the consumer unwrapped any body with that envelope's shape. A queue body
is app data, often forwarded from outside (a webhook ingest doing
send(await request.json())), so whoever controlled a body could choose the id
its calls ran under: be answered with another live message's cached results,
pre-fill that message's dedup slots so its calls were skipped, or, through
failure attribution, get that message acked and dropped in a shared batch.
The broker-assigned id could not be forged before; the envelope made it
forgeable. The scheduler's `requeuedFrom` marker had the same hole for a job
sent to the workpool queue by hand.

A copy is now accepted only with an HMAC-SHA256 over its claimed id and
payload, keyed by the admin token the consumer already holds to dispatch
(WebCrypto, so workerd and Node alike; domain-separated per package). Any
other body, including one that copies the envelope's shape or carries a MAC
under a different key, is delivered as-is under the broker's id.

- @lunora/queue: the envelope holds the id, the body as the JSON text of its
  wire encoding (so the MAC covers exact bytes and bigint/Date/bytes survive)
  and the MAC; it is sent as JSON. A copy that would exceed the 128 KB message
  limit, or a body with no wire encoding, is not sent: the delayed retry and
  the log stay. ctx.queues send/sendBatch refuse the reserved key. A
  dead-lettered copy is readable JSON.
- @lunora/scheduler: createQueueConsumer takes `requeue: { queue, secret }`
  in place of `queue`; `requeuedFrom` is honoured only with a valid
  `requeueMac`, and both fields are stripped before a QueueDispatch sees the
  job. QueueJob no longer declares `requeuedFrom`.
- @lunora/dispatch: signRequeue / verifyRequeue; DEFAULT_DISPATCH_TIMEOUT_MS is
  exported for the workflow wait.

Re-proved on the real workerd broker with the delay patched to 1s: deliveries
1-3 declined, the signed copy delivered as attempt 1 under the original id,
body and dedup id. A forged envelope sent straight through the binding is
delivered as-is under the broker's id.
* **queue,scheduler,workflow:** createQueueConsumer's `queue` option is now
`requeue: { queue, secret }`, and QueueJob drops `requeuedFrom`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(workflow): bound a rollback's decline wait by its own timeout

The previous commit said a rollback's wait was bounded by its own config. It
was bounded by `rollbackContext.ctx.config`, and on the local Workflows engine
that is the FORWARD step's config: a step with `timeout: "1 hour"` and
`rollbackConfig: { timeout: "7 seconds" }` handed its rollback
`ctx.config.timeout === "1 hour"`. So a rollback shorter than its step still
had its wait outlive the attempt, and one longer gave up early and reported a
compensation failed that would have completed. The rollback now reads
`step.rollbackConfig` (Cloudflare's 10-minute default when unset), and a
workerd test pins what the engine hands a rollback.

A re-check can find the claim gone and run the call, which could take the
runner's whole 30s and overrun the step timeout. Under a deadline each
re-check now gets no more timeoutMs than is left, and the wait ends while at
least a second remains.

The "Uncaught (in promise)" lines the timed workerd test prints are the engine
logging each failed step attempt: a plain throw in a raw step.do with no Lunora
code on the path prints the same line.

The Node host does not enforce step timeouts; its capability note and the
workflow docs now say the bound charges an attempt there that the host would
not have ended.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(workflow): give a decline back when a late pause overran its bound

The decline wait bounded each pause by the claim ceiling and the step deadline, but a timer
can fire late. On resuming past either bound it started another dispatch anyway, with a zero
or negative timeout, instead of returning the decline. It now re-checks both bounds after the
pause and rethrows the decline when either has passed.

The Node workflow note said rollbackConfig is ignored; the adapter ignores its retries, but
@lunora/workflow reads rollbackConfig.timeout to end a rollback's decline wait.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

* fix(workflow): end a decline wait only on a real overrun, not timer jitter

The previous change rethrew a decline whenever the time left after a pause was under the
one-dispatch margin. The pause is sized to leave exactly that margin, so ordinary timer jitter
tripped it: the final re-check before a step's timeout was skipped and the attempt was spent
early. It now gives the decline back only when the pause actually ran past the claim ceiling
or the deadline.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01SSVXdbku6XCtuRVMMEDqrE

### Bug Fixes

* **queue,scheduler,workflow:** close the last-delivery and step-timeout decline edges ([#829](https://github.com/anolilab/lunora/issues/829)) ([f3caafc](https://github.com/anolilab/lunora/commit/f3caafcab18a41ad84799a40dfbc197e4fa5f5b2))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.158
* **@lunora/agent:** upgraded to 1.0.0-alpha.139
* **@lunora/platform:** upgraded to 1.0.0-alpha.39
* **@lunora/queue:** upgraded to 1.0.0-alpha.69
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.87
* **@lunora/workflow:** upgraded to 1.0.0-alpha.62
* **@lunora/do:** upgraded to 1.0.0-alpha.166
* **@lunora/server:** upgraded to 1.0.0-alpha.147
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.87

## @lunora/codegen [1.0.0-alpha.217](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.216...@lunora/codegen@1.0.0-alpha.217) (2026-09-25)


### Dependencies

* **@lunora/queue:** upgraded to 1.0.0-alpha.68

## @lunora/codegen [1.0.0-alpha.216](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.215...@lunora/codegen@1.0.0-alpha.216) (2026-09-25)

### Features

* **codegen:** add advisor.minSeverity to lunora.config ([#831](https://github.com/anolilab/lunora/issues/831)) ([4fd96c3](https://github.com/anolilab/lunora/commit/4fd96c3d76362ae95e538edd18bef385e5b7f538)), closes [#823](https://github.com/anolilab/lunora/issues/823)

## @lunora/codegen [1.0.0-alpha.215](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.214...@lunora/codegen@1.0.0-alpha.215) (2026-09-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.157
* **@lunora/agent:** upgraded to 1.0.0-alpha.138
* **@lunora/do:** upgraded to 1.0.0-alpha.165
* **@lunora/server:** upgraded to 1.0.0-alpha.146
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.86

## @lunora/codegen [1.0.0-alpha.214](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.213...@lunora/codegen@1.0.0-alpha.214) (2026-09-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.156
* **@lunora/agent:** upgraded to 1.0.0-alpha.137
* **@lunora/platform:** upgraded to 1.0.0-alpha.38
* **@lunora/queue:** upgraded to 1.0.0-alpha.67
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.86
* **@lunora/do:** upgraded to 1.0.0-alpha.164
* **@lunora/server:** upgraded to 1.0.0-alpha.145
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.85

## @lunora/codegen [1.0.0-alpha.213](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.212...@lunora/codegen@1.0.0-alpha.213) (2026-09-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.155
* **@lunora/agent:** upgraded to 1.0.0-alpha.136
* **@lunora/do:** upgraded to 1.0.0-alpha.163
* **@lunora/server:** upgraded to 1.0.0-alpha.144
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.84

## @lunora/codegen [1.0.0-alpha.212](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.211...@lunora/codegen@1.0.0-alpha.212) (2026-09-25)

### Bug Fixes

* **codegen:** emit generated data tables as JSON.parse strings ([#825](https://github.com/anolilab/lunora/issues/825)) ([a30a369](https://github.com/anolilab/lunora/commit/a30a36951b4c523c85307787960530e23946f17e)), closes [#823](https://github.com/anolilab/lunora/issues/823)

## @lunora/codegen [1.0.0-alpha.211](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.210...@lunora/codegen@1.0.0-alpha.211) (2026-09-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.154
* **@lunora/agent:** upgraded to 1.0.0-alpha.135
* **@lunora/platform:** upgraded to 1.0.0-alpha.37
* **@lunora/queue:** upgraded to 1.0.0-alpha.66
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.85
* **@lunora/do:** upgraded to 1.0.0-alpha.162
* **@lunora/server:** upgraded to 1.0.0-alpha.143
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.83

## @lunora/codegen [1.0.0-alpha.210](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.209...@lunora/codegen@1.0.0-alpha.210) (2026-09-25)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.153
* **@lunora/agent:** upgraded to 1.0.0-alpha.134
* **@lunora/platform:** upgraded to 1.0.0-alpha.36
* **@lunora/queue:** upgraded to 1.0.0-alpha.65
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.84
* **@lunora/do:** upgraded to 1.0.0-alpha.161
* **@lunora/server:** upgraded to 1.0.0-alpha.142
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.82

## @lunora/codegen [1.0.0-alpha.209](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.208...@lunora/codegen@1.0.0-alpha.209) (2026-09-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.152
* **@lunora/agent:** upgraded to 1.0.0-alpha.133
* **@lunora/queue:** upgraded to 1.0.0-alpha.64
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.83
* **@lunora/workflow:** upgraded to 1.0.0-alpha.61
* **@lunora/do:** upgraded to 1.0.0-alpha.160
* **@lunora/server:** upgraded to 1.0.0-alpha.141
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.81

## @lunora/codegen [1.0.0-alpha.208](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.207...@lunora/codegen@1.0.0-alpha.208) (2026-09-25)

### Bug Fixes

* **codegen:** erased-return advisory and expansion follow-ups ([#815](https://github.com/anolilab/lunora/issues/815)) ([a73f65a](https://github.com/anolilab/lunora/commit/a73f65ad799f8dc619d080601357f0f22cfd68c4)), closes [#810](https://github.com/anolilab/lunora/issues/810) [#811](https://github.com/anolilab/lunora/issues/811) [#811](https://github.com/anolilab/lunora/issues/811) [#811](https://github.com/anolilab/lunora/issues/811) [#781](https://github.com/anolilab/lunora/issues/781) [#810](https://github.com/anolilab/lunora/issues/810) [pre-#810](https://github.com/anolilab/pre-/issues/810)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.151
* **@lunora/agent:** upgraded to 1.0.0-alpha.132
* **@lunora/platform:** upgraded to 1.0.0-alpha.34
* **@lunora/queue:** upgraded to 1.0.0-alpha.63
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.82
* **@lunora/do:** upgraded to 1.0.0-alpha.159
* **@lunora/server:** upgraded to 1.0.0-alpha.140
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.80

## @lunora/codegen [1.0.0-alpha.207](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.206...@lunora/codegen@1.0.0-alpha.207) (2026-09-24)

### Bug Fixes

* **codegen:** expand only names the checker prints bare ([#811](https://github.com/anolilab/lunora/issues/811)) ([b887e4e](https://github.com/anolilab/lunora/commit/b887e4e9299c2d6cc9ee54779f47c8c56a2b9d88))

## @lunora/codegen [1.0.0-alpha.206](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.205...@lunora/codegen@1.0.0-alpha.206) (2026-09-24)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.150
* **@lunora/agent:** upgraded to 1.0.0-alpha.131
* **@lunora/container:** upgraded to 1.0.0-alpha.56
* **@lunora/errors:** upgraded to 1.0.0-alpha.41
* **@lunora/queue:** upgraded to 1.0.0-alpha.62
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.81
* **@lunora/values:** upgraded to 1.0.0-alpha.51
* **@lunora/workflow:** upgraded to 1.0.0-alpha.60
* **@lunora/do:** upgraded to 1.0.0-alpha.158
* **@lunora/server:** upgraded to 1.0.0-alpha.139
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.79

## @lunora/codegen [1.0.0-alpha.205](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.204...@lunora/codegen@1.0.0-alpha.205) (2026-09-24)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.149
* **@lunora/agent:** upgraded to 1.0.0-alpha.130
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.80
* **@lunora/server:** upgraded to 1.0.0-alpha.138

## @lunora/codegen [1.0.0-alpha.204](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.203...@lunora/codegen@1.0.0-alpha.204) (2026-09-24)

### ⚠ BREAKING CHANGES

* **codegen:** a schema with a table named after a `ctx.db` writer method (`aggregate`,
`count`, `findMany`, `rank`, `restore`, …) is now rejected at discovery. Such a schema was
already broken at runtime; rename the table.

### Bug Fixes

* **codegen:** reserve every ctx.db writer method as a table name ([#807](https://github.com/anolilab/lunora/issues/807)) ([e344e62](https://github.com/anolilab/lunora/commit/e344e62f7a64252e8103d336d063c08a16de982b)), closes [#805](https://github.com/anolilab/lunora/issues/805)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.148
* **@lunora/agent:** upgraded to 1.0.0-alpha.129
* **@lunora/container:** upgraded to 1.0.0-alpha.55
* **@lunora/errors:** upgraded to 1.0.0-alpha.40
* **@lunora/queue:** upgraded to 1.0.0-alpha.61
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.79
* **@lunora/values:** upgraded to 1.0.0-alpha.50
* **@lunora/workflow:** upgraded to 1.0.0-alpha.59
* **@lunora/do:** upgraded to 1.0.0-alpha.157
* **@lunora/server:** upgraded to 1.0.0-alpha.137
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.78

## @lunora/codegen [1.0.0-alpha.203](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.202...@lunora/codegen@1.0.0-alpha.203) (2026-09-23)

### ⚠ BREAKING CHANGES

* `SpanEvent` gains an optional `sampled` field; a sink that
enumerates the shape must accept it.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* fix(do): fold the ctx.db summary tally onto the dispatch root span

`instrumentDatabase: "summary"` is the default whenever a sink is configured. It
counted every `ctx.db` call on the hot path and then threw the tally away for
the commonest handler shape there is — one that reads `ctx.db` and nothing else:

- the dispatch `finally` recorded the root span only when the handler had also
  touched `ctx.trace` or `ctx.span`, so a db-only dispatch minted no span at
  all; and
- even when a root span WAS recorded, `recordDispatchRootSpan` built the
  attribute bag only inside the `collector !== undefined` branch, so the
  counters were dropped again unless the handler had opened `ctx.span`.

A non-empty tally now counts as root-span content (`hasRootSpanContent`, shared
by the dispatch and trigger gates so they cannot drift), and the attributes are
assembled whether or not a wide event exists. A dispatch that ran no queries and
recorded nothing still mints nothing, so the bounded span ring keeps its
"traces worth looking at" property.

No new export traffic: `exportWideEvent` still requires a `ctx.span` collector,
so this adds no `lunora.dispatch` log record.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* fix(container): keep an errored span when the head decision dropped its trace

The container gated span export on `parent?.sampled !== false` alone, with no
error re-check — so a failure inside a head-sampled-out trace was the one thing
that never reached the collector. That is the exact case the tail bias exists
for, and the worker and the shard both apply it.

`emitSpan` now calls `shouldExportTrace` from `shared/sampling`, the same
decision the worker's `emitRpcEvent` and the shard's dispatch `finally` take, so
there is one implementation of head-verdict-plus-tail-bias rather than three
spellings of it. The toggle comes from a new `alwaysSampleErrors` option
falling back to `LUNORA_SAMPLE_ERRORS` (`"0"` turns it off), mirroring how the
shard reads `x-lunora-sample-errors` so all three tiers default to keep.

Scoped per span, and documented as such: a container is a long-running process
with no dispatch boundary to re-decide at, so a span that already settled `ok`
before a sibling failed is not retro-exported. That matches what the worker does
with its own dispatch events.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* feat(platform): rate the telemetry surfaces that need a host primitive

No telemetry surface carried a `PlatformCapabilities` rating, so the two that
genuinely depend on platform-injected request metadata degraded silently off
Cloudflare with nothing recording that they would.

Three keys, each rated on both targets with the reasoning in its docblock:

- `edgeRequestMetadata` — `request.cf`. Both the
  `trustInboundTraceContext: "mtls"` trust signal and the OTLP placement
  resource detector read it directly, and a host that injects none turns the
  first into "never trust" and the second into "not Cloudflare".
- `hostTraceFusion` — the sink's `fuseCloudflareTraces` opt-in, the one
  telemetry surface that reaches past `ShardHost` into a provider API
  (`cloudflare:workers`' `tracing.enterSpan`).
- `logArchive` — reading the durable `ctx.log` archive back, which needs an
  Iceberg catalog over the object store and an SQL engine to query it, not just
  a bucket.

All three are advisory by nature, recorded as such in the module doc: each is
configured through a `createWorker` argument or an `ObservabilitySink` field,
neither of which codegen reads, so there is no app-side declaration to gate on.
The rest of the pipeline (`ctx.log`, `ctx.trace`, `ctx.span`, `ctx.metrics`,
traced `ctx.fetch`, W3C propagation) deliberately gets no key — it is sink
callbacks over the `fetch` global and needs no host primitive.

Where that silence actually bit, the diagnostic now lands at the only tier that
can observe it: a dropped inbound trace under a named trust signal whose
metadata bag is absent from the request warns once, naming the signal, instead
of being silenced along with the deliberate `true`/`false` answers.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* docs(observability): state what sampling covers on the batch and container paths

The sampling page claimed a trace is kept or dropped whole across every tier,
which the batch dispatch path and the container exporter did not do. Both now
do, so the page says so explicitly rather than leaving the reader to assume it:
a batch rides one verdict, and a container applies the tail bias with the one
honest limit its lack of a dispatch boundary imposes.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* feat(container): propagate the dispatch's tail-bias toggle to the container tier

A container previously learned the tail-bias verdict only from its own
`LUNORA_SAMPLE_ERRORS` env var, so it agreed with the worker and the shard
because their defaults coincided rather than because it had been told. An
operator who set `sampling.alwaysSampleErrors: false` on `createWorker` got a
container that kept exporting errored spans of dropped traces.

The verdict now travels the whole way, beside the `traceparent` it belongs
with:

- the shard reads `x-lunora-sample-errors` once into a request-scoped field and
  exposes it as `getCurrentSampleErrors()` — in the same `RequestScope` as
  `traceparent`, since re-pinning one but not the other would send a parked
  request's verdict to the container;
- codegen emits it as the fifth argument to `createContainerContext`, which
  stamps the header onto every outbound container request (`get` / `any` /
  `pool` / `.port()` / `exec`);
- `createContainerTelemetry` gains a `request` option that reads both halves off
  the inbound request, so a container handler does not have to know which header
  carries what.

Absent stays distinguishable from `"0"`: a dispatch that propagated no verdict
(an alarm, a subscription re-run, a non-Lunora caller) omits the header and
leaves the container on its own configuration, rather than being told "off".
The env fallback is kept for the case it still serves — a one-shot container
started with a fixed context and no request to read — and the precedence
(explicit option, then request, then env, then tier default) is stated once, at
the point of resolution.

The header name moves to `shared/sampling.ts`, next to the decision it belongs
to, rather than being spelled out at each of the four sites that now use it.

Internally the container client carries one `OutboundTraceContext` object
instead of threading a bare `traceparent` positional through six helpers, so a
future addition cannot be forwarded by some paths and dropped by others.
* `createContainerContext` takes a fifth `sampleErrors`
parameter. Generated code passes it; a hand-written caller that omits it keeps
the previous behaviour.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* fix(runtime): mint a span id per shard in a batched dispatch

The batch built its sub-request headers ONCE, outside the per-shard fan-out, so
`injectTraceContext` stamped a single span id into a `traceparent` that every
shard then received.

Each shard runs its own dispatch and adopts the id it is handed as that
dispatch's root (`resolveTraceAnchor` takes the inbound `parentSpanId`), then
stamps it onto its `lunora.dispatch` wide event, every `ctx.log` record, and the
parent of every `ctx.trace` child. Two shards in one batch therefore put
unrelated work on the wire under a single `(traceId, spanId)`, and a collector
resolves that inconsistently — merge, last-write, or duplicate.

The header bag is now built inside the loop with a span id minted per shard, and
each entry event parents to the span its OWN shard received rather than to the
batch root. That also groups a batch's waterfall by the hop that actually
carried each entry instead of flattening every entry under one bar.

This is the rule the per-entry ids already followed, one level up and across
processes: the comment on `entryTraceFields` describing why entries may not
share an id applies just as much to the `traceparent`, and that is the one that
mints spans in another process.

The regression test asserts uniqueness over the whole batch's id set rather than
comparing ids pairwise, across a three-shard fixture — a pairwise check written
against two shards passes while a third collides.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* docs(platform): qualify when the Node log archive fails closed

The Node `logArchive` note read as though the admin route always answers
`LOG_ARCHIVE_NOT_CONFIGURED` on this host. It does not: the route is registered
here like anywhere else, and that code is returned only while the `logArchive`
table or the R2 SQL credentials are absent. Configure both and the route stops
failing closed — it builds an R2 SQL client and queries Cloudflare's API over
the network, which is not this host serving the archive.

The rating is unchanged and still honest; what was wrong was the reason given
for it.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

### Bug Fixes

* five defects in the trace/metric export path ([#794](https://github.com/anolilab/lunora/issues/794)) ([ee1c1a7](https://github.com/anolilab/lunora/commit/ee1c1a7f15e5ee1178a9bf1f0fb8420283e7f004))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.146
* **@lunora/agent:** upgraded to 1.0.0-alpha.127
* **@lunora/container:** upgraded to 1.0.0-alpha.54
* **@lunora/platform:** upgraded to 1.0.0-alpha.33
* **@lunora/queue:** upgraded to 1.0.0-alpha.60
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.77
* **@lunora/do:** upgraded to 1.0.0-alpha.156
* **@lunora/server:** upgraded to 1.0.0-alpha.135
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.77

## @lunora/codegen [1.0.0-alpha.202](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.201...@lunora/codegen@1.0.0-alpha.202) (2026-09-23)

### Bug Fixes

* **agent:** stop sandbox tools re-running billed side effects ([#786](https://github.com/anolilab/lunora/issues/786)) ([95bd227](https://github.com/anolilab/lunora/commit/95bd2270046d700993cd6c50bf27d7840b49008a))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.126
* **@lunora/container:** upgraded to 1.0.0-alpha.53

## @lunora/codegen [1.0.0-alpha.201](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.200...@lunora/codegen@1.0.0-alpha.201) (2026-09-23)

### Bug Fixes

* **codegen:** match the spellings security lints are actually written in ([#784](https://github.com/anolilab/lunora/issues/784)) ([b286ef3](https://github.com/anolilab/lunora/commit/b286ef382549a746f82eee17bf64ce5dda7a4796))


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.125
* **@lunora/workflow:** upgraded to 1.0.0-alpha.58
* **@lunora/do:** upgraded to 1.0.0-alpha.155

## @lunora/codegen [1.0.0-alpha.200](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.199...@lunora/codegen@1.0.0-alpha.200) (2026-09-23)

### Tests

* **do:** mark the seed fixture's shard key ([#785](https://github.com/anolilab/lunora/issues/785)) ([7d928f7](https://github.com/anolilab/lunora/commit/7d928f72daf82f8a2937c3a9a2784f7eb0b7d5d9))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.145
* **@lunora/do:** upgraded to 1.0.0-alpha.154

## @lunora/codegen [1.0.0-alpha.199](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.198...@lunora/codegen@1.0.0-alpha.199) (2026-09-23)

### ⚠ BREAKING CHANGES

* **do:** `__lunora_admin__:deleteRows` and `__lunora_admin__:clearTable`
remove rows physically on a `.softDelete()` table instead of tombstoning them.

The suite missed this because the bulk harness' schema declared no
`softDeleteMode`, so the tombstone branch was never reached. It now carries a
`.softDelete()` table alongside the plain one, and the drain helper reports the
batch count — a spinning drain and a capped one report the same outcome, so the
round-trip count is what separates converged from spun.


Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

Co-authored-by: Claude Opus 5 <noreply@anthropic.com>

### Bug Fixes

* **codegen:** reach the source client, the shape thunk and hidden return types ([#781](https://github.com/anolilab/lunora/issues/781)) ([3014b0d](https://github.com/anolilab/lunora/commit/3014b0dbb9f8601d4a95d15c62ca6c1b23eef46e))
* **do:** make the admin bulk delete converge on a soft-delete table ([#782](https://github.com/anolilab/lunora/issues/782)) ([d1fcf5f](https://github.com/anolilab/lunora/commit/d1fcf5f38677945df25d001fbb3f1a8081b0b8e5))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.153

## @lunora/codegen [1.0.0-alpha.198](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.197...@lunora/codegen@1.0.0-alpha.198) (2026-09-22)

### ⚠ BREAKING CHANGES

* **do:** `ShardRunner.runInTransaction` takes an optional second
argument, and `ctx.vectors.upsert` no longer writes before the mutation commits.


Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

Co-authored-by: Claude Opus 5 <noreply@anthropic.com>

### Bug Fixes

* **do:** order post-commit write hooks by commit, and defer ctx.vectors.upsert ([#778](https://github.com/anolilab/lunora/issues/778)) ([b8b02ab](https://github.com/anolilab/lunora/commit/b8b02ab27d2d3266708dcff294230db26c811c3a))

### Documentation

* correct two claims describing APIs that do not exist ([#776](https://github.com/anolilab/lunora/issues/776)) ([e6fe8f0](https://github.com/anolilab/lunora/commit/e6fe8f0f30cc8e08812853362de7cffc91cc8cc8))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.144
* **@lunora/agent:** upgraded to 1.0.0-alpha.124
* **@lunora/do:** upgraded to 1.0.0-alpha.152
* **@lunora/server:** upgraded to 1.0.0-alpha.134
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.76

## @lunora/codegen [1.0.0-alpha.197](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.196...@lunora/codegen@1.0.0-alpha.197) (2026-09-22)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.143
* **@lunora/agent:** upgraded to 1.0.0-alpha.123
* **@lunora/do:** upgraded to 1.0.0-alpha.150
* **@lunora/server:** upgraded to 1.0.0-alpha.133
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.75

## @lunora/codegen [1.0.0-alpha.196](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.195...@lunora/codegen@1.0.0-alpha.196) (2026-09-22)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.122

## @lunora/codegen [1.0.0-alpha.195](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.194...@lunora/codegen@1.0.0-alpha.195) (2026-09-22)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.121

## @lunora/codegen [1.0.0-alpha.194](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.193...@lunora/codegen@1.0.0-alpha.194) (2026-09-22)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.120
* **@lunora/workflow:** upgraded to 1.0.0-alpha.57

## @lunora/codegen [1.0.0-alpha.193](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.192...@lunora/codegen@1.0.0-alpha.193) (2026-09-21)

### Bug Fixes

* **react-native:** omit the ambient cookie, and four local-first tier fixes ([#765](https://github.com/anolilab/lunora/issues/765)) ([dbf584c](https://github.com/anolilab/lunora/commit/dbf584cac3692d8649b5bda3689f46b0f0c36cf5))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.142
* **@lunora/do:** upgraded to 1.0.0-alpha.149

## @lunora/codegen [1.0.0-alpha.192](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.191...@lunora/codegen@1.0.0-alpha.192) (2026-09-21)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.141
* **@lunora/agent:** upgraded to 1.0.0-alpha.119
* **@lunora/workflow:** upgraded to 1.0.0-alpha.56
* **@lunora/do:** upgraded to 1.0.0-alpha.148
* **@lunora/server:** upgraded to 1.0.0-alpha.132
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.74

## @lunora/codegen [1.0.0-alpha.191](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.190...@lunora/codegen@1.0.0-alpha.191) (2026-09-19)

### Features

* **server:** authorize whisper topics with an onWhisper hook ([#755](https://github.com/anolilab/lunora/issues/755)) ([e72c1b6](https://github.com/anolilab/lunora/commit/e72c1b60d6cc82f14c8c0b892c6f92a0e3aba93c))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.140
* **@lunora/agent:** upgraded to 1.0.0-alpha.118
* **@lunora/do:** upgraded to 1.0.0-alpha.147
* **@lunora/server:** upgraded to 1.0.0-alpha.131

## @lunora/codegen [1.0.0-alpha.190](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.189...@lunora/codegen@1.0.0-alpha.190) (2026-09-19)

### Features

* **server:** drop a stale patch instead of clobbering a newer edit ([#762](https://github.com/anolilab/lunora/issues/762)) ([7641eea](https://github.com/anolilab/lunora/commit/7641eea6a4e3e4ea7588baa0ba4479f03778599f))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.139
* **@lunora/agent:** upgraded to 1.0.0-alpha.117
* **@lunora/do:** upgraded to 1.0.0-alpha.146
* **@lunora/server:** upgraded to 1.0.0-alpha.130
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.73

## @lunora/codegen [1.0.0-alpha.189](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.188...@lunora/codegen@1.0.0-alpha.189) (2026-09-13)

### ⚠ BREAKING CHANGES

* `createVectorSyncHook` no longer compensates a partial
fan-out with deletes — a partially applied write is left partial.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* fix(studio): make the SQL export replayable

The data browser's `.sql` export targeted the grid's DISPLAY columns. A shard
table physically holds `(id, _creationTime, __doc__)` and the browser lifts
every `__doc__` field to a top-level column, so the dump named columns that do
not exist: replaying `notes.sql` answers `table notes has no column named
authorId`, and had SQLite accepted it the rows would have carried no `__doc__`
at all, which every read path fails on.

`toSql` now takes the page's `sqlColumns` — already reported alongside
`columns` for exactly this reason — and, when the table carries a `__doc__`,
targets the physical columns and re-assembles the blob from the lifted fields.
The SQL console keeps the literal column-for-column dump: its grid is an
arbitrary query's result set with no table behind it.

Proved end to end rather than on the statement text: the new suite writes rows
through `ctx.db`, exports the page, replays the dump into a fresh database and
reads a row back through `readTablePage` — the call the browser itself makes.
It fails on the old emitter at the replay, not at an assertion.

Still lossy in the way the CSV and JSON exports already are: a bigint field
re-assembles as its decimal string and a `v.bytes()` field as the
`<bytes: n B>` placeholder, because the grid holds the decoded value rather
than the sort-key projection the writer stores beside it.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* chore(do): record deferAfterCommit in the api snapshot

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

### Bug Fixes

* two write-path defects — post-commit hooks and the SQL export ([#753](https://github.com/anolilab/lunora/issues/753)) ([4c2bb4a](https://github.com/anolilab/lunora/commit/4c2bb4af0b24cc988b6651f97001745799982f72))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.145

## @lunora/codegen [1.0.0-alpha.188](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.187...@lunora/codegen@1.0.0-alpha.188) (2026-09-13)

### Bug Fixes

* **codegen:** record table modifiers in the drift snapshot ([#751](https://github.com/anolilab/lunora/issues/751)) ([b8e9212](https://github.com/anolilab/lunora/commit/b8e92129ef721619405e1f4df274932fc28635a5))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.138
* **@lunora/agent:** upgraded to 1.0.0-alpha.116
* **@lunora/container:** upgraded to 1.0.0-alpha.52
* **@lunora/errors:** upgraded to 1.0.0-alpha.39
* **@lunora/queue:** upgraded to 1.0.0-alpha.59
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.76
* **@lunora/values:** upgraded to 1.0.0-alpha.49
* **@lunora/workflow:** upgraded to 1.0.0-alpha.55
* **@lunora/do:** upgraded to 1.0.0-alpha.144
* **@lunora/server:** upgraded to 1.0.0-alpha.129
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.72

## @lunora/codegen [1.0.0-alpha.187](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.186...@lunora/codegen@1.0.0-alpha.187) (2026-09-13)

### Bug Fixes

* close template, CLI and reference drift ([#750](https://github.com/anolilab/lunora/issues/750)) ([a5188b5](https://github.com/anolilab/lunora/commit/a5188b5927b5e9233dab40c9521a62ca332c38cf))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.137
* **@lunora/agent:** upgraded to 1.0.0-alpha.115
* **@lunora/container:** upgraded to 1.0.0-alpha.51
* **@lunora/errors:** upgraded to 1.0.0-alpha.38
* **@lunora/queue:** upgraded to 1.0.0-alpha.58
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.75
* **@lunora/values:** upgraded to 1.0.0-alpha.48
* **@lunora/workflow:** upgraded to 1.0.0-alpha.54
* **@lunora/do:** upgraded to 1.0.0-alpha.143
* **@lunora/server:** upgraded to 1.0.0-alpha.128
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.71

## @lunora/codegen [1.0.0-alpha.186](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.185...@lunora/codegen@1.0.0-alpha.186) (2026-09-13)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.136
* **@lunora/agent:** upgraded to 1.0.0-alpha.114
* **@lunora/container:** upgraded to 1.0.0-alpha.50
* **@lunora/errors:** upgraded to 1.0.0-alpha.37
* **@lunora/queue:** upgraded to 1.0.0-alpha.57
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.74
* **@lunora/values:** upgraded to 1.0.0-alpha.47
* **@lunora/workflow:** upgraded to 1.0.0-alpha.53
* **@lunora/do:** upgraded to 1.0.0-alpha.142
* **@lunora/server:** upgraded to 1.0.0-alpha.127
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.70

## @lunora/codegen [1.0.0-alpha.185](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.184...@lunora/codegen@1.0.0-alpha.185) (2026-09-12)

### ⚠ BREAKING CHANGES

* `replace()` no longer re-stamps `_creationTime`. The sql-store test
"replace() mints clock() and ignores a forged document _creationTime" pinned the old
contract and is rewritten to pin preservation — that flip is deliberate, not incidental.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* fix(shard-engine): refuse a unique index over duplicate rows

Adding a `unique: true` index classified as `severity: "safe", remediation: "none"`, so
the deploy gate waved it through. `runShardMigrations` then ran `CREATE UNIQUE INDEX`,
which throws on existing duplicates — from inside the cold-start pass, where
`ensureMigrated()` leaves `migrated` false. Every later dispatch re-ran the pass and
re-threw, so the shard never opened, and the de-dup `defineMigration` that would clear it
could not run either: `runShardDataMigration` calls `ensureMigrated()` first.

Two changes, because the gate and the runtime each need to hold on their own:

- `diffIndexes` classifies an added unique index as breaking with a backfill remedy, the
  same as an added `.unique()` column already was. A non-unique index stays safe.
- Both producers of a unique index (a declared `unique: true` index, a `.unique()` column)
  now route through one create helper that runs the existing
  `GROUP BY … HAVING COUNT(*) > 1` probe first, so an unmigratable schema fails as a
  diagnostic naming the table and the remedy rather than as a wedged shard. The probe runs
  only when the index is not already held, so a cold start costs nothing extra.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* fix(shard-engine): make a paused data migration resumable again

Three ways the per-shard runner broke its own "each row is visited exactly once …
survives a failure" promise.

A resume cursor persisted under the `~3` prefix was refused forever. `restampResumeCursor`
only re-stamped `~2`, while `CURSOR_PREFIX` has since reached `~4`, so a migration paused
on a `~3` build threw `invalid cursor` on resume and the catch re-persisted `failed` with
the same doomed cursor. It now re-stamps every prior prefix. The claim that this is safe
was re-verified against both bumps: the runner mints from the fixed
`MIGRATION_ORDER_KEYS`, which held the same value at each, so the payload is
`[_creationTime, _id]` under `~2`, `~3` and `~4` alike.

A throw AFTER the row's write had committed re-applied a non-idempotent transform on
resume. `replace` commits its guarded UPDATE and only then awaits its after-update
triggers and `onWrite`, so a throw out of it is not proof the write failed — but the
cursor advanced only on a clean return, leaving it behind a row that was already
rewritten. The row is now counted and the cursor advanced from inside the call, the moment
the write is known to have landed; the error path reads the row back to tell a committed
write from one that never happened, so a genuinely failed row is still re-visited.

Soft-deleted rows were never visited at all: the page read passed no `includeDeleted`, so
`softDeleteScope` filtered tombstones out, the run recorded `completed`, and `restore(id)`
then handed the application a pre-migration document. `countLegacyRows` counts tombstones
(it is raw SQL) and so never reached zero for the same reason.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

### Bug Fixes

* five data-correctness defects on the write and migration paths ([#745](https://github.com/anolilab/lunora/issues/745)) ([0ac0181](https://github.com/anolilab/lunora/commit/0ac0181f730feaa9ec1a94a17ddb0477118bbf55))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.135
* **@lunora/agent:** upgraded to 1.0.0-alpha.113
* **@lunora/do:** upgraded to 1.0.0-alpha.141
* **@lunora/server:** upgraded to 1.0.0-alpha.126
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.69

## @lunora/codegen [1.0.0-alpha.184](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.183...@lunora/codegen@1.0.0-alpha.184) (2026-09-12)

### ⚠ BREAKING CHANGES

* **server:** `withDeferredSchedules` takes an optional second argument, the
outbox the generated shard supplies; the emitted `buildCtx` passes it and
`ShardDO` gains `scheduleOutbox`, `scheduleOutboxScheduler` and
`pollScheduleOutbox`. Regenerate `_generated` after upgrading.


Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

Co-authored-by: Claude Opus 5 <noreply@anthropic.com>

### Bug Fixes

* **server:** hold deferred schedules in a durable outbox ([#735](https://github.com/anolilab/lunora/issues/735)) ([40482b9](https://github.com/anolilab/lunora/commit/40482b92278b956c39e5b148c6a1ea61f89f7b87))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.134
* **@lunora/agent:** upgraded to 1.0.0-alpha.112
* **@lunora/platform:** upgraded to 1.0.0-alpha.32
* **@lunora/queue:** upgraded to 1.0.0-alpha.56
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.73
* **@lunora/do:** upgraded to 1.0.0-alpha.140
* **@lunora/server:** upgraded to 1.0.0-alpha.125
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.68

## @lunora/codegen [1.0.0-alpha.183](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.182...@lunora/codegen@1.0.0-alpha.183) (2026-09-12)

### ⚠ BREAKING CHANGES

* **do:** `ShardDO`'s protected `isQueryFunction` is renamed to `isCacheableQuery`, and
`QueryReadScope` gains a required `markIpRead` member. A hand-written subclass overriding the
former, or constructing the latter, must be updated; generated shards are regenerated.


Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

Co-authored-by: Claude Opus 5 <noreply@anthropic.com>

### Bug Fixes

* **codegen,advisor:** drop the OCC-retry claim from advisories ([#710](https://github.com/anolilab/lunora/issues/710)) ([e5b7734](https://github.com/anolilab/lunora/commit/e5b77343804dc5e0683233bb9547ad5ba4ed3624))
* **do:** key the reactive cache on the whole caller ([#714](https://github.com/anolilab/lunora/issues/714)) ([0bbf506](https://github.com/anolilab/lunora/commit/0bbf506c1982cd58aa2aafc4f7c6be79c4c44efb))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.133
* **@lunora/do:** upgraded to 1.0.0-alpha.139

## @lunora/codegen [1.0.0-alpha.182](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.181...@lunora/codegen@1.0.0-alpha.182) (2026-09-12)

### ⚠ BREAKING CHANGES

* **studio,codegen:** `ColumnMeta` (`@lunora/shard-engine`, mirrored in `@lunora/studio`) gains
an optional `onDelete`, and the generated shard's `tableColumns` signature widens with it.
Regenerate with `lunora codegen`.


Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

Co-authored-by: Claude Opus 5 <noreply@anthropic.com>

### Bug Fixes

* **studio,codegen:** confirm only what a delete measured ([#728](https://github.com/anolilab/lunora/issues/728)) ([da7be59](https://github.com/anolilab/lunora/commit/da7be59f282403363115b82ae0937c18fb84034d))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.132
* **@lunora/agent:** upgraded to 1.0.0-alpha.111
* **@lunora/platform:** upgraded to 1.0.0-alpha.31
* **@lunora/queue:** upgraded to 1.0.0-alpha.55
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.72
* **@lunora/do:** upgraded to 1.0.0-alpha.138
* **@lunora/server:** upgraded to 1.0.0-alpha.124
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.66

## @lunora/codegen [1.0.0-alpha.181](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.180...@lunora/codegen@1.0.0-alpha.181) (2026-09-12)

### ⚠ BREAKING CHANGES

* **do,codegen:** `ctx.ip` inside a subscription, stream, shape predicate, or connect/disconnect
hook now reports the subscribing socket's own IP instead of `undefined` (seed) or the concurrent
writer's IP (refresh). `withRequestIdentity` takes a fourth `ip` argument, and
`LifecycleDispatchInfo` requires an `ip` member. Relayed shape seeds carry no IP over the relay
wire, so `ctx.ip` there is `undefined` rather than a stranger's — the fail-closed direction.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

* fix(do,codegen): close two ip gaps found in review

Two real holes the first pass left, plus the code-judo that stops the next field from
repeating the whole exercise.

The admin plane could not offer the IP its comment claimed. The admin branch of `fetch`
answers at `preDispatchAnswer`, before `beginDispatch`, so `x-lunora-client-ip` is never read
there — and `withAdminRequestScope` did not list `currentRequestIp` among the fields it resets.
So `handleRunAs` read either nothing or a concurrently-parked `/rpc`'s address, and a forged
dispatch ran under a stranger's IP. The admin scope now clears it, `RequestScope` carries it so
the `/rpc` tail re-pins its own after every await, and `handleRunAs` passes `undefined` — the
only honest answer on that path.

The relay multicast uniformity probe did not model `ip`. `probeShapeRelayUniform` decides
whether a shape may be cohort-multicast by resolving it under three identities and requiring
agreement; all three left `ip` undefined. `ctx.ip` was never populated inside `resolveShape`
before, so nothing could key on it — making it a real per-subscriber value for the first time
turned that into a live gap: an ip-keyed `where` read uniform and every socket in the cohort
got the membership computed for nobody's address, while the non-relay path resolved per socket.
The two populated probes now carry distinct addresses.

Code-judo, all of it aimed at the same failure mode:

- `buildCtx` resolves the caller ONCE on one discriminant instead of three parallel ternaries —
  the exact shape that let `ip` be the one field still reading the shared state. The untracked
  `runQuery` sub-context forwards that resolved value instead of rebuilding the triple.
- The emitted signatures name `SubscriptionIdentity` rather than restating it inline six times.
  Method parameters are bivariant, so an inline copy missing a member compiles clean against
  the base — naming the type is what makes `tsc` the enforcer.
- `LifecycleDispatchInfo` extends `SubscriptionIdentity`, so `lifecycleInfo` goes through the
  shared `socketIdentity` helper like the other six sites instead of assembling it by hand.

Also: the emitted `readGlobalShapeRows` names the two identity members it puts on the global
request instead of spreading the whole context, matching the dispatch path — `globalShapeReadKey`
keys on those two, and equal keys must mean equal rows. The `SocketAttachment.ip` docblock no
longer claims a relayed shape `where` among the paths it reaches, and states the limitation.
* **do,codegen:** `withAdminRequestScope` clears `currentRequestIp`, so `ctx.ip` inside a
`runAs` dispatch is `undefined` rather than a borrowed address. `LifecycleDispatchInfo` now
extends `SubscriptionIdentity` (its three caller members are optional, not required).
`globalShapeReadKey` takes a `SubscriptionIdentity`.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012fk2r14izBDQteWpxDZ2jz

### Bug Fixes

* **do,codegen:** thread the socket's own ip into ctx ([#702](https://github.com/anolilab/lunora/issues/702)) ([6fae2b3](https://github.com/anolilab/lunora/commit/6fae2b3b457d54bb09a8338f30fdb11b7c571f13))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.131
* **@lunora/agent:** upgraded to 1.0.0-alpha.110
* **@lunora/do:** upgraded to 1.0.0-alpha.137
* **@lunora/server:** upgraded to 1.0.0-alpha.123
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.65

## @lunora/codegen [1.0.0-alpha.180](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.179...@lunora/codegen@1.0.0-alpha.180) (2026-09-12)

### Bug Fixes

* **codegen:** clear auth advisory on signed webhooks ([#697](https://github.com/anolilab/lunora/issues/697)) ([ab14072](https://github.com/anolilab/lunora/commit/ab140721c483a0560f53de7d7d98eebaeb447f84))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.130

## @lunora/codegen [1.0.0-alpha.179](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.178...@lunora/codegen@1.0.0-alpha.179) (2026-09-12)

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

### Bug Fixes

* **server,codegen:** keep deferred deletes off a rolled-back span ([#718](https://github.com/anolilab/lunora/issues/718)) ([9cea51e](https://github.com/anolilab/lunora/commit/9cea51e088d4bf7a08d3b027d04ef2d6c569ee77))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.128
* **@lunora/agent:** upgraded to 1.0.0-alpha.108
* **@lunora/container:** upgraded to 1.0.0-alpha.49
* **@lunora/errors:** upgraded to 1.0.0-alpha.36
* **@lunora/platform:** upgraded to 1.0.0-alpha.30
* **@lunora/queue:** upgraded to 1.0.0-alpha.54
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.71
* **@lunora/values:** upgraded to 1.0.0-alpha.45
* **@lunora/workflow:** upgraded to 1.0.0-alpha.51
* **@lunora/do:** upgraded to 1.0.0-alpha.136
* **@lunora/server:** upgraded to 1.0.0-alpha.121
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.64

## @lunora/codegen [1.0.0-alpha.178](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.177...@lunora/codegen@1.0.0-alpha.178) (2026-09-12)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.127
* **@lunora/agent:** upgraded to 1.0.0-alpha.107
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.70
* **@lunora/do:** upgraded to 1.0.0-alpha.135
* **@lunora/server:** upgraded to 1.0.0-alpha.120

## @lunora/codegen [1.0.0-alpha.177](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.176...@lunora/codegen@1.0.0-alpha.177) (2026-09-11)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.126
* **@lunora/agent:** upgraded to 1.0.0-alpha.106
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.69
* **@lunora/do:** upgraded to 1.0.0-alpha.134
* **@lunora/server:** upgraded to 1.0.0-alpha.119

## @lunora/codegen [1.0.0-alpha.176](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.175...@lunora/codegen@1.0.0-alpha.176) (2026-09-11)

### Bug Fixes

* **codegen:** emit v.any() args as optional keys ([#693](https://github.com/anolilab/lunora/issues/693)) ([cb2e4ca](https://github.com/anolilab/lunora/commit/cb2e4ca895ee4ac4bc2d510ff8cf53f5d5345839))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.125
* **@lunora/agent:** upgraded to 1.0.0-alpha.105
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.68
* **@lunora/values:** upgraded to 1.0.0-alpha.44
* **@lunora/workflow:** upgraded to 1.0.0-alpha.50
* **@lunora/do:** upgraded to 1.0.0-alpha.133
* **@lunora/server:** upgraded to 1.0.0-alpha.118

## @lunora/codegen [1.0.0-alpha.175](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.174...@lunora/codegen@1.0.0-alpha.175) (2026-09-10)

### Features

* **d1,codegen:** record what every D1 query actually scanned ([#680](https://github.com/anolilab/lunora/issues/680)) ([7d5340a](https://github.com/anolilab/lunora/commit/7d5340a216341a03feebc6724b0f2fec33b845f9))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.124
* **@lunora/agent:** upgraded to 1.0.0-alpha.104
* **@lunora/platform:** upgraded to 1.0.0-alpha.29
* **@lunora/queue:** upgraded to 1.0.0-alpha.53
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.67
* **@lunora/do:** upgraded to 1.0.0-alpha.132
* **@lunora/server:** upgraded to 1.0.0-alpha.117
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.63

## @lunora/codegen [1.0.0-alpha.174](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.173...@lunora/codegen@1.0.0-alpha.174) (2026-09-10)

### Bug Fixes

* **config,cli,vite:** close the fail-open holes in the entry export check ([#677](https://github.com/anolilab/lunora/issues/677)) ([ccec4b7](https://github.com/anolilab/lunora/commit/ccec4b732fed0c208be896c12ce5fede0203320c)), closes [#653](https://github.com/anolilab/lunora/issues/653) [#652](https://github.com/anolilab/lunora/issues/652) [#678](https://github.com/anolilab/lunora/issues/678)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.123
* **@lunora/agent:** upgraded to 1.0.0-alpha.103
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.66
* **@lunora/do:** upgraded to 1.0.0-alpha.131
* **@lunora/server:** upgraded to 1.0.0-alpha.116

## @lunora/codegen [1.0.0-alpha.173](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.172...@lunora/codegen@1.0.0-alpha.173) (2026-09-08)

### Bug Fixes

* **codegen:** report when the procedure type check cannot run ([#676](https://github.com/anolilab/lunora/issues/676)) ([6bce184](https://github.com/anolilab/lunora/commit/6bce1840182be677f190e13fc5d95b88d42a25c4))
* **config,cli,nuxt:** decide build-time gates on code, not on comments ([#675](https://github.com/anolilab/lunora/issues/675)) ([394954b](https://github.com/anolilab/lunora/commit/394954b4191d89e57c2175c014911a226bae9201))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.122
* **@lunora/agent:** upgraded to 1.0.0-alpha.102
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.65
* **@lunora/do:** upgraded to 1.0.0-alpha.130
* **@lunora/server:** upgraded to 1.0.0-alpha.115

## @lunora/codegen [1.0.0-alpha.172](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.171...@lunora/codegen@1.0.0-alpha.172) (2026-09-08)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.121
* **@lunora/agent:** upgraded to 1.0.0-alpha.101
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.64
* **@lunora/do:** upgraded to 1.0.0-alpha.129
* **@lunora/server:** upgraded to 1.0.0-alpha.114

## @lunora/codegen [1.0.0-alpha.171](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.170...@lunora/codegen@1.0.0-alpha.171) (2026-09-08)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.120
* **@lunora/agent:** upgraded to 1.0.0-alpha.100
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.63
* **@lunora/do:** upgraded to 1.0.0-alpha.128
* **@lunora/server:** upgraded to 1.0.0-alpha.113

## @lunora/codegen [1.0.0-alpha.170](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.169...@lunora/codegen@1.0.0-alpha.170) (2026-09-08)

### Bug Fixes

* the five alpha.238 field reports — auth inserts, invite-only, .vectors(), findUnique ([#671](https://github.com/anolilab/lunora/issues/671)) ([34677ef](https://github.com/anolilab/lunora/commit/34677ef5661a487340319de66bd37feaa73e7d71))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.119
* **@lunora/agent:** upgraded to 1.0.0-alpha.99
* **@lunora/platform:** upgraded to 1.0.0-alpha.28
* **@lunora/queue:** upgraded to 1.0.0-alpha.52
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.62
* **@lunora/do:** upgraded to 1.0.0-alpha.127
* **@lunora/server:** upgraded to 1.0.0-alpha.112
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.62

## @lunora/codegen [1.0.0-alpha.169](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.168...@lunora/codegen@1.0.0-alpha.169) (2026-09-08)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.118
* **@lunora/agent:** upgraded to 1.0.0-alpha.98
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.61
* **@lunora/do:** upgraded to 1.0.0-alpha.126
* **@lunora/server:** upgraded to 1.0.0-alpha.111

## @lunora/codegen [1.0.0-alpha.168](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.167...@lunora/codegen@1.0.0-alpha.168) (2026-09-08)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.117
* **@lunora/agent:** upgraded to 1.0.0-alpha.97
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.60
* **@lunora/do:** upgraded to 1.0.0-alpha.125
* **@lunora/server:** upgraded to 1.0.0-alpha.110

## @lunora/codegen [1.0.0-alpha.167](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.166...@lunora/codegen@1.0.0-alpha.167) (2026-09-07)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.116
* **@lunora/agent:** upgraded to 1.0.0-alpha.96
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.59
* **@lunora/do:** upgraded to 1.0.0-alpha.124
* **@lunora/server:** upgraded to 1.0.0-alpha.109

## @lunora/codegen [1.0.0-alpha.166](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.165...@lunora/codegen@1.0.0-alpha.166) (2026-09-07)

### Bug Fixes

* **codegen:** resolve a spread in an args or column map instead of dropping its fields ([#654](https://github.com/anolilab/lunora/issues/654)) ([6c23d4f](https://github.com/anolilab/lunora/commit/6c23d4f592bb5960b2b1d98442a7ac05b663c998))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.123
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.61

## @lunora/codegen [1.0.0-alpha.165](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.164...@lunora/codegen@1.0.0-alpha.165) (2026-09-07)

### Bug Fixes

* **do,shard-engine,runtime,client:** repair four core-path defects ([#649](https://github.com/anolilab/lunora/issues/649)) ([6fb9990](https://github.com/anolilab/lunora/commit/6fb99906617ed2811020d5d2ddeda16b312f8e03))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.115
* **@lunora/agent:** upgraded to 1.0.0-alpha.95
* **@lunora/container:** upgraded to 1.0.0-alpha.48
* **@lunora/errors:** upgraded to 1.0.0-alpha.35
* **@lunora/queue:** upgraded to 1.0.0-alpha.51
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.58
* **@lunora/values:** upgraded to 1.0.0-alpha.43
* **@lunora/workflow:** upgraded to 1.0.0-alpha.49
* **@lunora/do:** upgraded to 1.0.0-alpha.122
* **@lunora/server:** upgraded to 1.0.0-alpha.108
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.60

## @lunora/codegen [1.0.0-alpha.164](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.163...@lunora/codegen@1.0.0-alpha.164) (2026-09-06)

### Features

* **codegen:** discover the crons configured on createWorker ([#636](https://github.com/anolilab/lunora/issues/636)) ([218342f](https://github.com/anolilab/lunora/commit/218342f8e612b6852f9f918abb78f7a0c7fc7273))

## @lunora/codegen [1.0.0-alpha.163](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.162...@lunora/codegen@1.0.0-alpha.163) (2026-09-06)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.94
* **@lunora/workflow:** upgraded to 1.0.0-alpha.48

## @lunora/codegen [1.0.0-alpha.162](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.161...@lunora/codegen@1.0.0-alpha.162) (2026-09-06)

### Bug Fixes

* **dispatch:** repair alpha — double-encoded queue args, stale originUrl, envelope mocks ([#643](https://github.com/anolilab/lunora/issues/643)) ([172a34c](https://github.com/anolilab/lunora/commit/172a34c6c3baa9d1c98949234d4f2cb0a54def2a))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.114
* **@lunora/agent:** upgraded to 1.0.0-alpha.93
* **@lunora/queue:** upgraded to 1.0.0-alpha.50
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.57
* **@lunora/server:** upgraded to 1.0.0-alpha.107

## @lunora/codegen [1.0.0-alpha.161](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.160...@lunora/codegen@1.0.0-alpha.161) (2026-09-06)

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
* **@lunora/agent:** upgraded to 1.0.0-alpha.92
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.56
* **@lunora/server:** upgraded to 1.0.0-alpha.106

## @lunora/codegen [1.0.0-alpha.160](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.159...@lunora/codegen@1.0.0-alpha.160) (2026-09-06)

### ⚠ BREAKING CHANGES

* **storage,bindings:** the key and metadata guards raise `BAD_REQUEST` instead of
`INTERNAL`. `INTERNAL` is a redacting code — `toErrorBody` swaps the
message for "Internal error" and answers 500 — so keeping it would have
reproduced the very opaque failure these guards exist to replace. They
describe caller input, same as the `assertOneExpirationForm` sibling that
already used `BAD_REQUEST`.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(storage): resolve buckets by own property, not prototype lookup

Both bucket maps are plain object literals looked up with a bare index and
a truthiness/`??` guard, so a prototype key resolved to an inherited
`Object.prototype` member and the guard never engaged.

`ctx.storage.bucket("constructor")` returned `{ ...Function, bucket,
bucketName: "constructor" }` — an empty spread with no methods, carrying a
`bucketName` tag `storageRules` would go on to match rules against, instead
of the intended `no bucket registered for "constructor"` error. In the
codegen-emitted `pick`, `?bucket=constructor` on the admin storage routes
threw `s.delete is not a function` (a 500) rather than falling back to the
default bucket the way any other unregistered name does.

Guard both with `Object.hasOwn`, matching the three places that already do
(`create-vectors`, `kv-introspector`, `create-admin-introspector`).
Regenerates the two example `_generated` trees and the golden fixture.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ
* **codegen,scripts:** the studio's Vectors page is now gated on the schema declaring a
vector index. An app that depended on `@lunora/bindings` without a `.vectorize()`
column or `defineVectorIndex(...)` loses the nav entry — which only ever rendered
an error.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(scripts): match the entry-forwarding gate on shape, not on one binding name

The gate keyed its precondition on the literal `app.fetch(`, so it saw 2 of the
14 hand-built worker entries in this repo and skipped the other 12 — every one
of which binds the composed worker to `worker`, several building it lazily
inside `fetch`. A gate that runs on 14% of its subjects reports green for the
same reason an empty one does.

Take the delegate's name from the `<name>.fetch(` call inside the default-export
object instead of assuming it, and scope an offence to the handlers the app
actually declares (a `lunora/crons.ts`, a `defineQueue`, an `.onEmail(`). That
is the failure this exists to catch: the trigger is provisioned from the same
discovery and then fires into nothing. An entry that omits a handler its app
never composes is not yet broken, and the check trips the moment the
declaration appears.

Verified against six trees: the two currently-conforming entries and an
`export default app` still pass; blog with its `scheduled` forward removed, and
the expo template the day a `crons.ts` lands, both fail. The named ceiling is a
forward written as an expression rather than off the binding — reported as a
drop, erring toward refusal.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(blog): wire the vector introspector into the hand-built worker

The Vectors tab fix landed in `defineApp()`'s emitter, but `examples/blog` does
not use `defineApp()` — it builds its worker with a bare `createWorker(...)` and
references `_generated/app` nowhere. It is also the only app in the repo that
declares a vector index (`posts_search`, via `.vectorize("body", …)`), so the one
in-repo app that exercises the bug was the one the fix did not reach: the studio
still showed a Vectors tab whose endpoints answered `VECTORS_NOT_CONFIGURED`.

Pass `vectorIntrospector` alongside the `vectors` map already handed to
`createShardDO`, reusing the same binding. This is what the generated
`_generated/vectors.ts` docblock already told the worker to do — Vectorize
cannot enumerate indexes at runtime, so the static registry is the only thing
that can answer the browser.

Verified with `tsc --noEmit` for the example (examples carry no eslint config;
`lint:types` is their gate).

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* test(scripts): strip comments before the entry-forwarding text match

The check is a substring match, so an entry that merely mentioned `app.queue`
in prose satisfied it without forwarding anything. Strip block and line comments
from the source first.

Verified: an entry whose only mention of `worker.scheduled` is in a comment now
fails, while the real forwarding form and `export default app` still pass.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(codegen,scripts): close the two gaps review found in the vectors gate

**A declared-but-unbound vector index still reached the studio as a 400.** The
emitted introspector is gated on `this.shardExtras.vectors`, while the studio's
Vectors flag is the schema's index count — so an app that declares an index and
never chains `.vectors(...)` gets the tab, a `VECTORS_NOT_CONFIGURED` on every
request, and a `ctx.vectors` that is the throwing stub. It is already broken in
that state, just later and less legibly.

`build()` can see the omission, because `.vectors(...)` is a builder call rather
than an `env` probe — so it now refuses there with the binding it wants, the
same shape `.auth()` uses for its own misconfigurations. This deliberately does
NOT move the flag into `studioFeatures()`: those are codegen-owned, and folding
a runtime probe into them would make their drift guard meaningless
(`shard-do.ts` states that rule; `handleAiAvailable` is the separate-endpoint
precedent).

**The entry-forwarding gate skipped identifier-backed default exports.** It
required a literal `export default {`, so `const entry = { … }; export default
entry;` — the same defect in different syntax — was exempt. The identifier is
now resolved, and treated as hand-built only when the file binds it to an object
literal; one bound to `defineApp(…).build()` or imported stays exempt.

Verified against nine trees, including both new shapes: an identifier-backed
entry that drops `scheduled` fails, and `const app = defineApp().build(); export
default app;` passes.

New `emit-app-vectors.test.ts` covers all three states. Writing it caught that
`emitApp` normalises `hasVectors` to `hasVectors && vectorIndexCount > 0` — the
same conjunction the nav flag reads — so a test setting only the boolean asserts
against an emitter that emitted nothing.

1700 codegen tests pass; `check-generated-files.mjs` clean after regenerating
`examples/blog`.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ
* **observability,agent:** `SpanHandle.spanContext()` returns `SpanContextIds`
(`sampled` alongside the ids); `ctx.trace` accepts an optional fourth
`SpanIdentity` argument; `WorkerOptions.queue` receives a fourth `TriggerTrace`
argument, and codegen emits it.

The gates that hid all of this are rewritten to go through the real path: the
bridge suite drives the real span factory instead of a fake that echoed back
whatever id it was handed, and the agent suites drive `generateText`/`streamText`
against a mock model instead of invoking the telemetry hooks by hand.

Not fixed, deliberately: a `ctx.fetch` span still parents to the dispatch rather
than an enclosing `ctx.trace` (no ambient span stack in the DO profile) — the
docblock now says so instead of implying otherwise. The Sentry and Braintrust
model-call spans still end at time-to-first-byte on a streamed turn, because
their host span must wrap `execute()` to establish the parent context; both
docblocks now state it and point at the OTLP bridge.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* chore(api): accept the span-identity and trigger-trace surface

The bridge now records under the id it publishes (SpanIdentity), SpanHandle
reports the propagated sampled bit (SpanContextIds), and a queue consumer accepts
the trigger's trace (TriggerTrace).

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(agent): close every telemetry bridge at the real end of a call

The Sentry and Braintrust bridges wrapped `execute()`, which on a streamed turn
resolves the instant `doStream` hands the stream back. Both reported every
streamed generation as a ~1 ms, zero-token, always-OK call, and a stream that
died mid-way never reached a span at all.

Both now open the host span around `execute()` — still what parents the
provider's own work — but keep it open past it. Sentry uses `startSpanManual`
(present on every SDK built on `@sentry/core`, verified against 10.55.0) and ends
the span from the terminal event; Braintrust parks its `traced` callback on a
gate the terminal event releases, so the caller still gets `execute()`'s value
immediately while the span covers the whole generation. Usage is read off the
SDK's normalized end event, where a LanguageModelV4 provider's nested
`{ inputTokens: { total } }` has already been flattened.

The lifecycle all three share moves to `telemetry/in-flight-calls.ts`, and with
it two fixes:

- Aborts and errors now close the call they NAME. Every ai@7 terminal event
  carries the model call's `callId`, `onAbort` and `onError` included, but the
  close was indiscriminate — and a bridge built at module scope, which is the
  documented `defineAgent({ telemetry: { integrations: [...] } })` shape, shares
  one map across every concurrent run in the isolate. One run's barge-in
  reported a sibling's live generation as aborted and swallowed its real span.
- A stream that rejects outright dispatches no telemetry callback at all, so
  its entry was never removed and pinned the call's prompt for the life of the
  integration. Entries older than ten minutes are now swept on the next open.
  The contradictory claim that the map "cannot grow" is gone.

A throwing integration also no longer fails the user's tool. `traceToolExecution`
runs inside the tool's durable `step.do`, so a host SDK throwing in `executeTool`
made the step retry a tool that had already run, or report a successful one as
failed — against that function's own promise that telemetry is never flow
control. The tool's real outcome is recorded as it happens and always wins.

`SpanIdentity`'s two ids become required: the sole caller always passes both, and
`identity?:` already expresses "no adapter involved", so a partial object
type-checked and meant nothing.

The `version_metadata` object unwrap in `readerFromRecord` is keyed to
`CF_VERSION_METADATA` alone. Applied to any object-valued binding it would export
the internal `.id` of whatever a future probed key named as a resource attribute.

Every model-call test now drives the real SDK through `generateText`/`streamText`
rather than invoking the hooks by hand, which is what hid the streaming defect:
called directly, `execute()` resolves with a finished result and the span looks
perfect. Each new assertion was confirmed to fail against the pre-fix behaviour.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* fix(agent): release swept calls and stop the wrapper deciding tool outcomes

Two findings from review, both real.

**The abandoned-call sweep dropped the record but stranded the resource.** A
swept entry was deleted without `onClose`, which is right — a span ending at
"whenever the next call started" is worse than none. But two bridges carry
something live in the host SDK: Sentry's `startSpanManual` span ends only when
someone ends it, and Braintrust's `traced` callback is parked on a gate the
terminal event releases. Dropping those entries left the span open and the
callback parked for the life of the isolate — the same leak the sweep exists to
prevent, one level down.

`createInFlightCalls` takes an `onEvict`, and each bridge releases its own
resource there without emitting anything. Both new tests fail without it
("expected undefined to be defined"). Writing the Braintrust one showed the
abandonment has to be modelled precisely: with an `execute()` that never
settles, the callback parks on `execute()` rather than on the gate, and nothing
can release it. The real shape is a stream handed back at first byte that then
dies — `execute()` resolves, the callback parks on the gate.

**A telemetry wrapper could decide a durable tool outcome.** The ai@7 contract
hands `executeTool` the tool's `execute` and trusts what it returns. This file
guarded a wrapper THROW, but not a wrapper that skips `execute` entirely or
returns a value of its own — so an integration could record a tool that never
ran, or replace its result, inside the durable `step.do`. That contradicts the
function's own promise that telemetry is never flow control.

The wrapper's return value and its rejection are now both discarded, and the
outcome is read from one memoized promise. Memoized rather than re-run: a
wrapper that starts `execute` without awaiting it leaves no trace by the time it
returns, and re-running would execute the tool twice. This also deletes the
`ran`/`failed` bookkeeping — the promise already carries both.

Five new cases; three fail against the previous flow (skip, replace, and the
un-awaited start), while reject-after-success and the tool's own failure already
behaved correctly.

Also suppress the secret scanner on a fixture `Bearer admin-token` in
`trigger-trace.test.ts`, matching how the e2e fixtures do it — `vis secrets`
reports clean.

464 agent tests, repo `lint:types`, `api:check` (54 snapshots) and `vis secrets`
all green.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01VUuYamsU1YLmAQhtut9PLZ

* test(agent): floor the streamed-span assertions on the stream, not wall clock

CI failed with `expected 94 to be greater than 96` on the Sentry streamed-span
test. The assertion was `spanDuration > wallMs / 2`, but `wallMs` starts before
the span does — so a runner slow enough to spend ~98ms getting from the timer to
the first `doStream` call inflates the divisor past the span and the test fails
on scheduling alone, with nothing wrong.

All three bridge suites carried the same shape. Each now floors on the stream's
OWN delay budget, which the fixture makes knowable: `streamingModel` waits
`gapMs` per chunk, so `{ chunks: 3, gapMs: 30 }` is ~90ms regardless of how slow
the runner is getting there.

The floor still separates what it exists to separate. The defect being guarded is
a span closed when `execute()` resolves — the instant `doStream` hands the stream
back — which measured ~1ms. Verified by re-introducing exactly that close: the
streamed test fails again, along with three others.

464 agent tests pass; `eslint --max-warnings=0` clean (the constant sits above the
expect group rather than splitting it, which `vitest/padding-around-expect-groups`
flags).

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

* **codegen,scripts:** reach the features that shipped unreachable ([#619](https://github.com/anolilab/lunora/issues/619)) ([24e2d47](https://github.com/anolilab/lunora/commit/24e2d47c957275c950c0df05239363970b92f3ed))
* **errors,values,server:** close the gates that were failing open ([#621](https://github.com/anolilab/lunora/issues/621)) ([42879c4](https://github.com/anolilab/lunora/commit/42879c4d43379f6475fb3dc9971e70a856fa796b))
* **observability,agent:** make the trace say what actually happened ([#618](https://github.com/anolilab/lunora/issues/618)) ([c07f788](https://github.com/anolilab/lunora/commit/c07f788836fb5724002a80a2031b88a033e304d0))
* **storage,bindings:** enforce the upload cap the docblock promises ([#628](https://github.com/anolilab/lunora/issues/628)) ([d724f69](https://github.com/anolilab/lunora/commit/d724f69d44eb30f3d6158b8422ead3cc74eacdb4))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.112
* **@lunora/agent:** upgraded to 1.0.0-alpha.91
* **@lunora/container:** upgraded to 1.0.0-alpha.46
* **@lunora/errors:** upgraded to 1.0.0-alpha.33
* **@lunora/queue:** upgraded to 1.0.0-alpha.48
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.54
* **@lunora/values:** upgraded to 1.0.0-alpha.41
* **@lunora/workflow:** upgraded to 1.0.0-alpha.47
* **@lunora/do:** upgraded to 1.0.0-alpha.121
* **@lunora/server:** upgraded to 1.0.0-alpha.105
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.58

## @lunora/codegen [1.0.0-alpha.159](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.158...@lunora/codegen@1.0.0-alpha.159) (2026-09-05)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.111
* **@lunora/agent:** upgraded to 1.0.0-alpha.90
* **@lunora/platform:** upgraded to 1.0.0-alpha.27
* **@lunora/queue:** upgraded to 1.0.0-alpha.47
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.53
* **@lunora/do:** upgraded to 1.0.0-alpha.120
* **@lunora/server:** upgraded to 1.0.0-alpha.104
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.57

## @lunora/codegen [1.0.0-alpha.158](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.157...@lunora/codegen@1.0.0-alpha.158) (2026-09-05)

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
* **cli:** make migrate fail loudly, and close thirteen more command defects ([#608](https://github.com/anolilab/lunora/issues/608)) ([1eb481f](https://github.com/anolilab/lunora/commit/1eb481f96ba00a00975e250212e5198f3065d658))
* **codegen:** gate on the context binding, not the identifier text ([#609](https://github.com/anolilab/lunora/issues/609)) ([c0bc210](https://github.com/anolilab/lunora/commit/c0bc2105833a32d44b71fec7e05ff503ac94d86d))
* **ratelimit,auth:** unstick a bricked limiter and close the deny-list bypass ([#606](https://github.com/anolilab/lunora/issues/606)) ([fd7d6ad](https://github.com/anolilab/lunora/commit/fd7d6ad78e0b02d76c8e9a4f6807c4b95dda88ac))
* **scheduler,workflow:** give a scheduled workflow an idempotency key ([#605](https://github.com/anolilab/lunora/issues/605)) ([0f3afb4](https://github.com/anolilab/lunora/commit/0f3afb44a005861c5b06b4be0cca4576ec0ce7e8))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.110
* **@lunora/agent:** upgraded to 1.0.0-alpha.89
* **@lunora/container:** upgraded to 1.0.0-alpha.45
* **@lunora/errors:** upgraded to 1.0.0-alpha.32
* **@lunora/queue:** upgraded to 1.0.0-alpha.46
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.52
* **@lunora/values:** upgraded to 1.0.0-alpha.40
* **@lunora/workflow:** upgraded to 1.0.0-alpha.46
* **@lunora/do:** upgraded to 1.0.0-alpha.118
* **@lunora/server:** upgraded to 1.0.0-alpha.103
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.56

## @lunora/codegen [1.0.0-alpha.157](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.156...@lunora/codegen@1.0.0-alpha.157) (2026-09-04)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.87
* **@lunora/container:** upgraded to 1.0.0-alpha.44
* **@lunora/workflow:** upgraded to 1.0.0-alpha.45

## @lunora/codegen [1.0.0-alpha.156](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.155...@lunora/codegen@1.0.0-alpha.156) (2026-09-04)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.86

## @lunora/codegen [1.0.0-alpha.155](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.154...@lunora/codegen@1.0.0-alpha.155) (2026-09-04)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.109
* **@lunora/agent:** upgraded to 1.0.0-alpha.85
* **@lunora/container:** upgraded to 1.0.0-alpha.43
* **@lunora/errors:** upgraded to 1.0.0-alpha.31
* **@lunora/platform:** upgraded to 1.0.0-alpha.26
* **@lunora/queue:** upgraded to 1.0.0-alpha.45
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.51
* **@lunora/values:** upgraded to 1.0.0-alpha.39
* **@lunora/workflow:** upgraded to 1.0.0-alpha.44
* **@lunora/do:** upgraded to 1.0.0-alpha.117
* **@lunora/server:** upgraded to 1.0.0-alpha.102
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.55

## @lunora/codegen [1.0.0-alpha.154](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.153...@lunora/codegen@1.0.0-alpha.154) (2026-09-03)


### Dependencies

* **@lunora/container:** upgraded to 1.0.0-alpha.42

## @lunora/codegen [1.0.0-alpha.153](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.152...@lunora/codegen@1.0.0-alpha.153) (2026-09-03)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.108

## @lunora/codegen [1.0.0-alpha.152](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.151...@lunora/codegen@1.0.0-alpha.152) (2026-09-03)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.107
* **@lunora/agent:** upgraded to 1.0.0-alpha.84
* **@lunora/queue:** upgraded to 1.0.0-alpha.44
* **@lunora/do:** upgraded to 1.0.0-alpha.116
* **@lunora/server:** upgraded to 1.0.0-alpha.101
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.54

## @lunora/codegen [1.0.0-alpha.151](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.150...@lunora/codegen@1.0.0-alpha.151) (2026-09-03)

### ⚠ BREAKING CHANGES

* 34 public API changes across mail, storage, payment, replica,
studio, workflow, agent, codegen, cli and the shard runtime. The full list is in

### Bug Fixes

* audit rounds 7-11 ([#579](https://github.com/anolilab/lunora/issues/579)) ([224a42a](https://github.com/anolilab/lunora/commit/224a42a741f524e0110da55917c79fd08c90a885))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.106
* **@lunora/agent:** upgraded to 1.0.0-alpha.83
* **@lunora/container:** upgraded to 1.0.0-alpha.41
* **@lunora/errors:** upgraded to 1.0.0-alpha.30
* **@lunora/platform:** upgraded to 1.0.0-alpha.25
* **@lunora/queue:** upgraded to 1.0.0-alpha.43
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.50
* **@lunora/values:** upgraded to 1.0.0-alpha.38
* **@lunora/workflow:** upgraded to 1.0.0-alpha.43
* **@lunora/do:** upgraded to 1.0.0-alpha.115
* **@lunora/server:** upgraded to 1.0.0-alpha.100
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.53

## @lunora/codegen [1.0.0-alpha.150](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.149...@lunora/codegen@1.0.0-alpha.150) (2026-09-02)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.82

## @lunora/codegen [1.0.0-alpha.149](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.148...@lunora/codegen@1.0.0-alpha.149) (2026-09-02)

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
* **@lunora/agent:** upgraded to 1.0.0-alpha.81
* **@lunora/container:** upgraded to 1.0.0-alpha.40
* **@lunora/errors:** upgraded to 1.0.0-alpha.29
* **@lunora/platform:** upgraded to 1.0.0-alpha.24
* **@lunora/queue:** upgraded to 1.0.0-alpha.42
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.49
* **@lunora/values:** upgraded to 1.0.0-alpha.37
* **@lunora/workflow:** upgraded to 1.0.0-alpha.42
* **@lunora/do:** upgraded to 1.0.0-alpha.114
* **@lunora/server:** upgraded to 1.0.0-alpha.99
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.52

## @lunora/codegen [1.0.0-alpha.148](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.147...@lunora/codegen@1.0.0-alpha.148) (2026-09-01)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.104
* **@lunora/agent:** upgraded to 1.0.0-alpha.80
* **@lunora/container:** upgraded to 1.0.0-alpha.39
* **@lunora/errors:** upgraded to 1.0.0-alpha.28
* **@lunora/queue:** upgraded to 1.0.0-alpha.41
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.48
* **@lunora/values:** upgraded to 1.0.0-alpha.36
* **@lunora/workflow:** upgraded to 1.0.0-alpha.41
* **@lunora/do:** upgraded to 1.0.0-alpha.113
* **@lunora/server:** upgraded to 1.0.0-alpha.98
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.51

## @lunora/codegen [1.0.0-alpha.147](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.146...@lunora/codegen@1.0.0-alpha.147) (2026-09-01)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.103
* **@lunora/agent:** upgraded to 1.0.0-alpha.79
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.47
* **@lunora/workflow:** upgraded to 1.0.0-alpha.40
* **@lunora/do:** upgraded to 1.0.0-alpha.112
* **@lunora/server:** upgraded to 1.0.0-alpha.97
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.50

## @lunora/codegen [1.0.0-alpha.146](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.145...@lunora/codegen@1.0.0-alpha.146) (2026-09-01)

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

### Features

* **studio:** set a column across matching rows ([#538](https://github.com/anolilab/lunora/issues/538)) ([2a2c9f2](https://github.com/anolilab/lunora/commit/2a2c9f229fe7affc314e9967f4c649b93c1b3559))

### Bug Fixes

* close the round-2 package audit findings across registry, protocol, client and CI ([#539](https://github.com/anolilab/lunora/issues/539)) ([e3dd702](https://github.com/anolilab/lunora/commit/e3dd70282af1aff606fe03a4ebd29c33d0029ce5)), closes [#540](https://github.com/anolilab/lunora/issues/540)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.102
* **@lunora/agent:** upgraded to 1.0.0-alpha.78
* **@lunora/container:** upgraded to 1.0.0-alpha.38
* **@lunora/errors:** upgraded to 1.0.0-alpha.27
* **@lunora/platform:** upgraded to 1.0.0-alpha.23
* **@lunora/queue:** upgraded to 1.0.0-alpha.40
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.46
* **@lunora/values:** upgraded to 1.0.0-alpha.35
* **@lunora/workflow:** upgraded to 1.0.0-alpha.39
* **@lunora/do:** upgraded to 1.0.0-alpha.111
* **@lunora/server:** upgraded to 1.0.0-alpha.96
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.49

## @lunora/codegen [1.0.0-alpha.145](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.144...@lunora/codegen@1.0.0-alpha.145) (2026-08-31)

### Bug Fixes

* **codegen:** carry each drift change's remediation on the change union ([#535](https://github.com/anolilab/lunora/issues/535)) ([07b4db6](https://github.com/anolilab/lunora/commit/07b4db603b96ed5c8c675f6c39867da6f7ef8a88))

## @lunora/codegen [1.0.0-alpha.144](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.143...@lunora/codegen@1.0.0-alpha.144) (2026-08-31)

### Bug Fixes

* close the silent-success class across all 55 packages ([#536](https://github.com/anolilab/lunora/issues/536)) ([dad6b74](https://github.com/anolilab/lunora/commit/dad6b74b79dd336b13f0b922a6ab32d3345c9657))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.101
* **@lunora/agent:** upgraded to 1.0.0-alpha.77
* **@lunora/platform:** upgraded to 1.0.0-alpha.22
* **@lunora/queue:** upgraded to 1.0.0-alpha.39
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.45
* **@lunora/do:** upgraded to 1.0.0-alpha.110
* **@lunora/server:** upgraded to 1.0.0-alpha.95
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.48

## @lunora/codegen [1.0.0-alpha.143](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.142...@lunora/codegen@1.0.0-alpha.143) (2026-08-30)

### ⚠ BREAKING CHANGES

* **values,server:** `.output()` rejects keys the validator does not declare — add
them, or call `.strip()` to keep dropping them. `.output()` followed by
`.stream()` no longer type-checks.


Claude-Session: https://claude.ai/code/session_019dhrsvdiJJuDAMjmiKVrae

Co-authored-by: Claude Opus 5 <noreply@anthropic.com>

### Bug Fixes

* **values,server:** reject undeclared keys on the way out, and refuse output on a stream ([#531](https://github.com/anolilab/lunora/issues/531)) ([6532aab](https://github.com/anolilab/lunora/commit/6532aab31e678ab4117c676bc546a8edcd6813d0))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.100
* **@lunora/agent:** upgraded to 1.0.0-alpha.76
* **@lunora/values:** upgraded to 1.0.0-alpha.34
* **@lunora/workflow:** upgraded to 1.0.0-alpha.38
* **@lunora/server:** upgraded to 1.0.0-alpha.94

## @lunora/codegen [1.0.0-alpha.142](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.141...@lunora/codegen@1.0.0-alpha.142) (2026-08-30)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.75

## @lunora/codegen [1.0.0-alpha.141](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.140...@lunora/codegen@1.0.0-alpha.141) (2026-08-29)

### Bug Fixes

* **runtime:** stop export from silently skipping every shard-local row ([#527](https://github.com/anolilab/lunora/issues/527)) ([f2541e3](https://github.com/anolilab/lunora/commit/f2541e3b0f130469cef49edbbbeed184f2e1c28a))

## @lunora/codegen [1.0.0-alpha.140](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.139...@lunora/codegen@1.0.0-alpha.140) (2026-08-29)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.99
* **@lunora/agent:** upgraded to 1.0.0-alpha.74
* **@lunora/container:** upgraded to 1.0.0-alpha.37
* **@lunora/errors:** upgraded to 1.0.0-alpha.26
* **@lunora/platform:** upgraded to 1.0.0-alpha.21
* **@lunora/queue:** upgraded to 1.0.0-alpha.38
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.44
* **@lunora/values:** upgraded to 1.0.0-alpha.33
* **@lunora/workflow:** upgraded to 1.0.0-alpha.37
* **@lunora/do:** upgraded to 1.0.0-alpha.109
* **@lunora/server:** upgraded to 1.0.0-alpha.93
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.47

## @lunora/codegen [1.0.0-alpha.139](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.138...@lunora/codegen@1.0.0-alpha.139) (2026-08-28)

### Bug Fixes

* **client,codegen,sql-store:** address four review findings ([#524](https://github.com/anolilab/lunora/issues/524)) ([0a97170](https://github.com/anolilab/lunora/commit/0a971705b4b5dea84564acd8f44dd77b81b39040))

## @lunora/codegen [1.0.0-alpha.138](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.137...@lunora/codegen@1.0.0-alpha.138) (2026-08-28)

### Bug Fixes

* close nine copied-helper divergences across eight packages ([#522](https://github.com/anolilab/lunora/issues/522)) ([a2455bb](https://github.com/anolilab/lunora/commit/a2455bb0f58b9873633504c3f1e9bfeb44a5870e))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.98
* **@lunora/agent:** upgraded to 1.0.0-alpha.73
* **@lunora/container:** upgraded to 1.0.0-alpha.36
* **@lunora/errors:** upgraded to 1.0.0-alpha.25
* **@lunora/platform:** upgraded to 1.0.0-alpha.20
* **@lunora/queue:** upgraded to 1.0.0-alpha.37
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.43
* **@lunora/values:** upgraded to 1.0.0-alpha.32
* **@lunora/workflow:** upgraded to 1.0.0-alpha.36
* **@lunora/do:** upgraded to 1.0.0-alpha.108
* **@lunora/server:** upgraded to 1.0.0-alpha.92
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.46

## @lunora/codegen [1.0.0-alpha.137](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.136...@lunora/codegen@1.0.0-alpha.137) (2026-08-28)

### Bug Fixes

* **codegen:** close eight silent-drop gaps in procedure discovery ([#513](https://github.com/anolilab/lunora/issues/513)) ([e393e49](https://github.com/anolilab/lunora/commit/e393e494c0145ad78e0f2b1e27798ed96e7039a3))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.97
* **@lunora/agent:** upgraded to 1.0.0-alpha.72
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.42
* **@lunora/do:** upgraded to 1.0.0-alpha.107
* **@lunora/server:** upgraded to 1.0.0-alpha.91
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.45

## @lunora/codegen [1.0.0-alpha.136](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.135...@lunora/codegen@1.0.0-alpha.136) (2026-08-28)

### Bug Fixes

* **codegen:** retarget an emitted qualifier onto a specifier that resolves ([#514](https://github.com/anolilab/lunora/issues/514)) ([420f17c](https://github.com/anolilab/lunora/commit/420f17c3bec4bd3744e0ace2eb79a4ff87eb2f0d))

## @lunora/codegen [1.0.0-alpha.135](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.134...@lunora/codegen@1.0.0-alpha.135) (2026-08-27)

### Bug Fixes

* **codegen:** generated output that resolves, from a cold tree, in one run ([#510](https://github.com/anolilab/lunora/issues/510)) ([1bc114f](https://github.com/anolilab/lunora/commit/1bc114fa93fd75f03b8a7a8bff01ef831f1303c1))

## @lunora/codegen [1.0.0-alpha.134](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.133...@lunora/codegen@1.0.0-alpha.134) (2026-08-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.96
* **@lunora/agent:** upgraded to 1.0.0-alpha.71
* **@lunora/platform:** upgraded to 1.0.0-alpha.19
* **@lunora/queue:** upgraded to 1.0.0-alpha.36
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.41
* **@lunora/do:** upgraded to 1.0.0-alpha.106
* **@lunora/server:** upgraded to 1.0.0-alpha.90
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.44

## @lunora/codegen [1.0.0-alpha.133](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.132...@lunora/codegen@1.0.0-alpha.133) (2026-08-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.95
* **@lunora/agent:** upgraded to 1.0.0-alpha.70
* **@lunora/server:** upgraded to 1.0.0-alpha.89

## @lunora/codegen [1.0.0-alpha.132](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.131...@lunora/codegen@1.0.0-alpha.132) (2026-08-27)

### Bug Fixes

* **codegen,cli:** generated output that compiles, refinements that don't abort the run, and a --no-codegen that takes effect ([#500](https://github.com/anolilab/lunora/issues/500)) ([8500289](https://github.com/anolilab/lunora/commit/85002899c3de93d87e0741869115d89199dfca97))

## @lunora/codegen [1.0.0-alpha.131](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.130...@lunora/codegen@1.0.0-alpha.131) (2026-08-27)

### Bug Fixes

* **shard-engine:** reject cursors minted before the tiebreak changed direction ([#503](https://github.com/anolilab/lunora/issues/503)) ([fdc58bc](https://github.com/anolilab/lunora/commit/fdc58bc6acc6c4f794da42e038c6953d2554c0fe))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.94
* **@lunora/agent:** upgraded to 1.0.0-alpha.69
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.40
* **@lunora/do:** upgraded to 1.0.0-alpha.105
* **@lunora/server:** upgraded to 1.0.0-alpha.88
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.43

## @lunora/codegen [1.0.0-alpha.130](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.129...@lunora/codegen@1.0.0-alpha.130) (2026-08-26)

### Bug Fixes

* three breaks live on alpha ([#493](https://github.com/anolilab/lunora/issues/493)) ([bdb9336](https://github.com/anolilab/lunora/commit/bdb9336d8f487b87d8cbfa31b8006e7af20f87f0))

## @lunora/codegen [1.0.0-alpha.129](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.128...@lunora/codegen@1.0.0-alpha.129) (2026-08-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.93
* **@lunora/agent:** upgraded to 1.0.0-alpha.68
* **@lunora/values:** upgraded to 1.0.0-alpha.31
* **@lunora/workflow:** upgraded to 1.0.0-alpha.35
* **@lunora/do:** upgraded to 1.0.0-alpha.101
* **@lunora/server:** upgraded to 1.0.0-alpha.87
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.40

## @lunora/codegen [1.0.0-alpha.128](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.127...@lunora/codegen@1.0.0-alpha.128) (2026-08-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.92
* **@lunora/agent:** upgraded to 1.0.0-alpha.67
* **@lunora/values:** upgraded to 1.0.0-alpha.30
* **@lunora/workflow:** upgraded to 1.0.0-alpha.34
* **@lunora/server:** upgraded to 1.0.0-alpha.86

## @lunora/codegen [1.0.0-alpha.127](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.126...@lunora/codegen@1.0.0-alpha.127) (2026-08-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.91
* **@lunora/agent:** upgraded to 1.0.0-alpha.66
* **@lunora/server:** upgraded to 1.0.0-alpha.85

## @lunora/codegen [1.0.0-alpha.126](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.125...@lunora/codegen@1.0.0-alpha.126) (2026-08-26)

### Features

* **server:** add ctx.storage.deleteAfterCommit for mutations ([#484](https://github.com/anolilab/lunora/issues/484)) ([c759ddb](https://github.com/anolilab/lunora/commit/c759ddbc594e05749ecdb08e1f4d4c8472a11b28))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.90
* **@lunora/agent:** upgraded to 1.0.0-alpha.65
* **@lunora/container:** upgraded to 1.0.0-alpha.35
* **@lunora/errors:** upgraded to 1.0.0-alpha.24
* **@lunora/platform:** upgraded to 1.0.0-alpha.18
* **@lunora/queue:** upgraded to 1.0.0-alpha.35
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.39
* **@lunora/values:** upgraded to 1.0.0-alpha.29
* **@lunora/workflow:** upgraded to 1.0.0-alpha.33
* **@lunora/do:** upgraded to 1.0.0-alpha.100
* **@lunora/server:** upgraded to 1.0.0-alpha.84
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.39

## @lunora/codegen [1.0.0-alpha.125](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.124...@lunora/codegen@1.0.0-alpha.125) (2026-08-26)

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

* **@lunora/advisor:** upgraded to 1.0.0-alpha.89
* **@lunora/agent:** upgraded to 1.0.0-alpha.64
* **@lunora/container:** upgraded to 1.0.0-alpha.34
* **@lunora/errors:** upgraded to 1.0.0-alpha.23
* **@lunora/queue:** upgraded to 1.0.0-alpha.34
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.38
* **@lunora/values:** upgraded to 1.0.0-alpha.28
* **@lunora/workflow:** upgraded to 1.0.0-alpha.32
* **@lunora/do:** upgraded to 1.0.0-alpha.99
* **@lunora/server:** upgraded to 1.0.0-alpha.83
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.38

## @lunora/codegen [1.0.0-alpha.124](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.123...@lunora/codegen@1.0.0-alpha.124) (2026-08-25)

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
* **@lunora/agent:** upgraded to 1.0.0-alpha.63
* **@lunora/do:** upgraded to 1.0.0-alpha.98
* **@lunora/server:** upgraded to 1.0.0-alpha.82
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.37

## @lunora/codegen [1.0.0-alpha.123](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.122...@lunora/codegen@1.0.0-alpha.123) (2026-08-25)

### Bug Fixes

* **codegen:** honour .output() in the caller and see the aliases the printer reuses ([#480](https://github.com/anolilab/lunora/issues/480)) ([a10012e](https://github.com/anolilab/lunora/commit/a10012e5b55a6d43d427286d95232a476e99f339)), closes [#479](https://github.com/anolilab/lunora/issues/479)

## @lunora/codegen [1.0.0-alpha.122](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.121...@lunora/codegen@1.0.0-alpha.122) (2026-08-25)

### ⚠ BREAKING CHANGES

* **runtime:** `serveStorageObject`'s structural storage parameter now
requires `head` alongside `download`. `@lunora/storage` provides it (with
its own fallback to a 0-length ranged `get()` on a binding with no HEAD);
a hand-rolled double must add it.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01EjmVJXmP8D1Amh6t49vS4T

* refactor(shared): extract memoizePromise, stop poisoning the HMAC key cache

Three lazily-built async singletons had each hand-rolled the same keyed
memo: look the key up, store the PROMISE so concurrent callers coalesce
onto one run, drop the entry if it rejects. `shared/promise-memo.ts` is
the one definition; `@lunora/mcp`'s per-tool charge middleware,
`@lunora/x402`'s per-procedure one, and the per-secret HMAC key cache now
use it.

It also fixes two bugs the copies had between them.

`shared/hmac-url.ts` never evicted on rejection at all, so a single failed
`crypto.subtle.importKey` stayed in the map and every later verify against
that secret was served the original failure for the isolate's whole life.

The two that did evict deleted whatever sat under the key at rejection
time, not necessarily their own entry. A slow first attempt failing after
a healthy retry had taken the slot would delete that retry. The shared
helper compares identity before deleting, so an entry can only ever evict
itself.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01EjmVJXmP8D1Amh6t49vS4T

* feat(runtime): store the declared REST cache policy at the edge

`.expose({ rest: true, cache })` emitted `Cache-Control` and `Vary` and
stopped there. A response a Worker GENERATES is not stored by the colo
cache on its own, so the declared policy bought browser revalidation and
nothing else — every request still paid a shard dispatch. `caches.default`
was used exactly zero times in the repo.

`rest-edge-cache` adds the missing half: a `match` before dispatch and a
`waitUntil`-deferred `put` after, wrapped in the guards that make storing
a procedure-backed response safe rather than a cross-user leak.

- Only a genuinely anonymous, effective-`public` exchange is stored,
  reusing the credential check the header path already applies. A
  declared-`private` policy is never stored: it is caller-specific by
  definition and this cache is shared by everyone hitting the colo.
- `Vary` is enforced in the KEY. Cloudflare's cache honours `Vary` for
  `Accept-Encoding` only, so a body that varies on `x-lunora-shard-key`
  would otherwise be handed to a caller with a different key. Every
  varying header's value is folded into the stored URL, which turns the
  hazard into a miss.
- The lookup runs after the rate-limit gate, the order a CDN uses: a hit
  still costs a Worker invocation and is still the caller's request, so it
  is metered — it just skips the shard.
- A cache read or write that rejects is treated as a miss, never as a
  failed request.

`@lunora/platform` gains the `HttpCacheLike` contract and rates `httpCache`
in both matrices: `native` on Cloudflare, `unsupported` on Node, where the
surface degrades to emitting `Cache-Control` alone.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01EjmVJXmP8D1Amh6t49vS4T

* fix(runtime): let createWorker reach the REST edge cache, and test the wiring

`buildRestRoutes` took an `edgeCache` dep that `createWorker` never
forwarded, so the documented opt-out was unreachable for anyone going
through the normal entry point — and nothing could inject a double either,
which is why the gap survived review. `restEdgeCache` now plumbs through,
mirroring `restRateLimit`. It is forwarded when PRESENT rather than when
truthy, since `null` is the meaningful opt-out value.

The unit tests covered `rest-edge-cache`'s store/lookup decisions in
isolation but nothing exercised what the route does with them. Added, at
the `createWorker` level where a shard spy can count dispatches:

- a second identical request is served from the cache with NO second shard
  dispatch (this is the whole feature, and it was unasserted)
- a credentialed caller stores nothing and dispatches every time
- the rate-limit gate is consulted BEFORE the cache, so a warm entry does
  not hand a limited caller a free body
- `restEdgeCache: null` keeps the declared `Cache-Control` on the wire
  while storing nothing
- an endpoint with no declared policy is never stored

Plus `defaultHttpCache` (absent `caches`, present, and a throwing accessor),
and one for `serveStorageObject`'s 206 headers coming from the head rather
than the ranged read — a deliberate choice that no test pinned, so nothing
would have caught it flipping.

Each new assertion was mutation-checked: reverting the plumbing, moving the
lookup ahead of the limiter, and swapping the 206 header source each fail
exactly the test that claims to cover them.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01EjmVJXmP8D1Amh6t49vS4T

* fix(runtime): keep paid and per-caller responses out of the edge cache

The edge cache sat upstream of the x402 charge gate, which runs inside
`invokeExposed`. A hit returned before dispatch, so it ran neither the
challenge nor the settlement — and `x-payment` was in no credential list,
so a payer read as anonymous and their 200 was stored. Every later caller
in that colo got the paid body free, together with the payer's
`X-PAYMENT-RESPONSE` receipt, for the whole `maxAge`.

`x-payment` is now a credential header, so a paid exchange is `private` on
the header path and unstorable on the cache path by the same derivation. A
response carrying a settlement receipt is refused separately — a second
lock on a money path.

That derivation is now singular. `effectiveRestScope` is the one answer to
"may a shared cache have this", called by both halves; the store no longer
re-derives scope and credentials for itself, where gaining a credential
source on one side alone would have silently stored a per-caller body.

Also closed, all of them reachable without an attacker:

- `__lunora_vary` was documented as reserved but nothing reserved it. It
  reached the procedure as an argument while `set` overwrote it in the key,
  making it the one query key a caller could vary without varying the key.
  It is now excluded from args and deleted before the key is built.
- A shard response's `x-d1-bookmark` / `x-lunora-shard-key` were stored and
  replayed, so a caller holding a newer bookmark could adopt a stale one and
  lose read-your-writes. Both are dropped from the stored copy.
- `applyRestCache` merges the procedure's own `Vary` into the emitted
  header, but the key folds only the policy's names, so a response could
  advertise more than the key fenced. Storing now requires the advertised
  set to be fenced; `Vary: *` never stores.
- The store path evaluated the key and `clone()` as arguments, outside its
  `.catch`. A policy with a malformed `vary` (`"Accept Language"`) made
  `Headers.get` throw and turned every request to that endpoint into a 500 —
  for a policy that emitted a valid `Vary` header before. Both paths now
  degrade to a miss, as the read path already did.
- `X-Lunora-Edge-Cache` is CORS-exposed, so the browser clients the docs
  point at it can actually read it.

Structurally, the two `undefined`-threading functions become one per-route
builder: what a policy decides on its own is decided once at construction,
and a route that can never edge-cache has no cache code path at all. Only
the cache handle stays late-bound, since `caches.default` cannot be read at
construction time in workerd. The seven exports with no consumers are gone
from the package surface rather than frozen in two snapshots.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_017M3tmDNVKV9Dq3GSVTcvYL

* fix(storage): make head serializable, declared, and stubbed

Three ways the new body-free read did not survive contact with a caller.

`head()` returned `download()`'s `withSha256` Proxy. That Proxy exists to
keep R2's native body accessors alive, and its own docblock says why it must
not be used for a body-free read: a Proxy over a non-extensible host object
cannot advertise the synthetic checksum fields as own keys, so
`JSON.stringify` drops them. A head result is exactly what a query returns,
so `sha256`/`sha256Base64` vanished on the wire. It now uses the same
`toListObject` projection `list()` does. The test could not catch it — it
asserted by property access, which the get trap serves, against an
extensible object literal — so it now round-trips through JSON against a
`preventExtensions`'d double.

`ctx.storage.head` was documented in the capability table and the file-storage
guide but declared on neither `ReadOnlyStorage` nor `Storage`, so calling it
was a type error. It is declared now, returning `StorageObjectHead` — the
richer public mirror an HTTP layer needs, keeping the validator, the base64
digest and `uploaded` as a `Date`.

Codegen's `storageStub` did not list `head`, so an app with no storage
configured met `TypeError: context.storage.head is not a function` on any
ranged request instead of the "no storage configured" message every other
operation gives.

Separately: a `Range` that cannot produce a 206 anyway — absent, multi-range,
malformed — no longer pays for a metadata read it then discards, which also
closes the window where the object could vanish between the two reads and
turn a 200 into a 404. The full-object answer is decidable from the header
alone.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_017M3tmDNVKV9Dq3GSVTcvYL

* refactor(shared): bound memoizePromise by size, not by callback

`onInsert` was an extension point with one consumer, on a helper whose whole
justification is that three call sites were the same shape. The thing that
one consumer did with it — `evictOldestEntry(map, capacity)` — is what
`evict-oldest`'s contract already assumes: "every caller inserts exactly one
entry immediately after calling". A `maxEntries` bound makes that structural
instead of a promise each caller keeps, with no closure per call.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_017M3tmDNVKV9Dq3GSVTcvYL

### Features

* **runtime:** store the declared REST cache policy at the edge ([#476](https://github.com/anolilab/lunora/issues/476)) ([9ababee](https://github.com/anolilab/lunora/commit/9ababeebc68cd74adfef5d923cfa9e1d70f0f690))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.87
* **@lunora/agent:** upgraded to 1.0.0-alpha.62
* **@lunora/platform:** upgraded to 1.0.0-alpha.17
* **@lunora/queue:** upgraded to 1.0.0-alpha.33
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.37
* **@lunora/do:** upgraded to 1.0.0-alpha.97
* **@lunora/server:** upgraded to 1.0.0-alpha.81
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.36

## @lunora/codegen [1.0.0-alpha.121](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.120...@lunora/codegen@1.0.0-alpha.121) (2026-08-24)

### ⚠ BREAKING CHANGES

* **flags:** createFlags(options) is now
createFlags(definition, env, options); callers must pass the
defineFlags(...) result and the Worker env as identity keys.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01P2mHUwAGcpzDrv4ZNd8MLG

* fix(flags): bind each definition to its own openfeature domain

Keying the client memo by (definition, env) was not enough on its own:
every binding still went into the single global "lunora" OpenFeature
domain, so a second definition's setProviderAndWait replaced the first's
provider in the registry and the first's cached client silently began
evaluating the second's values. The memo hid the collision rather than
preventing it, and a module-scalar warning apologised for it.

Each (definition, env) pair now owns its OpenFeature domain: the first —
the only case a real app hits, one flags.ts and one env per isolate —
keeps the stable "lunora" name so an external OpenFeature.getClient
("lunora") still reads the app's provider; additional pairs get
"lunora-2", "lunora-3", … The domain is allocated once per pair and
survives a failed bind, so a provider whose initialize throws retries on
the same domain instead of stranding readers on a dead one. The
lastBoundDefinition scalar and its console.warn are gone.

createFlags also stopped taking config it was already handed: hooks,
logger, and the provider factory are read from the definition, and the
options bag shrank to the genuinely per-request extras — the
config.flags override (undefined falls back to the definition) and the
targeting-key thunk. Both codegen emission sites emit the smaller call.
* **flags:** CreateFlagsOptions no longer accepts `hooks` or
`logger` (read from the definition), and `provider` is now an optional
override returning `Provider | undefined` instead of a required factory.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01P2mHUwAGcpzDrv4ZNd8MLG

* fix(flags): give a binding-less env a stable memo identity

Generated workers build their env as `this.env ?? {}`, so when `this.env`
is nullish every context build yields a FRESH object. Keyed on that, each
request missed the client cache, allocated another `lunora-N` domain and
ran `setProviderAndWait` again — and OpenFeature's registry holds a
strong reference to every provider by domain name, so the WeakMap being
weak would not release them: unbounded growth on the nullish path.

An env carrying no bindings is indistinguishable to any provider factory,
so they now share one `EMPTY_ENV` key and bind exactly once.

Also record on `DEFAULT_DOMAIN` that which pair wins the unsuffixed
"lunora" name is allocation-order dependent — "first definition wins"
would be equally order-dependent, so the constraint is documented rather
than papered over, with the note that code needing a specific client
should be handed it instead of looking it up by domain.

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01P2mHUwAGcpzDrv4ZNd8MLG

### Bug Fixes

* **agent:** unstrand HITL approvals ([#438](https://github.com/anolilab/lunora/issues/438)) ([45c3b42](https://github.com/anolilab/lunora/commit/45c3b42297a1564a62a86ba8563d4e6c2d439106))
* **bindings:** gate ctx.images, bound sql fetches ([#448](https://github.com/anolilab/lunora/issues/448)) ([a6bf09e](https://github.com/anolilab/lunora/commit/a6bf09e0d1348af5deda061d63164cc47a9059e9))
* **flags:** key the flags memo per definition ([#463](https://github.com/anolilab/lunora/issues/463)) ([ad76ea9](https://github.com/anolilab/lunora/commit/ad76ea984a77d52801370e0194d7339c6a241cf5))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.86
* **@lunora/agent:** upgraded to 1.0.0-alpha.61
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.36
* **@lunora/workflow:** upgraded to 1.0.0-alpha.31
* **@lunora/do:** upgraded to 1.0.0-alpha.95
* **@lunora/server:** upgraded to 1.0.0-alpha.80

## @lunora/codegen [1.0.0-alpha.120](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.119...@lunora/codegen@1.0.0-alpha.120) (2026-08-24)


### Dependencies

* **@lunora/container:** upgraded to 1.0.0-alpha.33
* **@lunora/queue:** upgraded to 1.0.0-alpha.32
* **@lunora/do:** upgraded to 1.0.0-alpha.94

## @lunora/codegen [1.0.0-alpha.119](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.118...@lunora/codegen@1.0.0-alpha.119) (2026-08-23)

### Features

* **server:** close all four Convex primitive gaps — _commitSeq, untracked runQuery, .memory() + onShardInit, onQueryChange reactors ([#469](https://github.com/anolilab/lunora/issues/469)) ([75b0187](https://github.com/anolilab/lunora/commit/75b01872c06ae32f0174d2cc8385e78e373d9693))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.85
* **@lunora/agent:** upgraded to 1.0.0-alpha.60
* **@lunora/platform:** upgraded to 1.0.0-alpha.15
* **@lunora/queue:** upgraded to 1.0.0-alpha.31
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.35
* **@lunora/do:** upgraded to 1.0.0-alpha.93
* **@lunora/server:** upgraded to 1.0.0-alpha.79
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.34

## @lunora/codegen [1.0.0-alpha.118](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.117...@lunora/codegen@1.0.0-alpha.118) (2026-08-23)

### Bug Fixes

* **codegen:** harden sdk names and compiled reads ([#437](https://github.com/anolilab/lunora/issues/437)) ([816ac0a](https://github.com/anolilab/lunora/commit/816ac0a2bf05a990ee72fd6694aca2ad0c8ec0c1))

## @lunora/codegen [1.0.0-alpha.117](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.116...%40lunora%2Fcodegen%401.0.0-alpha.117) (2026-08-19)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.91
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.32

## @lunora/codegen [1.0.0-alpha.116](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.115...%40lunora%2Fcodegen%401.0.0-alpha.116) (2026-08-18)

## @lunora/codegen [1.0.0-alpha.115](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.114...%40lunora%2Fcodegen%401.0.0-alpha.115) (2026-08-18)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.84
* **@lunora/agent:** upgraded to 1.0.0-alpha.59
* **@lunora/platform:** upgraded to 1.0.0-alpha.14
* **@lunora/queue:** upgraded to 1.0.0-alpha.30
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.34
* **@lunora/do:** upgraded to 1.0.0-alpha.90
* **@lunora/server:** upgraded to 1.0.0-alpha.78
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.31

## @lunora/codegen [1.0.0-alpha.114](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.113...%40lunora%2Fcodegen%401.0.0-alpha.114) (2026-08-18)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.83
* **@lunora/agent:** upgraded to 1.0.0-alpha.58
* **@lunora/container:** upgraded to 1.0.0-alpha.32
* **@lunora/platform:** upgraded to 1.0.0-alpha.13
* **@lunora/queue:** upgraded to 1.0.0-alpha.29
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.33
* **@lunora/do:** upgraded to 1.0.0-alpha.89
* **@lunora/server:** upgraded to 1.0.0-alpha.77
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.30

## @lunora/codegen [1.0.0-alpha.113](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.112...%40lunora%2Fcodegen%401.0.0-alpha.113) (2026-08-18)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.82
* **@lunora/agent:** upgraded to 1.0.0-alpha.57
* **@lunora/workflow:** upgraded to 1.0.0-alpha.30
* **@lunora/server:** upgraded to 1.0.0-alpha.76

## @lunora/codegen [1.0.0-alpha.112](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.111...%40lunora%2Fcodegen%401.0.0-alpha.112) (2026-08-15)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.81
* **@lunora/agent:** upgraded to 1.0.0-alpha.56
* **@lunora/platform:** upgraded to 1.0.0-alpha.12
* **@lunora/queue:** upgraded to 1.0.0-alpha.28
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.32
* **@lunora/do:** upgraded to 1.0.0-alpha.88
* **@lunora/server:** upgraded to 1.0.0-alpha.75
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.29

## @lunora/codegen [1.0.0-alpha.111](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.110...%40lunora%2Fcodegen%401.0.0-alpha.111) (2026-08-14)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.87

## @lunora/codegen [1.0.0-alpha.110](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.109...%40lunora%2Fcodegen%401.0.0-alpha.110) (2026-08-14)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.80
* **@lunora/agent:** upgraded to 1.0.0-alpha.55
* **@lunora/container:** upgraded to 1.0.0-alpha.31
* **@lunora/errors:** upgraded to 1.0.0-alpha.22
* **@lunora/platform:** upgraded to 1.0.0-alpha.11
* **@lunora/queue:** upgraded to 1.0.0-alpha.27
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.31
* **@lunora/values:** upgraded to 1.0.0-alpha.27
* **@lunora/workflow:** upgraded to 1.0.0-alpha.29
* **@lunora/do:** upgraded to 1.0.0-alpha.86
* **@lunora/server:** upgraded to 1.0.0-alpha.74
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.28

## @lunora/codegen [1.0.0-alpha.109](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.108...%40lunora%2Fcodegen%401.0.0-alpha.109) (2026-08-12)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.79
* **@lunora/agent:** upgraded to 1.0.0-alpha.54
* **@lunora/do:** upgraded to 1.0.0-alpha.85
* **@lunora/server:** upgraded to 1.0.0-alpha.73

## @lunora/codegen [1.0.0-alpha.108](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.107...%40lunora%2Fcodegen%401.0.0-alpha.108) (2026-08-11)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.78
* **@lunora/agent:** upgraded to 1.0.0-alpha.53
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.30
* **@lunora/workflow:** upgraded to 1.0.0-alpha.28
* **@lunora/do:** upgraded to 1.0.0-alpha.84
* **@lunora/server:** upgraded to 1.0.0-alpha.72
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.27

## @lunora/codegen [1.0.0-alpha.107](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.106...%40lunora%2Fcodegen%401.0.0-alpha.107) (2026-08-11)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.77
* **@lunora/do:** upgraded to 1.0.0-alpha.83
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.26

## @lunora/codegen [1.0.0-alpha.106](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.105...%40lunora%2Fcodegen%401.0.0-alpha.106) (2026-08-11)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.76
* **@lunora/agent:** upgraded to 1.0.0-alpha.52
* **@lunora/container:** upgraded to 1.0.0-alpha.30
* **@lunora/errors:** upgraded to 1.0.0-alpha.21
* **@lunora/platform:** upgraded to 1.0.0-alpha.10
* **@lunora/queue:** upgraded to 1.0.0-alpha.26
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.29
* **@lunora/values:** upgraded to 1.0.0-alpha.26
* **@lunora/workflow:** upgraded to 1.0.0-alpha.27
* **@lunora/do:** upgraded to 1.0.0-alpha.82
* **@lunora/server:** upgraded to 1.0.0-alpha.71
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.25

## @lunora/codegen [1.0.0-alpha.105](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.104...%40lunora%2Fcodegen%401.0.0-alpha.105) (2026-08-11)

## @lunora/codegen [1.0.0-alpha.104](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.103...%40lunora%2Fcodegen%401.0.0-alpha.104) (2026-08-11)

## @lunora/codegen [1.0.0-alpha.103](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.102...%40lunora%2Fcodegen%401.0.0-alpha.103) (2026-08-10)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.75
* **@lunora/agent:** upgraded to 1.0.0-alpha.51
* **@lunora/do:** upgraded to 1.0.0-alpha.81
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.24

## @lunora/codegen [1.0.0-alpha.102](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.101...%40lunora%2Fcodegen%401.0.0-alpha.102) (2026-08-10)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.74
* **@lunora/agent:** upgraded to 1.0.0-alpha.50
* **@lunora/do:** upgraded to 1.0.0-alpha.80
* **@lunora/server:** upgraded to 1.0.0-alpha.70
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.23

## @lunora/codegen [1.0.0-alpha.101](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.100...%40lunora%2Fcodegen%401.0.0-alpha.101) (2026-08-09)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.73
* **@lunora/agent:** upgraded to 1.0.0-alpha.49
* **@lunora/container:** upgraded to 1.0.0-alpha.27
* **@lunora/errors:** upgraded to 1.0.0-alpha.18
* **@lunora/queue:** upgraded to 1.0.0-alpha.23
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.26
* **@lunora/values:** upgraded to 1.0.0-alpha.23
* **@lunora/workflow:** upgraded to 1.0.0-alpha.25
* **@lunora/do:** upgraded to 1.0.0-alpha.79
* **@lunora/server:** upgraded to 1.0.0-alpha.68
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.20

## @lunora/codegen [1.0.0-alpha.100](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.99...%40lunora%2Fcodegen%401.0.0-alpha.100) (2026-08-09)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.78

## @lunora/codegen [1.0.0-alpha.99](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.98...%40lunora%2Fcodegen%401.0.0-alpha.99) (2026-08-09)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.72
* **@lunora/agent:** upgraded to 1.0.0-alpha.48
* **@lunora/container:** upgraded to 1.0.0-alpha.26
* **@lunora/errors:** upgraded to 1.0.0-alpha.17
* **@lunora/platform:** upgraded to 1.0.0-alpha.8
* **@lunora/queue:** upgraded to 1.0.0-alpha.22
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.25
* **@lunora/values:** upgraded to 1.0.0-alpha.22
* **@lunora/workflow:** upgraded to 1.0.0-alpha.24
* **@lunora/do:** upgraded to 1.0.0-alpha.76
* **@lunora/server:** upgraded to 1.0.0-alpha.67
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.18

## @lunora/codegen [1.0.0-alpha.98](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.97...%40lunora%2Fcodegen%401.0.0-alpha.98) (2026-08-08)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.75
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.17

## @lunora/codegen [1.0.0-alpha.97](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.96...%40lunora%2Fcodegen%401.0.0-alpha.97) (2026-08-08)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.47

## @lunora/codegen [1.0.0-alpha.96](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.95...%40lunora%2Fcodegen%401.0.0-alpha.96) (2026-08-07)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.71
* **@lunora/agent:** upgraded to 1.0.0-alpha.46
* **@lunora/platform:** upgraded to 1.0.0-alpha.7
* **@lunora/queue:** upgraded to 1.0.0-alpha.21
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.24
* **@lunora/do:** upgraded to 1.0.0-alpha.73
* **@lunora/server:** upgraded to 1.0.0-alpha.66
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.16

## @lunora/codegen [1.0.0-alpha.95](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.94...%40lunora%2Fcodegen%401.0.0-alpha.95) (2026-08-07)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.70
* **@lunora/agent:** upgraded to 1.0.0-alpha.45
* **@lunora/do:** upgraded to 1.0.0-alpha.72
* **@lunora/server:** upgraded to 1.0.0-alpha.65
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.15

## @lunora/codegen [1.0.0-alpha.94](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.93...%40lunora%2Fcodegen%401.0.0-alpha.94) (2026-08-07)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.69
* **@lunora/agent:** upgraded to 1.0.0-alpha.44
* **@lunora/container:** upgraded to 1.0.0-alpha.25
* **@lunora/errors:** upgraded to 1.0.0-alpha.16
* **@lunora/queue:** upgraded to 1.0.0-alpha.20
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.23
* **@lunora/values:** upgraded to 1.0.0-alpha.21
* **@lunora/workflow:** upgraded to 1.0.0-alpha.23
* **@lunora/do:** upgraded to 1.0.0-alpha.71
* **@lunora/server:** upgraded to 1.0.0-alpha.64
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.14

## @lunora/codegen [1.0.0-alpha.93](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.92...%40lunora%2Fcodegen%401.0.0-alpha.93) (2026-08-07)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.68
* **@lunora/agent:** upgraded to 1.0.0-alpha.43
* **@lunora/container:** upgraded to 1.0.0-alpha.24
* **@lunora/errors:** upgraded to 1.0.0-alpha.15
* **@lunora/queue:** upgraded to 1.0.0-alpha.19
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.22
* **@lunora/values:** upgraded to 1.0.0-alpha.20
* **@lunora/workflow:** upgraded to 1.0.0-alpha.22
* **@lunora/do:** upgraded to 1.0.0-alpha.70
* **@lunora/server:** upgraded to 1.0.0-alpha.63
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.13

## @lunora/codegen [1.0.0-alpha.92](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.91...%40lunora%2Fcodegen%401.0.0-alpha.92) (2026-08-04)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.42

## @lunora/codegen [1.0.0-alpha.91](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.90...%40lunora%2Fcodegen%401.0.0-alpha.91) (2026-08-04)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.69
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.12

## @lunora/codegen [1.0.0-alpha.90](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.89...%40lunora%2Fcodegen%401.0.0-alpha.90) (2026-08-04)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.67
* **@lunora/agent:** upgraded to 1.0.0-alpha.41
* **@lunora/container:** upgraded to 1.0.0-alpha.23
* **@lunora/errors:** upgraded to 1.0.0-alpha.14
* **@lunora/platform:** upgraded to 1.0.0-alpha.6
* **@lunora/queue:** upgraded to 1.0.0-alpha.18
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.21
* **@lunora/values:** upgraded to 1.0.0-alpha.19
* **@lunora/workflow:** upgraded to 1.0.0-alpha.21
* **@lunora/do:** upgraded to 1.0.0-alpha.68
* **@lunora/server:** upgraded to 1.0.0-alpha.62
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.11

## @lunora/codegen [1.0.0-alpha.89](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.88...%40lunora%2Fcodegen%401.0.0-alpha.89) (2026-08-04)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.66
* **@lunora/agent:** upgraded to 1.0.0-alpha.40
* **@lunora/values:** upgraded to 1.0.0-alpha.18
* **@lunora/workflow:** upgraded to 1.0.0-alpha.20
* **@lunora/server:** upgraded to 1.0.0-alpha.61

## @lunora/codegen [1.0.0-alpha.88](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.87...%40lunora%2Fcodegen%401.0.0-alpha.88) (2026-08-04)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.65
* **@lunora/container:** upgraded to 1.0.0-alpha.22

## @lunora/codegen [1.0.0-alpha.87](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.86...%40lunora%2Fcodegen%401.0.0-alpha.87) (2026-08-04)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.64
* **@lunora/agent:** upgraded to 1.0.0-alpha.39
* **@lunora/container:** upgraded to 1.0.0-alpha.21
* **@lunora/errors:** upgraded to 1.0.0-alpha.13
* **@lunora/platform:** upgraded to 1.0.0-alpha.5
* **@lunora/queue:** upgraded to 1.0.0-alpha.17
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.20
* **@lunora/values:** upgraded to 1.0.0-alpha.17
* **@lunora/workflow:** upgraded to 1.0.0-alpha.19
* **@lunora/do:** upgraded to 1.0.0-alpha.67
* **@lunora/server:** upgraded to 1.0.0-alpha.60
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.10

## @lunora/codegen [1.0.0-alpha.86](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.85...%40lunora%2Fcodegen%401.0.0-alpha.86) (2026-08-03)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.63
* **@lunora/agent:** upgraded to 1.0.0-alpha.38
* **@lunora/values:** upgraded to 1.0.0-alpha.16
* **@lunora/workflow:** upgraded to 1.0.0-alpha.18
* **@lunora/server:** upgraded to 1.0.0-alpha.59

## @lunora/codegen [1.0.0-alpha.85](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.84...%40lunora%2Fcodegen%401.0.0-alpha.85) (2026-08-02)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.62
* **@lunora/agent:** upgraded to 1.0.0-alpha.37
* **@lunora/platform:** upgraded to 1.0.0-alpha.4
* **@lunora/queue:** upgraded to 1.0.0-alpha.16
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.19
* **@lunora/do:** upgraded to 1.0.0-alpha.64
* **@lunora/server:** upgraded to 1.0.0-alpha.58
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.7

## @lunora/codegen [1.0.0-alpha.84](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.83...%40lunora%2Fcodegen%401.0.0-alpha.84) (2026-08-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.63

## @lunora/codegen [1.0.0-alpha.83](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.82...%40lunora%2Fcodegen%401.0.0-alpha.83) (2026-08-02)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.61
* **@lunora/agent:** upgraded to 1.0.0-alpha.36
* **@lunora/do:** upgraded to 1.0.0-alpha.62
* **@lunora/server:** upgraded to 1.0.0-alpha.57

## @lunora/codegen [1.0.0-alpha.82](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.81...%40lunora%2Fcodegen%401.0.0-alpha.82) (2026-07-31)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.60
* **@lunora/agent:** upgraded to 1.0.0-alpha.35
* **@lunora/do:** upgraded to 1.0.0-alpha.61
* **@lunora/server:** upgraded to 1.0.0-alpha.56
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.4

## @lunora/codegen [1.0.0-alpha.81](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.80...%40lunora%2Fcodegen%401.0.0-alpha.81) (2026-07-31)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.59
* **@lunora/agent:** upgraded to 1.0.0-alpha.34
* **@lunora/container:** upgraded to 1.0.0-alpha.18
* **@lunora/errors:** upgraded to 1.0.0-alpha.10
* **@lunora/queue:** upgraded to 1.0.0-alpha.13
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.16
* **@lunora/values:** upgraded to 1.0.0-alpha.13
* **@lunora/workflow:** upgraded to 1.0.0-alpha.15
* **@lunora/do:** upgraded to 1.0.0-alpha.60
* **@lunora/server:** upgraded to 1.0.0-alpha.55
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.3

## @lunora/codegen [1.0.0-alpha.80](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.79...%40lunora%2Fcodegen%401.0.0-alpha.80) (2026-07-31)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.58
* **@lunora/agent:** upgraded to 1.0.0-alpha.33
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.15
* **@lunora/do:** upgraded to 1.0.0-alpha.59
* **@lunora/server:** upgraded to 1.0.0-alpha.54
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.2

## @lunora/codegen [1.0.0-alpha.79](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.78...%40lunora%2Fcodegen%401.0.0-alpha.79) (2026-07-30)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.57
* **@lunora/agent:** upgraded to 1.0.0-alpha.32
* **@lunora/platform:** upgraded to 1.0.0-alpha.1
* **@lunora/queue:** upgraded to 1.0.0-alpha.12
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.14
* **@lunora/do:** upgraded to 1.0.0-alpha.58
* **@lunora/server:** upgraded to 1.0.0-alpha.53
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.1

## @lunora/codegen [1.0.0-alpha.78](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.77...%40lunora%2Fcodegen%401.0.0-alpha.78) (2026-07-30)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.56

## @lunora/codegen [1.0.0-alpha.77](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.76...%40lunora%2Fcodegen%401.0.0-alpha.77) (2026-07-30)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.55
* **@lunora/agent:** upgraded to 1.0.0-alpha.31
* **@lunora/do:** upgraded to 1.0.0-alpha.56
* **@lunora/server:** upgraded to 1.0.0-alpha.52

## @lunora/codegen [1.0.0-alpha.76](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.75...%40lunora%2Fcodegen%401.0.0-alpha.76) (2026-07-29)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.55

## @lunora/codegen [1.0.0-alpha.75](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.74...%40lunora%2Fcodegen%401.0.0-alpha.75) (2026-07-28)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.54
* **@lunora/agent:** upgraded to 1.0.0-alpha.30
* **@lunora/container:** upgraded to 1.0.0-alpha.17
* **@lunora/errors:** upgraded to 1.0.0-alpha.9
* **@lunora/queue:** upgraded to 1.0.0-alpha.11
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.13
* **@lunora/values:** upgraded to 1.0.0-alpha.12
* **@lunora/workflow:** upgraded to 1.0.0-alpha.14
* **@lunora/do:** upgraded to 1.0.0-alpha.53
* **@lunora/server:** upgraded to 1.0.0-alpha.51

## @lunora/codegen [1.0.0-alpha.74](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.73...%40lunora%2Fcodegen%401.0.0-alpha.74) (2026-07-28)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.53
* **@lunora/agent:** upgraded to 1.0.0-alpha.29
* **@lunora/server:** upgraded to 1.0.0-alpha.50

## @lunora/codegen [1.0.0-alpha.73](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.72...%40lunora%2Fcodegen%401.0.0-alpha.73) (2026-07-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.52
* **@lunora/agent:** upgraded to 1.0.0-alpha.28
* **@lunora/server:** upgraded to 1.0.0-alpha.49

## @lunora/codegen [1.0.0-alpha.72](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.71...%40lunora%2Fcodegen%401.0.0-alpha.72) (2026-07-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.51
* **@lunora/agent:** upgraded to 1.0.0-alpha.27
* **@lunora/server:** upgraded to 1.0.0-alpha.48

## @lunora/codegen [1.0.0-alpha.71](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.70...%40lunora%2Fcodegen%401.0.0-alpha.71) (2026-07-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.50
* **@lunora/agent:** upgraded to 1.0.0-alpha.26
* **@lunora/do:** upgraded to 1.0.0-alpha.52
* **@lunora/server:** upgraded to 1.0.0-alpha.47

## @lunora/codegen [1.0.0-alpha.70](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.69...%40lunora%2Fcodegen%401.0.0-alpha.70) (2026-07-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.49
* **@lunora/agent:** upgraded to 1.0.0-alpha.25
* **@lunora/server:** upgraded to 1.0.0-alpha.46

## @lunora/codegen [1.0.0-alpha.69](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.68...%40lunora%2Fcodegen%401.0.0-alpha.69) (2026-07-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.48
* **@lunora/agent:** upgraded to 1.0.0-alpha.24
* **@lunora/do:** upgraded to 1.0.0-alpha.51
* **@lunora/server:** upgraded to 1.0.0-alpha.45

## @lunora/codegen [1.0.0-alpha.68](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.67...%40lunora%2Fcodegen%401.0.0-alpha.68) (2026-07-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.47
* **@lunora/agent:** upgraded to 1.0.0-alpha.23
* **@lunora/do:** upgraded to 1.0.0-alpha.50
* **@lunora/server:** upgraded to 1.0.0-alpha.44

## @lunora/codegen [1.0.0-alpha.67](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.66...%40lunora%2Fcodegen%401.0.0-alpha.67) (2026-07-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.46
* **@lunora/agent:** upgraded to 1.0.0-alpha.22
* **@lunora/server:** upgraded to 1.0.0-alpha.43

## @lunora/codegen [1.0.0-alpha.66](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.65...%40lunora%2Fcodegen%401.0.0-alpha.66) (2026-07-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.45
* **@lunora/agent:** upgraded to 1.0.0-alpha.21
* **@lunora/server:** upgraded to 1.0.0-alpha.42

## @lunora/codegen [1.0.0-alpha.65](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.64...%40lunora%2Fcodegen%401.0.0-alpha.65) (2026-07-27)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.44
* **@lunora/agent:** upgraded to 1.0.0-alpha.20
* **@lunora/server:** upgraded to 1.0.0-alpha.41

## @lunora/codegen [1.0.0-alpha.64](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.63...%40lunora%2Fcodegen%401.0.0-alpha.64) (2026-07-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.43
* **@lunora/agent:** upgraded to 1.0.0-alpha.19
* **@lunora/server:** upgraded to 1.0.0-alpha.40

## @lunora/codegen [1.0.0-alpha.63](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.62...%40lunora%2Fcodegen%401.0.0-alpha.63) (2026-07-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.42
* **@lunora/agent:** upgraded to 1.0.0-alpha.18
* **@lunora/server:** upgraded to 1.0.0-alpha.39

## @lunora/codegen [1.0.0-alpha.62](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.61...%40lunora%2Fcodegen%401.0.0-alpha.62) (2026-07-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.41
* **@lunora/agent:** upgraded to 1.0.0-alpha.17
* **@lunora/server:** upgraded to 1.0.0-alpha.38

## @lunora/codegen [1.0.0-alpha.61](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.60...%40lunora%2Fcodegen%401.0.0-alpha.61) (2026-07-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.40
* **@lunora/agent:** upgraded to 1.0.0-alpha.16
* **@lunora/do:** upgraded to 1.0.0-alpha.49
* **@lunora/server:** upgraded to 1.0.0-alpha.37

## @lunora/codegen [1.0.0-alpha.60](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.59...%40lunora%2Fcodegen%401.0.0-alpha.60) (2026-07-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.39
* **@lunora/agent:** upgraded to 1.0.0-alpha.15
* **@lunora/do:** upgraded to 1.0.0-alpha.48
* **@lunora/server:** upgraded to 1.0.0-alpha.36

## @lunora/codegen [1.0.0-alpha.59](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.58...%40lunora%2Fcodegen%401.0.0-alpha.59) (2026-07-26)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.38
* **@lunora/agent:** upgraded to 1.0.0-alpha.14
* **@lunora/server:** upgraded to 1.0.0-alpha.35

## @lunora/codegen [1.0.0-alpha.58](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.57...%40lunora%2Fcodegen%401.0.0-alpha.58) (2026-07-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.37
* **@lunora/agent:** upgraded to 1.0.0-alpha.13
* **@lunora/server:** upgraded to 1.0.0-alpha.34

## @lunora/codegen [1.0.0-alpha.57](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.56...%40lunora%2Fcodegen%401.0.0-alpha.57) (2026-07-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.36
* **@lunora/agent:** upgraded to 1.0.0-alpha.12
* **@lunora/do:** upgraded to 1.0.0-alpha.46
* **@lunora/server:** upgraded to 1.0.0-alpha.33

## @lunora/codegen [1.0.0-alpha.56](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.55...%40lunora%2Fcodegen%401.0.0-alpha.56) (2026-07-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.35
* **@lunora/agent:** upgraded to 1.0.0-alpha.11
* **@lunora/do:** upgraded to 1.0.0-alpha.45
* **@lunora/server:** upgraded to 1.0.0-alpha.32

## @lunora/codegen [1.0.0-alpha.55](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.54...%40lunora%2Fcodegen%401.0.0-alpha.55) (2026-07-25)

## @lunora/codegen [1.0.0-alpha.54](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.53...%40lunora%2Fcodegen%401.0.0-alpha.54) (2026-07-25)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.34
* **@lunora/agent:** upgraded to 1.0.0-alpha.10
* **@lunora/container:** upgraded to 1.0.0-alpha.16
* **@lunora/errors:** upgraded to 1.0.0-alpha.8
* **@lunora/queue:** upgraded to 1.0.0-alpha.10
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.12
* **@lunora/values:** upgraded to 1.0.0-alpha.11
* **@lunora/workflow:** upgraded to 1.0.0-alpha.13
* **@lunora/do:** upgraded to 1.0.0-alpha.44
* **@lunora/server:** upgraded to 1.0.0-alpha.31

## @lunora/codegen [1.0.0-alpha.53](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.52...%40lunora%2Fcodegen%401.0.0-alpha.53) (2026-07-24)


### Dependencies

* **@lunora/container:** upgraded to 1.0.0-alpha.15
* **@lunora/do:** upgraded to 1.0.0-alpha.43

## @lunora/codegen [1.0.0-alpha.52](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.51...%40lunora%2Fcodegen%401.0.0-alpha.52) (2026-07-23)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.33
* **@lunora/agent:** upgraded to 1.0.0-alpha.9
* **@lunora/values:** upgraded to 1.0.0-alpha.10
* **@lunora/workflow:** upgraded to 1.0.0-alpha.12
* **@lunora/server:** upgraded to 1.0.0-alpha.30

## @lunora/codegen [1.0.0-alpha.51](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.50...%40lunora%2Fcodegen%401.0.0-alpha.51) (2026-07-22)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.8

## @lunora/codegen [1.0.0-alpha.50](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.49...%40lunora%2Fcodegen%401.0.0-alpha.50) (2026-07-22)


### Dependencies

* **@lunora/agent:** upgraded to 1.0.0-alpha.7

## @lunora/codegen [1.0.0-alpha.49](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.48...%40lunora%2Fcodegen%401.0.0-alpha.49) (2026-07-21)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.37

## @lunora/codegen [1.0.0-alpha.48](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.47...%40lunora%2Fcodegen%401.0.0-alpha.48) (2026-07-21)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.32
* **@lunora/agent:** upgraded to 1.0.0-alpha.6
* **@lunora/do:** upgraded to 1.0.0-alpha.35
* **@lunora/server:** upgraded to 1.0.0-alpha.29

## @lunora/codegen [1.0.0-alpha.47](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.46...%40lunora%2Fcodegen%401.0.0-alpha.47) (2026-07-20)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.31
* **@lunora/agent:** upgraded to 1.0.0-alpha.5
* **@lunora/container:** upgraded to 1.0.0-alpha.13
* **@lunora/errors:** upgraded to 1.0.0-alpha.6
* **@lunora/queue:** upgraded to 1.0.0-alpha.9
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.11
* **@lunora/values:** upgraded to 1.0.0-alpha.9
* **@lunora/workflow:** upgraded to 1.0.0-alpha.11
* **@lunora/do:** upgraded to 1.0.0-alpha.34
* **@lunora/server:** upgraded to 1.0.0-alpha.28

## @lunora/codegen [1.0.0-alpha.46](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.45...%40lunora%2Fcodegen%401.0.0-alpha.46) (2026-07-19)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.30
* **@lunora/agent:** upgraded to 1.0.0-alpha.4
* **@lunora/do:** upgraded to 1.0.0-alpha.33
* **@lunora/server:** upgraded to 1.0.0-alpha.27

## @lunora/codegen [1.0.0-alpha.45](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.44...%40lunora%2Fcodegen%401.0.0-alpha.45) (2026-07-18)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.29
* **@lunora/agent:** upgraded to 1.0.0-alpha.3
* **@lunora/do:** upgraded to 1.0.0-alpha.32
* **@lunora/server:** upgraded to 1.0.0-alpha.26

## @lunora/codegen [1.0.0-alpha.44](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.43...%40lunora%2Fcodegen%401.0.0-alpha.44) (2026-07-17)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.28
* **@lunora/agent:** upgraded to 1.0.0-alpha.2
* **@lunora/container:** upgraded to 1.0.0-alpha.12
* **@lunora/errors:** upgraded to 1.0.0-alpha.5
* **@lunora/queue:** upgraded to 1.0.0-alpha.8
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.10
* **@lunora/values:** upgraded to 1.0.0-alpha.8
* **@lunora/workflow:** upgraded to 1.0.0-alpha.10
* **@lunora/do:** upgraded to 1.0.0-alpha.31
* **@lunora/server:** upgraded to 1.0.0-alpha.25

## @lunora/codegen [1.0.0-alpha.43](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.42...%40lunora%2Fcodegen%401.0.0-alpha.43) (2026-07-13)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.27
* **@lunora/agent:** upgraded to 1.0.0-alpha.1
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.9
* **@lunora/do:** upgraded to 1.0.0-alpha.29
* **@lunora/server:** upgraded to 1.0.0-alpha.24

## @lunora/codegen [1.0.0-alpha.42](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.41...%40lunora%2Fcodegen%401.0.0-alpha.42) (2026-07-12)


### Dependencies

* **@lunora/container:** upgraded to 1.0.0-alpha.11
* **@lunora/do:** upgraded to 1.0.0-alpha.28

## @lunora/codegen [1.0.0-alpha.41](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.40...%40lunora%2Fcodegen%401.0.0-alpha.41) (2026-07-11)


### Dependencies

* **@lunora/container:** upgraded to 1.0.0-alpha.10

## @lunora/codegen [1.0.0-alpha.40](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.39...%40lunora%2Fcodegen%401.0.0-alpha.40) (2026-07-11)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.26
* **@lunora/container:** upgraded to 1.0.0-alpha.9
* **@lunora/errors:** upgraded to 1.0.0-alpha.4
* **@lunora/queue:** upgraded to 1.0.0-alpha.7
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.8
* **@lunora/values:** upgraded to 1.0.0-alpha.7
* **@lunora/workflow:** upgraded to 1.0.0-alpha.9
* **@lunora/do:** upgraded to 1.0.0-alpha.27
* **@lunora/server:** upgraded to 1.0.0-alpha.23

## @lunora/codegen [1.0.0-alpha.39](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.38...%40lunora%2Fcodegen%401.0.0-alpha.39) (2026-07-10)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.25
* **@lunora/server:** upgraded to 1.0.0-alpha.22

## @lunora/codegen [1.0.0-alpha.38](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.37...%40lunora%2Fcodegen%401.0.0-alpha.38) (2026-07-08)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.24
* **@lunora/container:** upgraded to 1.0.0-alpha.8
* **@lunora/errors:** upgraded to 1.0.0-alpha.3
* **@lunora/queue:** upgraded to 1.0.0-alpha.6
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.7
* **@lunora/values:** upgraded to 1.0.0-alpha.6
* **@lunora/workflow:** upgraded to 1.0.0-alpha.8
* **@lunora/do:** upgraded to 1.0.0-alpha.26
* **@lunora/server:** upgraded to 1.0.0-alpha.21

## @lunora/codegen [1.0.0-alpha.37](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.36...%40lunora%2Fcodegen%401.0.0-alpha.37) (2026-07-08)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.23
* **@lunora/server:** upgraded to 1.0.0-alpha.20

## @lunora/codegen [1.0.0-alpha.36](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.35...%40lunora%2Fcodegen%401.0.0-alpha.36) (2026-07-07)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.22
* **@lunora/server:** upgraded to 1.0.0-alpha.18

## @lunora/codegen [1.0.0-alpha.35](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.34...%40lunora%2Fcodegen%401.0.0-alpha.35) (2026-07-06)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.21

## @lunora/codegen [1.0.0-alpha.34](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.33...%40lunora%2Fcodegen%401.0.0-alpha.34) (2026-07-04)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.20
* **@lunora/container:** upgraded to 1.0.0-alpha.7
* **@lunora/errors:** upgraded to 1.0.0-alpha.2
* **@lunora/queue:** upgraded to 1.0.0-alpha.5
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.6
* **@lunora/values:** upgraded to 1.0.0-alpha.5
* **@lunora/workflow:** upgraded to 1.0.0-alpha.7
* **@lunora/do:** upgraded to 1.0.0-alpha.24
* **@lunora/server:** upgraded to 1.0.0-alpha.17

## @lunora/codegen [1.0.0-alpha.33](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.32...%40lunora%2Fcodegen%401.0.0-alpha.33) (2026-07-04)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.19

## @lunora/codegen [1.0.0-alpha.32](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.31...%40lunora%2Fcodegen%401.0.0-alpha.32) (2026-07-04)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.18
* **@lunora/server:** upgraded to 1.0.0-alpha.16

## @lunora/codegen [1.0.0-alpha.31](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.30...%40lunora%2Fcodegen%401.0.0-alpha.31) (2026-07-04)


### Dependencies

* **@lunora/queue:** upgraded to 1.0.0-alpha.4
* **@lunora/do:** upgraded to 1.0.0-alpha.23

## @lunora/codegen [1.0.0-alpha.30](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.29...%40lunora%2Fcodegen%401.0.0-alpha.30) (2026-07-03)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.17
* **@lunora/server:** upgraded to 1.0.0-alpha.15

## @lunora/codegen [1.0.0-alpha.29](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.28...%40lunora%2Fcodegen%401.0.0-alpha.29) (2026-07-03)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.16
* **@lunora/container:** upgraded to 1.0.0-alpha.6
* **@lunora/errors:** upgraded to 1.0.0-alpha.1
* **@lunora/queue:** upgraded to 1.0.0-alpha.3
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.5
* **@lunora/values:** upgraded to 1.0.0-alpha.4
* **@lunora/workflow:** upgraded to 1.0.0-alpha.6
* **@lunora/do:** upgraded to 1.0.0-alpha.22
* **@lunora/server:** upgraded to 1.0.0-alpha.14

## @lunora/codegen [1.0.0-alpha.28](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.27...%40lunora%2Fcodegen%401.0.0-alpha.28) (2026-07-03)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.21

## @lunora/codegen [1.0.0-alpha.27](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.26...%40lunora%2Fcodegen%401.0.0-alpha.27) (2026-07-03)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.15
* **@lunora/do:** upgraded to 1.0.0-alpha.20
* **@lunora/server:** upgraded to 1.0.0-alpha.13

## @lunora/codegen [1.0.0-alpha.26](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.25...%40lunora%2Fcodegen%401.0.0-alpha.26) (2026-07-02)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.19

## @lunora/codegen [1.0.0-alpha.25](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.24...%40lunora%2Fcodegen%401.0.0-alpha.25) (2026-07-02)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.14
* **@lunora/queue:** upgraded to 1.0.0-alpha.2
* **@lunora/do:** upgraded to 1.0.0-alpha.18
* **@lunora/server:** upgraded to 1.0.0-alpha.12

## @lunora/codegen [1.0.0-alpha.24](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.23...%40lunora%2Fcodegen%401.0.0-alpha.24) (2026-07-02)


### Dependencies

* **@lunora/workflow:** upgraded to 1.0.0-alpha.5
* **@lunora/do:** upgraded to 1.0.0-alpha.17

## @lunora/codegen [1.0.0-alpha.23](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.22...%40lunora%2Fcodegen%401.0.0-alpha.23) (2026-07-02)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.13
* **@lunora/server:** upgraded to 1.0.0-alpha.11

## @lunora/codegen [1.0.0-alpha.22](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.21...%40lunora%2Fcodegen%401.0.0-alpha.22) (2026-07-02)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.12
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.4
* **@lunora/do:** upgraded to 1.0.0-alpha.16
* **@lunora/server:** upgraded to 1.0.0-alpha.10

## @lunora/codegen [1.0.0-alpha.21](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.20...%40lunora%2Fcodegen%401.0.0-alpha.21) (2026-07-02)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.11
* **@lunora/do:** upgraded to 1.0.0-alpha.15
* **@lunora/server:** upgraded to 1.0.0-alpha.9

## @lunora/codegen [1.0.0-alpha.20](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.19...%40lunora%2Fcodegen%401.0.0-alpha.20) (2026-07-01)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.10
* **@lunora/do:** upgraded to 1.0.0-alpha.14
* **@lunora/server:** upgraded to 1.0.0-alpha.8

## @lunora/codegen [1.0.0-alpha.19](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.18...%40lunora%2Fcodegen%401.0.0-alpha.19) (2026-06-30)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.9
* **@lunora/workflow:** upgraded to 1.0.0-alpha.4
* **@lunora/do:** upgraded to 1.0.0-alpha.12

## @lunora/codegen [1.0.0-alpha.18](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.17...%40lunora%2Fcodegen%401.0.0-alpha.18) (2026-06-30)

## @lunora/codegen [1.0.0-alpha.17](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.16...%40lunora%2Fcodegen%401.0.0-alpha.17) (2026-06-30)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.8
* **@lunora/do:** upgraded to 1.0.0-alpha.9
* **@lunora/server:** upgraded to 1.0.0-alpha.7

## @lunora/codegen [1.0.0-alpha.16](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.15...%40lunora%2Fcodegen%401.0.0-alpha.16) (2026-06-29)


### Dependencies

* **@lunora/container:** upgraded to 1.0.0-alpha.5

## @lunora/codegen [1.0.0-alpha.15](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.14...%40lunora%2Fcodegen%401.0.0-alpha.15) (2026-06-29)


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.8

## @lunora/codegen [1.0.0-alpha.14](https://github.com/anolilab/lunora/compare/%40lunora%2Fcodegen%401.0.0-alpha.13...%40lunora%2Fcodegen%401.0.0-alpha.14) (2026-06-29)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.7
* **@lunora/server:** upgraded to 1.0.0-alpha.6

## @lunora/codegen [1.0.0-alpha.13](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.12...@lunora/codegen@1.0.0-alpha.13) (2026-06-28)

### Features

* **vite:** error-overlay solution finders ([#42](https://github.com/anolilab/lunora/issues/42)) ([33097e2](https://github.com/anolilab/lunora/commit/33097e2d5638b3e924c506eb5e161e9a20ea6f6f))

## @lunora/codegen [1.0.0-alpha.12](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.11...@lunora/codegen@1.0.0-alpha.12) (2026-06-28)

### Features

* **container:** close Cloudflare Container feature gaps ([#36](https://github.com/anolilab/lunora/issues/36)) ([0246176](https://github.com/anolilab/lunora/commit/02461764873b47d51fb55dbd12bc784bcf9dad42)), closes [28/#178](https://github.com/28/lunora/issues/178) [cloudflare/containers#30](https://github.com/cloudflare/containers/issues/30) [cloudflare/containers#147](https://github.com/cloudflare/containers/issues/147) [cloudflare/containers#147](https://github.com/cloudflare/containers/issues/147) [cloudflare/containers#135](https://github.com/cloudflare/containers/issues/135)

### Documentation

* fix package doc bugs and dead cross-links ([205d74c](https://github.com/anolilab/lunora/commit/205d74c3b730e201e822141191b45015f303336b))


### Dependencies

* **@lunora/container:** upgraded to 1.0.0-alpha.4

## @lunora/codegen [1.0.0-alpha.11](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.10...@lunora/codegen@1.0.0-alpha.11) (2026-06-27)

### Features

* **queue:** add queues, pipelines, secrets bindings + studio queues page ([#30](https://github.com/anolilab/lunora/issues/30)) ([131460c](https://github.com/anolilab/lunora/commit/131460c5826f2ef600fa0ef81248ede91835dd0c)), closes [#29](https://github.com/anolilab/lunora/issues/29) [#31](https://github.com/anolilab/lunora/issues/31) [visulima#714](https://github.com/visulima/visulima/issues/714)


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.6
* **@lunora/container:** upgraded to 1.0.0-alpha.3
* **@lunora/queue:** upgraded to 1.0.0-alpha.1
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.3
* **@lunora/values:** upgraded to 1.0.0-alpha.3
* **@lunora/workflow:** upgraded to 1.0.0-alpha.3
* **@lunora/do:** upgraded to 1.0.0-alpha.6
* **@lunora/server:** upgraded to 1.0.0-alpha.5

## @lunora/codegen [1.0.0-alpha.10](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.9...@lunora/codegen@1.0.0-alpha.10) (2026-06-27)

### Features

* **server:** pin durable objects to a data-residency jurisdiction ([#29](https://github.com/anolilab/lunora/issues/29)) ([0fcdc94](https://github.com/anolilab/lunora/commit/0fcdc94a836ea1b54a0eba78b6926de52aa3a767))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.5
* **@lunora/container:** upgraded to 1.0.0-alpha.2
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.2
* **@lunora/server:** upgraded to 1.0.0-alpha.4

## @lunora/codegen [1.0.0-alpha.9](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.8...@lunora/codegen@1.0.0-alpha.9) (2026-06-27)

### Features

* extending db  ([#32](https://github.com/anolilab/lunora/issues/32)) ([6b77a16](https://github.com/anolilab/lunora/commit/6b77a16996e6aa59c19c801c3ea18004deccd6dc))

### Performance Improvements

* **runtime:** skip route lookup when no custom routes ([#33](https://github.com/anolilab/lunora/issues/33)) ([e829b9b](https://github.com/anolilab/lunora/commit/e829b9b7d2a5c8a9f533f91706cdae8dd75b564d))

### Miscellaneous Chores

* update our og pacakge image ([63e6811](https://github.com/anolilab/lunora/commit/63e6811e2dfb94bc2cc38c05292b527e884660b5))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.4
* **@lunora/values:** upgraded to 1.0.0-alpha.2
* **@lunora/workflow:** upgraded to 1.0.0-alpha.2
* **@lunora/do:** upgraded to 1.0.0-alpha.5
* **@lunora/server:** upgraded to 1.0.0-alpha.3

## @lunora/codegen [1.0.0-alpha.8](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.7...@lunora/codegen@1.0.0-alpha.8) (2026-06-26)

### Bug Fixes

* **codegen:** pinpoint cron and migration errors to file:line ([7afadd3](https://github.com/anolilab/lunora/commit/7afadd3afce300df091aaf0d0a155a1d2ce4b8ac))

### Performance Improvements

* **codegen:** add opt-in codegen timing instrumentation ([9443e7f](https://github.com/anolilab/lunora/commit/9443e7f642f2081c086626e64a4f754ed8f65e19))

## @lunora/codegen [1.0.0-alpha.7](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.6...@lunora/codegen@1.0.0-alpha.7) (2026-06-25)

### Bug Fixes

* **codegen:** resolve const table names in insert discovery ([37c97e7](https://github.com/anolilab/lunora/commit/37c97e71e1787a398a709a0ed5790ced05e00e62))

## @lunora/codegen [1.0.0-alpha.6](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.5...@lunora/codegen@1.0.0-alpha.6) (2026-06-25)

### Features

* **codegen:** resolve node_modules schema extensions ([3b8d7e9](https://github.com/anolilab/lunora/commit/3b8d7e9b42b9778b64291e795c2f8e943d57fbab))

## @lunora/codegen [1.0.0-alpha.5](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.4...@lunora/codegen@1.0.0-alpha.5) (2026-06-25)

### Features

* **codegen:** resolve definePlugin schema extensions ([63414fc](https://github.com/anolilab/lunora/commit/63414fcc288eedada05cf72d74e2fe12c157b9db))

## @lunora/codegen [1.0.0-alpha.4](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.3...@lunora/codegen@1.0.0-alpha.4) (2026-06-25)

### Features

* **codegen:** emit deterministic ctx.now ([9e190cf](https://github.com/anolilab/lunora/commit/9e190cf0dc10bfa0785421bcc45fe32653f0388b))

### Bug Fixes

* **codegen:** detect aliased rate-limit .use() ([7c9e0de](https://github.com/anolilab/lunora/commit/7c9e0ded8686fbbfc46fa245cef1732b37404779))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.3
* **@lunora/server:** upgraded to 1.0.0-alpha.2

## @lunora/codegen [1.0.0-alpha.3](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.2...@lunora/codegen@1.0.0-alpha.3) (2026-06-24)

### Features

* **r2sql:** typed R2 SQL client with window functions, DISTINCT and set ops ([#26](https://github.com/anolilab/lunora/issues/26)) ([fe9546b](https://github.com/anolilab/lunora/commit/fe9546bb3473875d47939bf93e6fbb81084a07aa))

### Miscellaneous Chores

* **deps:** wire fallow into every package ([896a81d](https://github.com/anolilab/lunora/commit/896a81d39a064293234bba3b734cde1036e81a67))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.2
* **@lunora/do:** upgraded to 1.0.0-alpha.4

## @lunora/codegen [1.0.0-alpha.2](https://github.com/anolilab/lunora/compare/@lunora/codegen@1.0.0-alpha.1...@lunora/codegen@1.0.0-alpha.2) (2026-06-22)

### Bug Fixes

* **bench:** seed CodSpeed benches in beforeAll, not top-level await ([3964f8a](https://github.com/anolilab/lunora/commit/3964f8aa241e4fac0a24236d693647144f0ea825))


### Dependencies

* **@lunora/do:** upgraded to 1.0.0-alpha.2

## @lunora/codegen 1.0.0-alpha.1 (2026-06-21)

### Features

* publish all packages publicly for the initial alpha release ([91781b4](https://github.com/anolilab/lunora/commit/91781b485bf7a9891805c6851fe393de5f87ef40))

### Miscellaneous Chores

* lunora start ([786b573](https://github.com/anolilab/lunora/commit/786b5735d986bca4df64ccf642273a085bf7d574))
* normalize package.json key order ([d7a25f0](https://github.com/anolilab/lunora/commit/d7a25f00e0f665dd113ad17e98081b9bd69a1989))


### Dependencies

* **@lunora/advisor:** upgraded to 1.0.0-alpha.1
* **@lunora/container:** upgraded to 1.0.0-alpha.1
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.1
* **@lunora/values:** upgraded to 1.0.0-alpha.1
* **@lunora/workflow:** upgraded to 1.0.0-alpha.1
* **@lunora/do:** upgraded to 1.0.0-alpha.1
* **@lunora/server:** upgraded to 1.0.0-alpha.1
