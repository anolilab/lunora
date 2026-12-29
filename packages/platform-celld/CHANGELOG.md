## @lunora/platform-celld [0.1.0-alpha.4](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@0.1.0-alpha.3...@lunora/platform-celld@0.1.0-alpha.4) (2026-12-29)

- fix!: correct misreported failures and remove unused and duplicate code (#2361)

## @lunora/platform-celld [0.1.0-alpha.3](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@0.1.0-alpha.2...@lunora/platform-celld@0.1.0-alpha.3) (2026-12-26)

- fix(codegen,config): sort generated names by code unit, not by the machine's locale (#2297)

## @lunora/platform-celld [0.1.0-alpha.2](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@0.1.0-alpha.1...@lunora/platform-celld@0.1.0-alpha.2) (2026-12-23)

- fix(do): run streams on relay-held sockets against the shard's data (#2197)

## @lunora/platform-celld [0.1.0-alpha.1](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@0.1.0-alpha.0...@lunora/platform-celld@0.1.0-alpha.1) (2026-12-23)

- feat(release)!: version the experimental tier 0.x and make channel cuts work (#2155)

## @lunora/platform-celld [1.0.0-alpha.49](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.48...@lunora/platform-celld@1.0.0-alpha.49) (2026-12-22)

- build(deps)!: update dependencies and fix all audit findings (#2113)

## @lunora/platform-celld [1.0.0-alpha.48](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.47...@lunora/platform-celld@1.0.0-alpha.48) (2026-12-22)

- release every package

## @lunora/platform-celld [1.0.0-alpha.47](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.46...@lunora/platform-celld@1.0.0-alpha.47) (2026-12-19)

- feat(live)!: add ctx.live.revoke to end a user's open subscriptions (#1968)

## @lunora/platform-celld [1.0.0-alpha.46](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.45...@lunora/platform-celld@1.0.0-alpha.46) (2026-12-18)

- feat(bindings): read many KV keys in one operation with ctx.kv.getMany (#1942)

## @lunora/platform-celld [1.0.0-alpha.45](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.44...@lunora/platform-celld@1.0.0-alpha.45) (2026-12-05)

- fix: make silent failures loud across packages (#1846)

## @lunora/platform-celld [1.0.0-alpha.44](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.43...@lunora/platform-celld@1.0.0-alpha.44) (2026-11-22)

- Republish with the internal dependency ranges the release commit declares. These tarballs were packed from the manifest read before the version step, so they shipped older floors (an existing lockfile could keep a sibling that lacks what the code imports) and some exact pins such as `@lunora/platform@1.0.0-alpha.80` (installs hold a second copy). The release tool now publishes the versioned manifest (#1666).

## @lunora/platform-celld [1.0.0-alpha.43](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.42...@lunora/platform-celld@1.0.0-alpha.43) (2026-11-18)

- Updated dependency @lunora/platform@1.0.0-alpha.81
- Updated dependency @lunora/platform-cloudflare@1.0.0-alpha.124

## @lunora/platform-celld [1.0.0-alpha.42](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.41...@lunora/platform-celld@1.0.0-alpha.42) (2026-11-03)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.80
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.123
* **@lunora/agent:** upgraded to 1.0.0-alpha.279
* **@lunora/bindings:** upgraded to 1.0.0-alpha.151
* **@lunora/d1:** upgraded to 1.0.0-alpha.231
* **@lunora/do:** upgraded to 1.0.0-alpha.279
* **@lunora/queue:** upgraded to 1.0.0-alpha.143
* **@lunora/runtime:** upgraded to 1.0.0-alpha.274
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.168
* **@lunora/server:** upgraded to 1.0.0-alpha.266
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.185
* **@lunora/storage:** upgraded to 1.0.0-alpha.171

## @lunora/platform-celld [1.0.0-alpha.41](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.40...@lunora/platform-celld@1.0.0-alpha.41) (2026-11-02)


### Dependencies

* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.121
* **@lunora/agent:** upgraded to 1.0.0-alpha.275
* **@lunora/ai:** upgraded to 1.0.0-alpha.163
* **@lunora/bindings:** upgraded to 1.0.0-alpha.149
* **@lunora/container:** upgraded to 1.0.0-alpha.107
* **@lunora/d1:** upgraded to 1.0.0-alpha.230
* **@lunora/do:** upgraded to 1.0.0-alpha.276
* **@lunora/queue:** upgraded to 1.0.0-alpha.141
* **@lunora/runtime:** upgraded to 1.0.0-alpha.271
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.166
* **@lunora/server:** upgraded to 1.0.0-alpha.264
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.183
* **@lunora/storage:** upgraded to 1.0.0-alpha.169

## @lunora/platform-celld [1.0.0-alpha.40](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.39...@lunora/platform-celld@1.0.0-alpha.40) (2026-11-02)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.78
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.120
* **@lunora/agent:** upgraded to 1.0.0-alpha.274
* **@lunora/ai:** upgraded to 1.0.0-alpha.162
* **@lunora/bindings:** upgraded to 1.0.0-alpha.148
* **@lunora/container:** upgraded to 1.0.0-alpha.106
* **@lunora/d1:** upgraded to 1.0.0-alpha.229
* **@lunora/do:** upgraded to 1.0.0-alpha.275
* **@lunora/queue:** upgraded to 1.0.0-alpha.140
* **@lunora/runtime:** upgraded to 1.0.0-alpha.270
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.165
* **@lunora/server:** upgraded to 1.0.0-alpha.263
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.182
* **@lunora/storage:** upgraded to 1.0.0-alpha.168

## @lunora/platform-celld [1.0.0-alpha.39](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.38...@lunora/platform-celld@1.0.0-alpha.39) (2026-11-02)


### Dependencies

* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.119
* **@lunora/agent:** upgraded to 1.0.0-alpha.273
* **@lunora/ai:** upgraded to 1.0.0-alpha.161
* **@lunora/bindings:** upgraded to 1.0.0-alpha.147
* **@lunora/container:** upgraded to 1.0.0-alpha.105
* **@lunora/d1:** upgraded to 1.0.0-alpha.228
* **@lunora/do:** upgraded to 1.0.0-alpha.274
* **@lunora/queue:** upgraded to 1.0.0-alpha.139
* **@lunora/runtime:** upgraded to 1.0.0-alpha.269
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.164
* **@lunora/server:** upgraded to 1.0.0-alpha.262
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.181
* **@lunora/storage:** upgraded to 1.0.0-alpha.167

## @lunora/platform-celld [1.0.0-alpha.38](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.37...@lunora/platform-celld@1.0.0-alpha.38) (2026-10-31)


### Dependencies

* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.118
* **@lunora/agent:** upgraded to 1.0.0-alpha.272
* **@lunora/ai:** upgraded to 1.0.0-alpha.160
* **@lunora/bindings:** upgraded to 1.0.0-alpha.146
* **@lunora/container:** upgraded to 1.0.0-alpha.104
* **@lunora/d1:** upgraded to 1.0.0-alpha.227
* **@lunora/do:** upgraded to 1.0.0-alpha.273
* **@lunora/queue:** upgraded to 1.0.0-alpha.138
* **@lunora/runtime:** upgraded to 1.0.0-alpha.267
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.163
* **@lunora/server:** upgraded to 1.0.0-alpha.261
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.180
* **@lunora/storage:** upgraded to 1.0.0-alpha.166

## @lunora/platform-celld [1.0.0-alpha.37](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.36...@lunora/platform-celld@1.0.0-alpha.37) (2026-10-31)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.77
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.117
* **@lunora/agent:** upgraded to 1.0.0-alpha.269
* **@lunora/ai:** upgraded to 1.0.0-alpha.159
* **@lunora/bindings:** upgraded to 1.0.0-alpha.145
* **@lunora/container:** upgraded to 1.0.0-alpha.103
* **@lunora/d1:** upgraded to 1.0.0-alpha.225
* **@lunora/do:** upgraded to 1.0.0-alpha.271
* **@lunora/queue:** upgraded to 1.0.0-alpha.137
* **@lunora/runtime:** upgraded to 1.0.0-alpha.264
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.162
* **@lunora/server:** upgraded to 1.0.0-alpha.259
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.178
* **@lunora/storage:** upgraded to 1.0.0-alpha.165

## @lunora/platform-celld [1.0.0-alpha.36](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.35...@lunora/platform-celld@1.0.0-alpha.36) (2026-10-29)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.76
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.113
* **@lunora/agent:** upgraded to 1.0.0-alpha.261
* **@lunora/bindings:** upgraded to 1.0.0-alpha.141
* **@lunora/d1:** upgraded to 1.0.0-alpha.218
* **@lunora/do:** upgraded to 1.0.0-alpha.261
* **@lunora/queue:** upgraded to 1.0.0-alpha.132
* **@lunora/runtime:** upgraded to 1.0.0-alpha.253
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.156
* **@lunora/server:** upgraded to 1.0.0-alpha.251
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.170
* **@lunora/storage:** upgraded to 1.0.0-alpha.161

## @lunora/platform-celld [1.0.0-alpha.35](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.34...@lunora/platform-celld@1.0.0-alpha.35) (2026-10-27)


### Dependencies

* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.111
* **@lunora/agent:** upgraded to 1.0.0-alpha.253
* **@lunora/ai:** upgraded to 1.0.0-alpha.148
* **@lunora/bindings:** upgraded to 1.0.0-alpha.137
* **@lunora/container:** upgraded to 1.0.0-alpha.94
* **@lunora/d1:** upgraded to 1.0.0-alpha.212
* **@lunora/do:** upgraded to 1.0.0-alpha.253
* **@lunora/queue:** upgraded to 1.0.0-alpha.130
* **@lunora/runtime:** upgraded to 1.0.0-alpha.245
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.153
* **@lunora/server:** upgraded to 1.0.0-alpha.243
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.164
* **@lunora/storage:** upgraded to 1.0.0-alpha.157

## @lunora/platform-celld [1.0.0-alpha.34](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.33...@lunora/platform-celld@1.0.0-alpha.34) (2026-10-26)


### Dependencies

* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.110
* **@lunora/agent:** upgraded to 1.0.0-alpha.250
* **@lunora/ai:** upgraded to 1.0.0-alpha.147
* **@lunora/bindings:** upgraded to 1.0.0-alpha.136
* **@lunora/container:** upgraded to 1.0.0-alpha.93
* **@lunora/d1:** upgraded to 1.0.0-alpha.210
* **@lunora/do:** upgraded to 1.0.0-alpha.250
* **@lunora/queue:** upgraded to 1.0.0-alpha.129
* **@lunora/runtime:** upgraded to 1.0.0-alpha.242
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.152
* **@lunora/server:** upgraded to 1.0.0-alpha.241
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.162
* **@lunora/storage:** upgraded to 1.0.0-alpha.155

## @lunora/platform-celld [1.0.0-alpha.33](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.32...@lunora/platform-celld@1.0.0-alpha.33) (2026-10-26)


### Dependencies

* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.109
* **@lunora/agent:** upgraded to 1.0.0-alpha.247
* **@lunora/ai:** upgraded to 1.0.0-alpha.146
* **@lunora/bindings:** upgraded to 1.0.0-alpha.135
* **@lunora/container:** upgraded to 1.0.0-alpha.92
* **@lunora/d1:** upgraded to 1.0.0-alpha.207
* **@lunora/do:** upgraded to 1.0.0-alpha.247
* **@lunora/queue:** upgraded to 1.0.0-alpha.128
* **@lunora/runtime:** upgraded to 1.0.0-alpha.239
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.151
* **@lunora/server:** upgraded to 1.0.0-alpha.238
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.159
* **@lunora/storage:** upgraded to 1.0.0-alpha.154

## @lunora/platform-celld [1.0.0-alpha.32](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.31...@lunora/platform-celld@1.0.0-alpha.32) (2026-10-25)

### Bug Fixes

* **config:** celld audit fixes ([#1283](https://github.com/anolilab/lunora/issues/1283)) ([6fd7854](https://github.com/anolilab/lunora/commit/6fd78547928d41d3569ba71cf94683dac7f49b94))


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.75
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.108
* **@lunora/agent:** upgraded to 1.0.0-alpha.246
* **@lunora/bindings:** upgraded to 1.0.0-alpha.134
* **@lunora/d1:** upgraded to 1.0.0-alpha.206
* **@lunora/do:** upgraded to 1.0.0-alpha.246
* **@lunora/queue:** upgraded to 1.0.0-alpha.127
* **@lunora/runtime:** upgraded to 1.0.0-alpha.238
* **@lunora/scheduler:** upgraded to 1.0.0-alpha.150
* **@lunora/server:** upgraded to 1.0.0-alpha.237
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.158
* **@lunora/storage:** upgraded to 1.0.0-alpha.153

## @lunora/platform-celld [1.0.0-alpha.31](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.30...@lunora/platform-celld@1.0.0-alpha.31) (2026-10-25)


### Dependencies

* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.107
* **@lunora/agent:** upgraded to 1.0.0-alpha.245
* **@lunora/ai:** upgraded to 1.0.0-alpha.145
* **@lunora/bindings:** upgraded to 1.0.0-alpha.133
* **@lunora/container:** upgraded to 1.0.0-alpha.91
* **@lunora/d1:** upgraded to 1.0.0-alpha.205
* **@lunora/do:** upgraded to 1.0.0-alpha.244
* **@lunora/queue:** upgraded to 1.0.0-alpha.126
* **@lunora/runtime:** upgraded to 1.0.0-alpha.236
* **@lunora/server:** upgraded to 1.0.0-alpha.236
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.157
* **@lunora/storage:** upgraded to 1.0.0-alpha.152

## @lunora/platform-celld [1.0.0-alpha.30](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.29...@lunora/platform-celld@1.0.0-alpha.30) (2026-10-24)


### Dependencies

* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.106
* **@lunora/agent:** upgraded to 1.0.0-alpha.244
* **@lunora/ai:** upgraded to 1.0.0-alpha.144
* **@lunora/bindings:** upgraded to 1.0.0-alpha.132
* **@lunora/container:** upgraded to 1.0.0-alpha.90
* **@lunora/d1:** upgraded to 1.0.0-alpha.204
* **@lunora/do:** upgraded to 1.0.0-alpha.243
* **@lunora/queue:** upgraded to 1.0.0-alpha.125
* **@lunora/runtime:** upgraded to 1.0.0-alpha.235
* **@lunora/server:** upgraded to 1.0.0-alpha.235
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.156
* **@lunora/storage:** upgraded to 1.0.0-alpha.151

## @lunora/platform-celld [1.0.0-alpha.29](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.28...@lunora/platform-celld@1.0.0-alpha.29) (2026-10-22)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.74
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.105
* **@lunora/agent:** upgraded to 1.0.0-alpha.239
* **@lunora/bindings:** upgraded to 1.0.0-alpha.131
* **@lunora/d1:** upgraded to 1.0.0-alpha.200
* **@lunora/do:** upgraded to 1.0.0-alpha.239
* **@lunora/queue:** upgraded to 1.0.0-alpha.124
* **@lunora/runtime:** upgraded to 1.0.0-alpha.230
* **@lunora/server:** upgraded to 1.0.0-alpha.230
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.152
* **@lunora/storage:** upgraded to 1.0.0-alpha.150

## @lunora/platform-celld [1.0.0-alpha.28](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.27...@lunora/platform-celld@1.0.0-alpha.28) (2026-10-22)

### Features

* **vite:** write the server bundle's metafile for lunora build ([#1290](https://github.com/anolilab/lunora/issues/1290)) ([9f88e40](https://github.com/anolilab/lunora/commit/9f88e407777daaecec07363ddf733219327c7b73))

## @lunora/platform-celld [1.0.0-alpha.27](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.26...@lunora/platform-celld@1.0.0-alpha.27) (2026-10-20)


### Dependencies

* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.104
* **@lunora/agent:** upgraded to 1.0.0-alpha.236
* **@lunora/ai:** upgraded to 1.0.0-alpha.143
* **@lunora/bindings:** upgraded to 1.0.0-alpha.130
* **@lunora/container:** upgraded to 1.0.0-alpha.89
* **@lunora/d1:** upgraded to 1.0.0-alpha.198
* **@lunora/do:** upgraded to 1.0.0-alpha.237
* **@lunora/queue:** upgraded to 1.0.0-alpha.123
* **@lunora/runtime:** upgraded to 1.0.0-alpha.228
* **@lunora/server:** upgraded to 1.0.0-alpha.228
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.150
* **@lunora/storage:** upgraded to 1.0.0-alpha.149

## @lunora/platform-celld [1.0.0-alpha.26](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.25...@lunora/platform-celld@1.0.0-alpha.26) (2026-10-20)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.73
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.103
* **@lunora/agent:** upgraded to 1.0.0-alpha.235
* **@lunora/bindings:** upgraded to 1.0.0-alpha.129
* **@lunora/d1:** upgraded to 1.0.0-alpha.197
* **@lunora/do:** upgraded to 1.0.0-alpha.236
* **@lunora/queue:** upgraded to 1.0.0-alpha.122
* **@lunora/runtime:** upgraded to 1.0.0-alpha.227
* **@lunora/server:** upgraded to 1.0.0-alpha.227
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.149
* **@lunora/storage:** upgraded to 1.0.0-alpha.148

## @lunora/platform-celld [1.0.0-alpha.25](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.24...@lunora/platform-celld@1.0.0-alpha.25) (2026-10-20)

### Features

* **agent:** human-supplied secrets, sensitive-argument masking and usage metering ([#1251](https://github.com/anolilab/lunora/issues/1251)) ([85cb84b](https://github.com/anolilab/lunora/commit/85cb84b8afb23d7c3654d640eb2a5cd2492074df))


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.72
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.102
* **@lunora/agent:** upgraded to 1.0.0-alpha.233
* **@lunora/ai:** upgraded to 1.0.0-alpha.141
* **@lunora/bindings:** upgraded to 1.0.0-alpha.128
* **@lunora/container:** upgraded to 1.0.0-alpha.87
* **@lunora/d1:** upgraded to 1.0.0-alpha.195
* **@lunora/do:** upgraded to 1.0.0-alpha.234
* **@lunora/queue:** upgraded to 1.0.0-alpha.120
* **@lunora/runtime:** upgraded to 1.0.0-alpha.225
* **@lunora/server:** upgraded to 1.0.0-alpha.225
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.147
* **@lunora/storage:** upgraded to 1.0.0-alpha.147

## @lunora/platform-celld [1.0.0-alpha.24](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.23...@lunora/platform-celld@1.0.0-alpha.24) (2026-10-20)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.71
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.101
* **@lunora/agent:** upgraded to 1.0.0-alpha.232
* **@lunora/ai:** upgraded to 1.0.0-alpha.140
* **@lunora/bindings:** upgraded to 1.0.0-alpha.127
* **@lunora/container:** upgraded to 1.0.0-alpha.86
* **@lunora/d1:** upgraded to 1.0.0-alpha.194
* **@lunora/do:** upgraded to 1.0.0-alpha.233
* **@lunora/queue:** upgraded to 1.0.0-alpha.119
* **@lunora/runtime:** upgraded to 1.0.0-alpha.224
* **@lunora/server:** upgraded to 1.0.0-alpha.224
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.146
* **@lunora/storage:** upgraded to 1.0.0-alpha.146

## @lunora/platform-celld [1.0.0-alpha.23](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.22...@lunora/platform-celld@1.0.0-alpha.23) (2026-10-19)


### Dependencies

* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.100
* **@lunora/agent:** upgraded to 1.0.0-alpha.231
* **@lunora/ai:** upgraded to 1.0.0-alpha.139
* **@lunora/bindings:** upgraded to 1.0.0-alpha.126
* **@lunora/container:** upgraded to 1.0.0-alpha.85
* **@lunora/d1:** upgraded to 1.0.0-alpha.193
* **@lunora/do:** upgraded to 1.0.0-alpha.232
* **@lunora/queue:** upgraded to 1.0.0-alpha.118
* **@lunora/runtime:** upgraded to 1.0.0-alpha.222
* **@lunora/server:** upgraded to 1.0.0-alpha.223
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.145
* **@lunora/storage:** upgraded to 1.0.0-alpha.145

## @lunora/platform-celld [1.0.0-alpha.22](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.21...@lunora/platform-celld@1.0.0-alpha.22) (2026-10-19)


### Dependencies

* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.99
* **@lunora/agent:** upgraded to 1.0.0-alpha.230
* **@lunora/ai:** upgraded to 1.0.0-alpha.138
* **@lunora/bindings:** upgraded to 1.0.0-alpha.125
* **@lunora/container:** upgraded to 1.0.0-alpha.84
* **@lunora/d1:** upgraded to 1.0.0-alpha.192
* **@lunora/do:** upgraded to 1.0.0-alpha.231
* **@lunora/queue:** upgraded to 1.0.0-alpha.117
* **@lunora/runtime:** upgraded to 1.0.0-alpha.221
* **@lunora/server:** upgraded to 1.0.0-alpha.222
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.144
* **@lunora/storage:** upgraded to 1.0.0-alpha.144

## @lunora/platform-celld [1.0.0-alpha.21](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.20...@lunora/platform-celld@1.0.0-alpha.21) (2026-10-19)

### Features

* **live:** typed live topics with declared names, keys and payloads ([#1267](https://github.com/anolilab/lunora/issues/1267)) ([507658e](https://github.com/anolilab/lunora/commit/507658e10fe346d9f213c61e01450e6ca75b92ef))


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.70
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.98
* **@lunora/agent:** upgraded to 1.0.0-alpha.229
* **@lunora/ai:** upgraded to 1.0.0-alpha.137
* **@lunora/bindings:** upgraded to 1.0.0-alpha.124
* **@lunora/container:** upgraded to 1.0.0-alpha.83
* **@lunora/d1:** upgraded to 1.0.0-alpha.191
* **@lunora/do:** upgraded to 1.0.0-alpha.230
* **@lunora/queue:** upgraded to 1.0.0-alpha.116
* **@lunora/runtime:** upgraded to 1.0.0-alpha.220
* **@lunora/server:** upgraded to 1.0.0-alpha.221
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.143
* **@lunora/storage:** upgraded to 1.0.0-alpha.143

## @lunora/platform-celld [1.0.0-alpha.20](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.19...@lunora/platform-celld@1.0.0-alpha.20) (2026-10-18)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.69
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.97
* **@lunora/agent:** upgraded to 1.0.0-alpha.225
* **@lunora/ai:** upgraded to 1.0.0-alpha.136
* **@lunora/bindings:** upgraded to 1.0.0-alpha.122
* **@lunora/container:** upgraded to 1.0.0-alpha.82
* **@lunora/d1:** upgraded to 1.0.0-alpha.189
* **@lunora/do:** upgraded to 1.0.0-alpha.227
* **@lunora/queue:** upgraded to 1.0.0-alpha.115
* **@lunora/runtime:** upgraded to 1.0.0-alpha.217
* **@lunora/server:** upgraded to 1.0.0-alpha.217
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.140
* **@lunora/storage:** upgraded to 1.0.0-alpha.142

## @lunora/platform-celld [1.0.0-alpha.19](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.18...@lunora/platform-celld@1.0.0-alpha.19) (2026-10-18)


### Dependencies

* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.96
* **@lunora/agent:** upgraded to 1.0.0-alpha.224
* **@lunora/ai:** upgraded to 1.0.0-alpha.135
* **@lunora/bindings:** upgraded to 1.0.0-alpha.121
* **@lunora/container:** upgraded to 1.0.0-alpha.81
* **@lunora/d1:** upgraded to 1.0.0-alpha.188
* **@lunora/do:** upgraded to 1.0.0-alpha.226
* **@lunora/queue:** upgraded to 1.0.0-alpha.114
* **@lunora/runtime:** upgraded to 1.0.0-alpha.216
* **@lunora/server:** upgraded to 1.0.0-alpha.216
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.139
* **@lunora/storage:** upgraded to 1.0.0-alpha.141

## @lunora/platform-celld [1.0.0-alpha.18](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.17...@lunora/platform-celld@1.0.0-alpha.18) (2026-10-18)

### ⚠ BREAKING CHANGES

* **server:** createNodeHttpServer rejects a non-loopback host without an
origin option, and no longer caps request bodies at 1 MiB.

Co-authored-by: Claude Opus 5.5 <noreply@anthropic.com>

### Features

* **server:** live topic streams over one SSE connection ([#1218](https://github.com/anolilab/lunora/issues/1218)) ([59056ea](https://github.com/anolilab/lunora/commit/59056ea6c5d23de1bd5633a7da3ac680eb622344))


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.68
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.95
* **@lunora/agent:** upgraded to 1.0.0-alpha.223
* **@lunora/ai:** upgraded to 1.0.0-alpha.134
* **@lunora/bindings:** upgraded to 1.0.0-alpha.120
* **@lunora/container:** upgraded to 1.0.0-alpha.80
* **@lunora/d1:** upgraded to 1.0.0-alpha.187
* **@lunora/do:** upgraded to 1.0.0-alpha.225
* **@lunora/queue:** upgraded to 1.0.0-alpha.113
* **@lunora/runtime:** upgraded to 1.0.0-alpha.215
* **@lunora/server:** upgraded to 1.0.0-alpha.215
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.138
* **@lunora/storage:** upgraded to 1.0.0-alpha.140

## @lunora/platform-celld [1.0.0-alpha.17](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.16...@lunora/platform-celld@1.0.0-alpha.17) (2026-10-18)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.67
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.94
* **@lunora/agent:** upgraded to 1.0.0-alpha.222
* **@lunora/bindings:** upgraded to 1.0.0-alpha.119
* **@lunora/d1:** upgraded to 1.0.0-alpha.186
* **@lunora/queue:** upgraded to 1.0.0-alpha.112
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.137
* **@lunora/storage:** upgraded to 1.0.0-alpha.139

## @lunora/platform-celld [1.0.0-alpha.16](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.15...@lunora/platform-celld@1.0.0-alpha.16) (2026-10-18)


### Dependencies

* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.93
* **@lunora/agent:** upgraded to 1.0.0-alpha.220
* **@lunora/ai:** upgraded to 1.0.0-alpha.133
* **@lunora/bindings:** upgraded to 1.0.0-alpha.118
* **@lunora/container:** upgraded to 1.0.0-alpha.79
* **@lunora/d1:** upgraded to 1.0.0-alpha.185
* **@lunora/queue:** upgraded to 1.0.0-alpha.111
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.135
* **@lunora/storage:** upgraded to 1.0.0-alpha.138

## @lunora/platform-celld [1.0.0-alpha.15](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.14...@lunora/platform-celld@1.0.0-alpha.15) (2026-10-17)


### Dependencies

* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.92
* **@lunora/agent:** upgraded to 1.0.0-alpha.219
* **@lunora/ai:** upgraded to 1.0.0-alpha.132
* **@lunora/bindings:** upgraded to 1.0.0-alpha.117
* **@lunora/container:** upgraded to 1.0.0-alpha.78
* **@lunora/d1:** upgraded to 1.0.0-alpha.184
* **@lunora/queue:** upgraded to 1.0.0-alpha.110
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.134
* **@lunora/storage:** upgraded to 1.0.0-alpha.137

## @lunora/platform-celld [1.0.0-alpha.14](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.13...@lunora/platform-celld@1.0.0-alpha.14) (2026-10-17)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.66
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.91
* **@lunora/agent:** upgraded to 1.0.0-alpha.218
* **@lunora/bindings:** upgraded to 1.0.0-alpha.116
* **@lunora/d1:** upgraded to 1.0.0-alpha.183
* **@lunora/queue:** upgraded to 1.0.0-alpha.109
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.133
* **@lunora/storage:** upgraded to 1.0.0-alpha.136

## @lunora/platform-celld [1.0.0-alpha.13](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.12...@lunora/platform-celld@1.0.0-alpha.13) (2026-10-15)


### Dependencies

* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.89
* **@lunora/agent:** upgraded to 1.0.0-alpha.210
* **@lunora/ai:** upgraded to 1.0.0-alpha.128
* **@lunora/bindings:** upgraded to 1.0.0-alpha.114
* **@lunora/container:** upgraded to 1.0.0-alpha.76
* **@lunora/d1:** upgraded to 1.0.0-alpha.181
* **@lunora/queue:** upgraded to 1.0.0-alpha.107
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.130
* **@lunora/storage:** upgraded to 1.0.0-alpha.134

## @lunora/platform-celld [1.0.0-alpha.12](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.11...@lunora/platform-celld@1.0.0-alpha.12) (2026-10-15)


### Dependencies

* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.88
* **@lunora/agent:** upgraded to 1.0.0-alpha.205
* **@lunora/ai:** upgraded to 1.0.0-alpha.125
* **@lunora/bindings:** upgraded to 1.0.0-alpha.112
* **@lunora/container:** upgraded to 1.0.0-alpha.75
* **@lunora/d1:** upgraded to 1.0.0-alpha.179
* **@lunora/queue:** upgraded to 1.0.0-alpha.106
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.128
* **@lunora/storage:** upgraded to 1.0.0-alpha.133

## @lunora/platform-celld [1.0.0-alpha.11](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.10...@lunora/platform-celld@1.0.0-alpha.11) (2026-10-14)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.64
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.87
* **@lunora/agent:** upgraded to 1.0.0-alpha.203
* **@lunora/bindings:** upgraded to 1.0.0-alpha.111
* **@lunora/d1:** upgraded to 1.0.0-alpha.178
* **@lunora/queue:** upgraded to 1.0.0-alpha.105
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.127
* **@lunora/storage:** upgraded to 1.0.0-alpha.132

## @lunora/platform-celld [1.0.0-alpha.10](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.9...@lunora/platform-celld@1.0.0-alpha.10) (2026-10-14)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.63
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.86
* **@lunora/agent:** upgraded to 1.0.0-alpha.202
* **@lunora/bindings:** upgraded to 1.0.0-alpha.110
* **@lunora/d1:** upgraded to 1.0.0-alpha.177
* **@lunora/queue:** upgraded to 1.0.0-alpha.104
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.126
* **@lunora/storage:** upgraded to 1.0.0-alpha.131

## @lunora/platform-celld [1.0.0-alpha.9](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.8...@lunora/platform-celld@1.0.0-alpha.9) (2026-10-14)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.62
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.85
* **@lunora/agent:** upgraded to 1.0.0-alpha.201
* **@lunora/bindings:** upgraded to 1.0.0-alpha.109
* **@lunora/d1:** upgraded to 1.0.0-alpha.176
* **@lunora/queue:** upgraded to 1.0.0-alpha.103
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.125
* **@lunora/storage:** upgraded to 1.0.0-alpha.130

## @lunora/platform-celld [1.0.0-alpha.8](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.7...@lunora/platform-celld@1.0.0-alpha.8) (2026-10-14)


### Dependencies

* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.84
* **@lunora/agent:** upgraded to 1.0.0-alpha.200
* **@lunora/ai:** upgraded to 1.0.0-alpha.124
* **@lunora/bindings:** upgraded to 1.0.0-alpha.108
* **@lunora/container:** upgraded to 1.0.0-alpha.74
* **@lunora/d1:** upgraded to 1.0.0-alpha.174
* **@lunora/queue:** upgraded to 1.0.0-alpha.102
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.124
* **@lunora/storage:** upgraded to 1.0.0-alpha.129

## @lunora/platform-celld [1.0.0-alpha.7](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.6...@lunora/platform-celld@1.0.0-alpha.7) (2026-10-13)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.61
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.83
* **@lunora/agent:** upgraded to 1.0.0-alpha.199
* **@lunora/bindings:** upgraded to 1.0.0-alpha.107
* **@lunora/d1:** upgraded to 1.0.0-alpha.173
* **@lunora/queue:** upgraded to 1.0.0-alpha.101
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.123
* **@lunora/storage:** upgraded to 1.0.0-alpha.128

## @lunora/platform-celld [1.0.0-alpha.6](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.5...@lunora/platform-celld@1.0.0-alpha.6) (2026-10-12)


### Dependencies

* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.82
* **@lunora/agent:** upgraded to 1.0.0-alpha.198
* **@lunora/ai:** upgraded to 1.0.0-alpha.123
* **@lunora/bindings:** upgraded to 1.0.0-alpha.106
* **@lunora/container:** upgraded to 1.0.0-alpha.73
* **@lunora/d1:** upgraded to 1.0.0-alpha.172
* **@lunora/queue:** upgraded to 1.0.0-alpha.100
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.122
* **@lunora/storage:** upgraded to 1.0.0-alpha.127

## @lunora/platform-celld [1.0.0-alpha.5](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.4...@lunora/platform-celld@1.0.0-alpha.5) (2026-10-12)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.60
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.81
* **@lunora/agent:** upgraded to 1.0.0-alpha.197
* **@lunora/bindings:** upgraded to 1.0.0-alpha.105
* **@lunora/d1:** upgraded to 1.0.0-alpha.171
* **@lunora/queue:** upgraded to 1.0.0-alpha.99
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.121
* **@lunora/storage:** upgraded to 1.0.0-alpha.126

## @lunora/platform-celld [1.0.0-alpha.4](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.3...@lunora/platform-celld@1.0.0-alpha.4) (2026-10-12)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.59
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.80
* **@lunora/agent:** upgraded to 1.0.0-alpha.196
* **@lunora/bindings:** upgraded to 1.0.0-alpha.104
* **@lunora/d1:** upgraded to 1.0.0-alpha.170
* **@lunora/queue:** upgraded to 1.0.0-alpha.98
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.120
* **@lunora/storage:** upgraded to 1.0.0-alpha.125

## @lunora/platform-celld [1.0.0-alpha.3](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.2...@lunora/platform-celld@1.0.0-alpha.3) (2026-10-08)


### Dependencies

* **@lunora/platform:** upgraded to 1.0.0-alpha.58
* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.79
* **@lunora/agent:** upgraded to 1.0.0-alpha.189
* **@lunora/bindings:** upgraded to 1.0.0-alpha.103
* **@lunora/d1:** upgraded to 1.0.0-alpha.169
* **@lunora/queue:** upgraded to 1.0.0-alpha.97
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.119
* **@lunora/storage:** upgraded to 1.0.0-alpha.122

## @lunora/platform-celld [1.0.0-alpha.2](https://github.com/anolilab/lunora/compare/@lunora/platform-celld@1.0.0-alpha.1...@lunora/platform-celld@1.0.0-alpha.2) (2026-10-08)


### Dependencies

* **@lunora/platform-cloudflare:** upgraded to 1.0.0-alpha.78
* **@lunora/agent:** upgraded to 1.0.0-alpha.188
* **@lunora/ai:** upgraded to 1.0.0-alpha.120
* **@lunora/bindings:** upgraded to 1.0.0-alpha.102
* **@lunora/container:** upgraded to 1.0.0-alpha.71
* **@lunora/d1:** upgraded to 1.0.0-alpha.168
* **@lunora/queue:** upgraded to 1.0.0-alpha.96
* **@lunora/shard-engine:** upgraded to 1.0.0-alpha.118
* **@lunora/storage:** upgraded to 1.0.0-alpha.121

## @lunora/platform-celld 1.0.0-alpha.1 (2026-10-07)

### Features

* **platform-celld:** add celld as a platform host ([#359](https://github.com/anolilab/lunora/issues/359)) ([6391cbc](https://github.com/anolilab/lunora/commit/6391cbc295c64e0ffbab2eddf17eb36faa513767))
* **platform-celld:** publish the package and test against celld v0.6.1 ([#1013](https://github.com/anolilab/lunora/issues/1013)) ([e695d1c](https://github.com/anolilab/lunora/commit/e695d1ccf114755b1d8169d6ce635487eef11bbb))

### Bug Fixes

* **deps:** pin private package deps to workspace:* ([#1006](https://github.com/anolilab/lunora/issues/1006)) ([e2d7ab4](https://github.com/anolilab/lunora/commit/e2d7ab40591ad3732cee2c66e253c5536180a4c3))


### Dependencies

* **@lunora/bindings:** upgraded to 1.0.0-alpha.100
* **@lunora/queue:** upgraded to 1.0.0-alpha.94
