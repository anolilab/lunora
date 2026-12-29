# `@lunora/platform-node`

**Experimental.** A Node and Bun implementation of the [`@lunora/platform`](../platform) host contracts — `ShardHost`, `SocketHost`, `ShardDirectory`, `ShardKvStore`, `SchedulerHost` — over SQLite (`better-sqlite3` on Node, `bun:sqlite` on Bun) and an in-process socket/directory/scheduler registry.

`@lunora/platform` defines _what_ a host must provide; `@lunora/platform-cloudflare` provides it for Cloudflare. This package provides it for a plain Node process, promoted from `@lunora/platform`'s `node:sqlite` reference host (`src/conformance/reference-host.ts`) and hardened toward real persistence semantics (a real `better-sqlite3` file, `node:v8` structured-clone-fidelity serialization for KV).

```ts
import { createNodePlatform } from "@lunora/platform-node";

const platform = createNodePlatform({ path: "./shard.sqlite3" });
```

## Why it exists

Portability was a claim, not a construction check, until a second host ran the conformance TCK (`@lunora/platform/conformance`). This package is that second host, and every place the engine or the TCK needed something the contract did not promise is recorded in [`plans/234-node-host-findings.md`](../../plans/234-node-host-findings.md).

## Scope

This is an experimental package, not a production target: `lunora dev --target node` serves an app on it, it deploys only as the container build context `lunora deploy --target node` writes, and several capabilities are honestly rated `emulated`/`unsupported` in its capability matrix entry (see `@lunora/platform`'s `NODE_CAPABILITIES`). The full matrix, the API and the known divergences are in [`docs/index.mdx`](./docs/index.mdx).

## On-demand profiling

`createNodeProfileHandler({ token })` serves an on-demand CPU or heap profile
(gzip pprof) behind a bearer-guarded route the app mounts itself. The full
description, including what each profile type does and does not show, is in
[`docs/index.mdx`](./docs/index.mdx#on-demand-profiling).
