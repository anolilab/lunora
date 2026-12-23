import type { SqlExec } from "./ctx-db";

/** One failed attempt to announce a table: compared by identity, so a later failure is never cleared by an earlier success. */
interface OwedAttempt {
    /** The D1 bookmarks the lost notices carried. */
    bookmarks: ReadonlyArray<string>;
}

/**
 * The changed tables each relay did not confirm. Without it a dropped notice would leave that relay's live queries stale until the
 * next write to the same table.
 *
 * Kept in `__lunora_relay_owed` and cached per wake: the write a notice reports is durable and so is the alarm that resends it, so an
 * owner evicted in between must still find what it owes. Only a failure writes to it.
 */
class RelayOwedChanges {
    private cache: Map<number, Map<string, OwedAttempt>> | undefined;

    public constructor(private readonly sql: () => SqlExec) {}

    /** Whether any relay is owed a table. */
    public get pending(): boolean {
        return this.byRelay().size > 0;
    }

    /** The relays owed a table. */
    public relays(): number[] {
        return [...this.byRelay().keys()];
    }

    /** What relay `index` is owed now, as a copy a send can hold across its await. */
    public of(index: number): ReadonlyMap<string, OwedAttempt> {
        return new Map(this.byRelay().get(index));
    }

    /** Relay `index` confirmed a notice that carried `sent`: clear those entries, except a table that failed again meanwhile. */
    public confirm(index: number, sent: ReadonlyMap<string, OwedAttempt>): void {
        const owed = this.byRelay().get(index);

        for (const [table, attempt] of sent) {
            if (owed?.get(table) === attempt) {
                owed.delete(table);
                this.sql().exec("DELETE FROM __lunora_relay_owed WHERE idx = ? AND tbl = ?", index, table);
            }
        }

        if (owed?.size === 0) {
            this.byRelay().delete(index);
        }
    }

    /** Relay `index` did not confirm a notice for `tables`. */
    public fail(index: number, tables: Iterable<string>, bookmarks: ReadonlyArray<string>): void {
        const owed = this.byRelay().get(index) ?? new Map<string, OwedAttempt>();

        for (const table of tables) {
            // Joined with what is owed already: a resend and a flush can overlap, and the older one may be the last to fail. Two are
            // enough, since a refresh given more than one reads at the primary, so a relay that stays away cannot grow the row.
            const attempt: OwedAttempt = { bookmarks: [...new Set([...(owed.get(table)?.bookmarks ?? []), ...bookmarks])].slice(0, 2) };

            owed.set(table, attempt);
            this.sql().exec(
                "INSERT OR REPLACE INTO __lunora_relay_owed (idx, tbl, bookmarks) VALUES (?, ?, ?)",
                index,
                table,
                JSON.stringify(attempt.bookmarks),
            );
        }

        if (owed.size > 0) {
            this.byRelay().set(index, owed);
        }
    }

    /** Relay `index` holds no sockets any more, so it is owed nothing. */
    public forget(index: number): void {
        if (this.byRelay().delete(index)) {
            this.sql().exec("DELETE FROM __lunora_relay_owed WHERE idx = ?", index);
        }
    }

    private byRelay(): Map<number, Map<string, OwedAttempt>> {
        if (this.cache !== undefined) {
            return this.cache;
        }

        const sql = this.sql();
        const owed = new Map<number, Map<string, OwedAttempt>>();

        sql.exec("CREATE TABLE IF NOT EXISTS __lunora_relay_owed (idx INTEGER NOT NULL, tbl TEXT NOT NULL, bookmarks TEXT NOT NULL, PRIMARY KEY (idx, tbl))");

        for (const row of sql.exec<{ bookmarks: string; idx: bigint | number; tbl: string }>("SELECT idx, tbl, bookmarks FROM __lunora_relay_owed")) {
            const index = Number(row.idx);
            const tables = owed.get(index) ?? new Map<string, OwedAttempt>();

            tables.set(row.tbl, { bookmarks: JSON.parse(row.bookmarks) as string[] });
            owed.set(index, tables);
        }

        this.cache = owed;

        return owed;
    }
}

export default RelayOwedChanges;
