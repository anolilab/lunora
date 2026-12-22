import { vi } from "vitest";

import type { ShardDO } from "../../src/shard-do";

/**
 * Hold a transaction open on `shard`, as a mutation awaiting outbound I/O does, start `run`, and let the transaction
 * commit once `run` has reached the transaction boundary behind it.
 * @returns what `run` resolved with
 */
const runBehindOpenTransaction = async <T>(shard: ShardDO, run: () => Promise<T>): Promise<T> => {
    const internals = shard as unknown as { runLocalTransaction: (handler: () => unknown, options?: { independent: true }) => Promise<unknown> };
    const runLocalTransaction = internals.runLocalTransaction.bind(shard);
    const opened = Promise.withResolvers<undefined>();
    const reached = Promise.withResolvers<undefined>();
    const release = Promise.withResolvers<undefined>();
    const writer = runLocalTransaction(async () => {
        opened.resolve(undefined);
        await release.promise;
    });

    await opened.promise;

    const boundary = vi.spyOn(internals, "runLocalTransaction").mockImplementation((handler, options) => {
        reached.resolve(undefined);

        return runLocalTransaction(handler, options);
    });

    try {
        const running = run();

        await reached.promise;
        release.resolve(undefined);
        await writer;

        return await running;
    } finally {
        boundary.mockRestore();
    }
};

export default runBehindOpenTransaction;
