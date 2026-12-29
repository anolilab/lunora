/**
 * `@lunora/platform-cloudflare` — the Cloudflare implementation of the
 * `@lunora/platform` contracts.
 *
 * `@lunora/platform` says what a host must provide; this says how Cloudflare
 * provides it, over `DurableObjectState`, hibernatable WebSockets, and a
 * `DurableObjectNamespace`. A second target ships the same surface from its own
 * `@lunora/platform-<target>` package, so adding one is a sibling rather than a
 * refactor of `@lunora/do`.
 *
 * It imports only `@lunora/platform` and Cloudflare's types, so `@lunora/do`, which depends on this package,
 * reaches the provider only through a contract.
 */

export {
    createSecretValueHost,
    createSecretValueStore,
    createShardAlarms,
    createShardDirectory,
    createShardHost,
    createShardKvStore,
    createSocketHost,
} from "./cloudflare-host";
export type { ShardPlatform, WorkerPlatform, WorkerPlatformOptions } from "./platform";
export { createShardPlatform, createWorkerPlatform } from "./platform";
