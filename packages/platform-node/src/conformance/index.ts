/**
 * Assemble a `@lunora/platform/conformance` `ConformanceHost` from the Node
 * adapters in this package, so `defineHostContractSuite` can run the existing
 * TCK against this host exactly as it does against the `node:sqlite`
 * reference host and (via `@lunora/do`'s workerd project) Cloudflare.
 *
 * This is test-only wiring, not the package's public composition root — see
 * `createNodePlatform` in `../node-platform` for the shape app code would
 * actually consume.
 */

import { NODE_CAPABILITIES } from "@lunora/platform";
import type { ConformanceHost } from "@lunora/platform/conformance";

import { createNodeShardKvStore } from "../node-kv-store";
import { createNodeSchedulerHost } from "../node-scheduler-host";
import { createNodeShardHost } from "../node-shard-host";
import { createNodeShardRegistry } from "../node-shard-registry";
import { createNodeSocketHost } from "../node-socket-host";

/**
 * Build a fresh, isolated Node host for one TCK run, backed by an in-memory
 * (`:memory:`) `better-sqlite3` database — every run gets a private database,
 * the same isolation the reference host's fresh `node:sqlite` connection
 * gives, and fast because there is no file I/O.
 */
export const createNodeConformanceHost = (): ConformanceHost => {
    const { database, dispose: disposeShard, host: shard } = createNodeShardHost();
    const kv = createNodeShardKvStore(database);
    const registry = createNodeShardRegistry();
    const { directory } = registry;
    const { readFrames, restoreSocket, simulateRecycle, socket } = createNodeSocketHost(database);

    /**
     * Job ids recorded from a real `onDispatch`, so the TCK can tell delivery
     * apart from a timer that only expired.
     */
    const dispatched = new Set<string>();

    /**
     * Dispatches per function path, for `cronTicks`: a cron tick has no job row
     * or per-tick id, so `dispatched` cannot see it.
     */
    const dispatchesByPath = new Map<string, number>();
    const {
        dispose: disposeScheduler,
        scheduler,
        simulateDeadLetter,
    } = createNodeSchedulerHost(database, {
        onDispatch: (functionPath, _args, job) => {
            dispatched.add(job.id);
            dispatchesByPath.set(functionPath, (dispatchesByPath.get(functionPath) ?? 0) + 1);
        },
    });

    /**
     * Terminal teardown. Doubles as `cleanup` and `disposeTerminally` because,
     * unlike Cloudflare's DO-backed host, this one has no "soft reset": every
     * dispose is terminal.
     */
    const cleanup = (): void => {
        // The same disposers `createNodePlatform`'s `close()` runs: a bare
        // `database.close()` leaves the alarm and job timers keeping the event
        // loop alive. Scheduler first, so no job timer fires on a closed
        // connection.
        disposeScheduler();
        disposeShard();
        registry.close();
    };

    return {
        capabilities: NODE_CAPABILITIES,
        awaitAlarmFired: async (target) => {
            // Same wait-past-target strategy the reference host uses: the alarm
            // clears itself from a real `setTimeout`, so waiting slightly past
            // the target is sufficient to observe the transition.
            await new Promise((resolve) => {
                setTimeout(resolve, Math.max(0, target - Date.now()) + 30);
            });
        },
        awaitJobDispatched: async (id) => {
            // Same wait-past-target strategy as `awaitAlarmFired`: read the
            // job's own `scheduledFor` while it is still pending and wait
            // slightly past it. A job already gone from `list()` either fired or
            // never existed, and `dispatched` distinguishes those two.
            const listed = await scheduler.list?.();
            const pending = listed?.find((entry) => entry.id === id);

            if (pending !== undefined) {
                await new Promise((resolve) => {
                    setTimeout(resolve, Math.max(0, pending.scheduledFor - Date.now()) + 30);
                });
            }

            return dispatched.has(id);
        },
        cleanup,
        cronTicks: (functionPath) => dispatchesByPath.get(functionPath) ?? 0,
        directory,
        disposeTerminally: cleanup,
        kv,
        readFrames,
        restoreSocket,
        scheduler,
        shard,
        simulateDeadLetter,
        simulateRecycle,
        socket,
    };
};
