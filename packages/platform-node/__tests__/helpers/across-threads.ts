import { MessageChannel } from "node:worker_threads";

import type { DirectShardDirectory, ShardStub } from "@lunora/platform";

import { ThreadChannel } from "../../src/thread-channel";

/**
 * Two connected ends of a thread channel in one thread. Everything still crosses a real `MessagePort` and is copied on the way,
 * so a test sees what two threads would, without starting one.
 */
const connectThreads = (
    onRequest: (key: string, request: Request) => Promise<Response>,
): { caller: ThreadChannel; close: () => void; owner: ThreadChannel } => {
    const { port1, port2 } = new MessageChannel();
    const caller = new ThreadChannel(port1, {
        onControl: () => undefined,
        onRequest: () => Promise.reject(new Error("the calling side holds no shards")),
    });
    const owner = new ThreadChannel(port2, {
        onControl: () => undefined,
        onRequest: async (_binding, key, request) => onRequest(key, request),
    });

    caller.start();
    owner.start();

    return {
        caller,
        close: () => {
            caller.close();
            owner.close();
        },
        owner,
    };
};

/** `directory` as another thread reaches it: every request crosses a channel. */
const directoryAcrossThreads = (directory: DirectShardDirectory): { close: () => void; directory: DirectShardDirectory } => {
    const { caller, close } = connectThreads(async (key, request) => directory.getByName(key).fetch(request));
    const stub = (key: string): ShardStub => caller.stub("SHARD", key);

    return { close, directory: { get: (id) => stub(String(id)), getByName: stub, idForName: (name) => name } };
};

export { connectThreads, directoryAcrossThreads };
