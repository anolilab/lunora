/** Runs the work queued under one key in the order it was queued. Different keys never wait on each other. */
// eslint-disable-next-line import/prefer-default-export -- named export: import sites stay uniform, per the repo's no-default-mixing convention
export class KeyedQueue {
    /** The last work queued per key. Self-draining: an entry goes once its chain settles and nothing newer has replaced it. */
    private readonly tails = new Map<string, Promise<unknown>>();

    /**
     * Run `work` after everything already queued under `key`, whatever its outcome: a failure must not stall the work behind it.
     * Without a key there is nothing to order against, so it runs at once.
     */
    public async run<T>(key: string | undefined, work: () => Promise<T>): Promise<T> {
        if (key === undefined) {
            return work();
        }

        const next = (this.tails.get(key) ?? Promise.resolve()).then(work, work);
        // A holder rather than the promise itself, only so `drain` can name the
        // tail it is about to become without reading its own declaration.
        const tail: { chain?: Promise<undefined> } = {};
        // Drop the entry only while it is still the tail: work queued behind
        // this has already replaced it, and deleting then would let the NEXT
        // work skip the chain it was supposed to follow.
        const drain = (): undefined => {
            if (this.tails.get(key) === tail.chain) {
                this.tails.delete(key);
            }

            return undefined;
        };
        // Both arms, so a failure neither stalls the queue behind it nor
        // surfaces as an unhandled rejection on the copy the map holds.
        const settled = next.then(drain, drain);

        tail.chain = settled;
        this.tails.set(key, settled);

        return next;
    }
}
