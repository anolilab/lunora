/**
 * Repeat a bench body so that one sample is a batch of calls.
 *
 * CodSpeed's simulation mode measures one call of a bench, straight after a forced full GC. A call of a few
 * microseconds then costs several times its warm price, and that recovery depends on the heap's layout rather
 * than on the code under test, so a single-call sample moves on changes that never touched it. Batched, the
 * per-call work outweighs the one-off recovery. Put the factor in the bench name (`… ×1000`): the value is for
 * the whole batch, and a new factor is a new benchmark.
 *
 * The async form returns an `async` function on purpose: the CodSpeed provider awaits a bench only when its
 * function is an `AsyncFunction`.
 */

const batched =
    (calls: number, call: () => unknown): (() => void) =>
    () => {
        for (let index = 0; index < calls; index += 1) {
            call();
        }
    };

const batchedAsync =
    (calls: number, call: () => Promise<unknown>): (() => Promise<void>) =>
    async () => {
        for (let index = 0; index < calls; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- sequential calls are the measured workload
            await call();
        }
    };

export { batched, batchedAsync };
