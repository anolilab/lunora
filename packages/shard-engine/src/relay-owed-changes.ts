/** One failed attempt to announce a table: compared by identity, so a later failure is never cleared by an earlier success. */
interface OwedAttempt {
    /** The D1 bookmarks the lost notices carried. */
    bookmarks: ReadonlyArray<string>;
}

/**
 * The changed tables each relay did not confirm. Without it a dropped notice would leave that relay's live queries stale until the
 * next write to the same table. Held in memory: the DO's alarm resends it seconds later, and an owner lost before that also loses the
 * write flush the notice was part of.
 */
class RelayOwedChanges {
    private readonly byRelay = new Map<number, Map<string, OwedAttempt>>();

    /** Whether any relay is owed a table. */
    public get pending(): boolean {
        return this.byRelay.size > 0;
    }

    /** The relays owed a table. */
    public relays(): number[] {
        return [...this.byRelay.keys()];
    }

    /** What relay `index` is owed now, as a copy a send can hold across its await. */
    public of(index: number): ReadonlyMap<string, OwedAttempt> {
        return new Map(this.byRelay.get(index));
    }

    /** Relay `index` confirmed a notice that carried `sent`: clear those entries, except a table that failed again meanwhile. */
    public confirm(index: number, sent: ReadonlyMap<string, OwedAttempt>): void {
        const owed = this.byRelay.get(index);

        for (const [table, attempt] of sent) {
            if (owed?.get(table) === attempt) {
                owed.delete(table);
            }
        }

        if (owed?.size === 0) {
            this.byRelay.delete(index);
        }
    }

    /** Relay `index` did not confirm a notice for `tables`. */
    public fail(index: number, tables: Iterable<string>, bookmarks: ReadonlyArray<string>): void {
        const owed = this.byRelay.get(index) ?? new Map<string, OwedAttempt>();
        const attempt: OwedAttempt = { bookmarks };

        for (const table of tables) {
            owed.set(table, attempt);
        }

        if (owed.size > 0) {
            this.byRelay.set(index, owed);
        }
    }

    /** Relay `index` holds no sockets any more, so it is owed nothing. */
    public forget(index: number): void {
        this.byRelay.delete(index);
    }
}

export type { OwedAttempt };
export { RelayOwedChanges };
