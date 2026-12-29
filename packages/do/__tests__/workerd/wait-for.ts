/** Poll `predicate` until it holds, so a test waits for a state rather than for a fixed time. */
const waitFor = async (
    predicate: () => boolean | Promise<boolean>,
    { intervalMs = 10, timeoutMs = 2000 }: { intervalMs?: number; timeoutMs?: number } = {},
): Promise<void> => {
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
        // eslint-disable-next-line no-await-in-loop -- polling loop
        if (await predicate()) {
            return;
        }

        // eslint-disable-next-line no-await-in-loop -- polling loop must wait between predicate checks
        await new Promise((resolve) => {
            setTimeout(resolve, intervalMs);
        });
    }

    throw new Error(`waitFor: predicate never became true within ${String(timeoutMs)}ms`);
};

export default waitFor;
