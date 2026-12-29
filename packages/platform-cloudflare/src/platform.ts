/**
 * The Cloudflare composition root: one place that composes
 * every `@lunora/platform` contract over Workers, Durable Objects, and
 * `SchedulerDO`.
 *
 * Two factories, split by lifetime: {@link createShardPlatform} for one Durable Object instance (from its
 * `DurableObjectState`), {@link createWorkerPlatform} for the Worker (from its `env` bindings).
 *
 * `ShardDO` and `SessionDO` in `@lunora/do` do not use these yet: they call `createShardHost`, `createSocketHost`
 * and `createShardKvStore` directly.
 *
 * The contracts are not re-exported — import those from `@lunora/platform`. The scheduler is INJECTED, not
 * constructed: building it needs `@lunora/scheduler`, an edge this package must not take. A worker entry with
 * scheduler wiring passes in a `createSchedulerHost` host; without it {@link WorkerPlatform.scheduler} is
 * `undefined`.
 */

import type { PlatformCapabilities, SchedulerHost, SecretValueHost, ShardDirectory, ShardHost, ShardKvStore, SocketHost } from "@lunora/platform";
import { CLOUDFLARE_CAPABILITIES } from "@lunora/platform";

import { createSecretValueHost, createShardDirectory, createShardHost, createShardKvStore, createSocketHost } from "./cloudflare-host";

/**
 * The contracts available inside one Durable Object instance.
 *
 * `shard.alarms` is the alarm surface — there is deliberately no separate
 * `alarms` member, because a second route to the same thing is interface weight
 * without leverage.
 */
export interface ShardPlatform {
    /** Durable key-value storage for this shard. */
    kv: ShardKvStore;
    /** Human-supplied secret values held for one durable step, kept out of `kv`'s reach. */
    secretValues: SecretValueHost;
    /** Single-writer execution, local SQL, transactions, alarms, identity. */
    shard: ShardHost;
    /** Hibernated WebSocket subscriptions for this shard. */
    sockets: SocketHost;
}

/** The contracts available in the Worker entry, resolved from its bindings. */
export interface WorkerPlatform {
    /** What this target supports, for codegen diagnostics and parity reporting. */
    capabilities: PlatformCapabilities;

    /**
     * Resolve a Durable Object namespace binding to a shard directory.
     *
     * A function rather than a value because a Worker routinely binds several
     * namespaces (`SHARD`, `SESSION`, `SCHEDULER`), and which one a caller wants
     * is call-site knowledge.
     * @throws when the named binding is absent from `env` — a missing namespace
     * is a deploy misconfiguration, and failing here beats surfacing later as an
     * unroutable shard.
     */
    directory: (binding: string) => ShardDirectory;

    /**
     * Durable delayed jobs, present only when the app supplies the `SchedulerDO`
     * wiring. Its `cron` member is always absent on this target — Cloudflare
     * crons are declared in `wrangler.jsonc`, not registered at runtime.
     */
    scheduler?: SchedulerHost;
}

/** Options for {@link createWorkerPlatform}. */
export interface WorkerPlatformOptions {
    /**
     * The durable scheduler host, when the app has one. Injected rather than
     * constructed here: building it requires `@lunora/scheduler` (it wraps
     * `SchedulerDO`), and that is an edge this package must not take for a
     * feature most shards never use. Build it once at the worker entry with
     * `createSchedulerHost` from `@lunora/scheduler` and pass it in.
     */
    scheduler?: SchedulerHost;
}

/**
 * Compose every shard-scoped contract from a Durable Object's state.
 *
 * Cheap and allocation-light, so a DO can call it once in its constructor. The
 * adapters read through to `state` on each call rather than snapshotting it,
 * which is what keeps live values correct across a hibernation wake — the alarm
 * timestamp, the database size, and the live socket set all move underneath.
 *
 * `state` is typed `unknown` so this package does not force
 * `@cloudflare/workers-types` onto callers that are already holding the runtime
 * object; the adapters narrow it internally.
 *
 * `env` carries the Worker secrets the secret-value host seals under. Leave it out
 * for a shard that holds no key: the host then refuses every put and take rather
 * than store plaintext.
 */
export const createShardPlatform = (state: unknown, env: unknown = {}): ShardPlatform => {
    const durableState = state as Parameters<typeof createShardHost>[0];

    return {
        kv: createShardKvStore(durableState.storage),
        shard: createShardHost(durableState),
        secretValues: createSecretValueHost(durableState.storage, env),
        sockets: createSocketHost(durableState),
    };
};

/**
 * Compose every Worker-scoped contract from the Worker's `env`.
 *
 * `env` is typed `unknown` on purpose: its shape is the app's, generated per
 * project, and this package must not require a project-specific type to be
 * threaded through it.
 */
export const createWorkerPlatform = (env: unknown, options: WorkerPlatformOptions = {}): WorkerPlatform => {
    const bindings = (env ?? {}) as Record<string, unknown>;

    const directory = (binding: string): ShardDirectory => {
        const namespace = bindings[binding];

        // Guards `null` too, not just `undefined`: a binding wrangler left
        // unresolved can surface as `null` rather than simply absent from
        // `env`, and that case must fail with this same actionable message,
        // not fall through to `createShardDirectory` and surface as an
        // unrelated TypeError several calls downstream.
        if (namespace === undefined || namespace === null) {
            throw new Error(
                `@lunora/platform-cloudflare: no Durable Object namespace bound as "${binding}" — add it to wrangler.jsonc's durable_objects.bindings`,
            );
        }

        return createShardDirectory(namespace as Parameters<typeof createShardDirectory>[0], env);
    };

    if (options.scheduler === undefined) {
        return { capabilities: CLOUDFLARE_CAPABILITIES, directory };
    }

    return { capabilities: CLOUDFLARE_CAPABILITIES, directory, scheduler: options.scheduler };
};
