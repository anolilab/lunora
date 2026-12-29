/**
 * Durable Object instances on this host, one per shard for the life of the host, as the runtime keeps one per object: an
 * instance built per request loses its in-memory subscribers between a subscribe and the write that should reach them.
 *
 * Shared by `createNodeAppHost` and the server `lunora deploy --target node` generates, so both treat a constructor the way
 * workerd does: work the constructor gates behind `blockConcurrencyWhile` finishes before the instance takes its first event,
 * and if it fails, the instance is broken. Each event waiting on it fails with that error, the instance is dropped, and the
 * next event constructs a fresh one.
 */

import type { ShardRequestTarget } from "@lunora/platform";

import type { NodeShard } from "./node-shard-registry";
import { bindShardSockets, createNodeShardState } from "./node-shard-state";

/** What a Durable Object instance must answer on this host. The socket and alarm hooks are optional, as on Cloudflare. */
interface NodeDurableObjectInstance extends ShardRequestTarget {
    alarm?: () => Promise<void> | void;
    fetch: (request: Request) => Promise<Response> | Response;
    /** Write what the instance buffers in memory; the host calls it right before closing the shard's database. */
    flushBeforeClose?: () => void;

    /**
     * Whether the instance holds work in memory a close would lose (a response body still streaming, a side effect still
     * running); while it does, the host does not close the shard as idle. A class without it never has its shard closed as
     * idle: the host cannot tell whether a body it returned is still read.
     */
    hasUnfinishedWork?: () => boolean;
    webSocketClose?: (socket: unknown, code: number, reason: string, wasClean: boolean) => Promise<void> | void;
    webSocketMessage?: (socket: unknown, data: ArrayBuffer | string) => Promise<void> | void;
}

type NodeDurableObjectClass = new (state: never, env: Record<string, unknown>) => NodeDurableObjectInstance;

interface Constructed {
    instance: NodeDurableObjectInstance;
    /** Settles once every `blockConcurrencyWhile` the constructor started has; rejects with the first failure. */
    ready: Promise<void>;
}

/** The instance of `DurableObject` for a shard, constructed on first use and once it is ready. */
const createNodeDurableObjectFactory = (
    DurableObject: NodeDurableObjectClass,
    env: Record<string, unknown>,
): ((shard: NodeShard) => Promise<NodeDurableObjectInstance>) => {
    const instances = new WeakMap<NodeShard, Constructed>();
    const socketsBound = new WeakSet<NodeShard>();
    /** Instances whose constructor's startup work settled without failing: only these are flushed. */
    const readyInstances = new WeakSet<Constructed>();
    const hooksRegistered = new WeakSet<NodeShard>();

    const construct = (shard: NodeShard): Constructed => {
        const startup: Promise<unknown>[] = [];
        let constructing = true;
        const state = createNodeShardState(shard, (work) => {
            if (constructing) {
                startup.push(work);
            }
        });
        const instance = new DurableObject(state as never, env);

        constructing = false;

        // Observed at once, so a rejection is never unhandled, whether or not an event ever waits on it.
        const ready = Promise.all(startup).then(() => undefined);

        const constructed = { instance, ready };

        ready.then(() => readyInstances.add(constructed)).catch(() => undefined);

        return constructed;
    };

    const instanceFor = async (shard: NodeShard): Promise<NodeDurableObjectInstance> => {
        let constructed = instances.get(shard);

        if (constructed === undefined) {
            constructed = construct(shard);
            instances.set(shard, constructed);

            // Registered once per shard and resolved when called, so a broken instance that was dropped is never asked and the
            // replacement is.
            if (!hooksRegistered.has(shard)) {
                hooksRegistered.add(shard);
                shard.beforeClose(() => {
                    const current = instances.get(shard);

                    if (current !== undefined && readyInstances.has(current)) {
                        current.instance.flushBeforeClose?.();
                    }
                });
                shard.keepOpen(() => {
                    const current = instances.get(shard);

                    if (current === undefined) {
                        return false;
                    }

                    // Still constructing: its startup work is using the shard.
                    if (!readyInstances.has(current)) {
                        return true;
                    }

                    // A request settles once its Response is returned, while its body may still stream: only an instance that
                    // can answer for its bodies is closable.
                    return current.instance.hasUnfinishedWork?.() ?? true;
                });
            }

            // Bound once per shard, to whichever instance is current: a dropped instance must not keep the shard's sockets.
            // Either hook alone is a valid Durable Object, as on Cloudflare; the missing one is a no-op.
            if (!socketsBound.has(shard) && (constructed.instance.webSocketClose !== undefined || constructed.instance.webSocketMessage !== undefined)) {
                socketsBound.add(shard);
                bindShardSockets(
                    {
                        webSocketClose: async (socket, code, reason, wasClean) => {
                            const current = await instanceFor(shard);

                            await current.webSocketClose?.(socket, code, reason, wasClean);
                        },
                        webSocketMessage: async (socket, data) => {
                            const current = await instanceFor(shard);

                            await current.webSocketMessage?.(socket, data);
                        },
                    },
                    shard.inbound,
                );
            }
        }

        try {
            await constructed.ready;
        } catch (error: unknown) {
            // Broken, as workerd treats it: this event fails, and the next one constructs a fresh instance.
            if (instances.get(shard) === constructed) {
                instances.delete(shard);
            }

            throw error;
        }

        return constructed.instance;
    };

    return instanceFor;
};

export type { NodeDurableObjectClass, NodeDurableObjectInstance };
export { createNodeDurableObjectFactory };
