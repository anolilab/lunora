/**
 * The one definition of a query hook's `source` option, shared by every framework
 * adapter (`@lunora/react`, `@lunora/vue`, `@lunora/solid`, `@lunora/svelte`, and the
 * local replica's own table naming in `@lunora/replica`).
 *
 * `"network"` is the default and never touches this file's runtime: a hook only
 * builds a {@link createLocalRows} store when the caller asked for `"local"` or
 * `"local-then-network"`. The two local modes read the rows a client mirrored into its
 * local replica (`localReplica` client option) for the same query: they are what the
 * server has **confirmed**, so an optimistic write shows up after the frame that
 * confirms it, and a write made offline not until reconnect.
 *
 * Both local modes keep the live subscription open (opted into the replica with
 * `mirror: true`): the replica is fed by the frames of a subscribed query, so a hook that
 * only read it would freeze at whatever an earlier session persisted. What differs is
 * what the hook returns: `"local"` never returns the network value, `"local-then-network"`
 * returns the local rows until the network value arrives, and from then on the network value.
 *
 * Like the repo's other `shared/` helpers this is deliberately **not** a package:
 * consumers import it by relative path and the bundler inlines it. It stays
 * zero-dependency, which is why the `@lunora/client` surface it needs is mirrored
 * structurally below and `@lunora/replica` is never imported (an optional peer of the
 * client, absent from most apps). Consumers must drop `outDir`/`rootDir` from their
 * `tsconfig.json` (TS6059 for this out-of-package file under `tsc --noEmit`).
 */

/** Where a query hook reads its value from. */
type QuerySource = "local" | "local-then-network" | "network";

/**
 * What one SQL cell of a mirrored row looks like next to the value the server sent: the
 * replica stores a boolean as `0`/`1`, a nested object or array (and a `Date`) as JSON text, and
 * `undefined` and `null` as `NULL`. Numbers, strings and bytes are stored as they are; an integer
 * comes back as a `number` or a `bigint` depending on the SQLite driver.
 */
type LocalValue<V> = V extends bigint
    ? bigint | number
    : V extends Uint8Array | number | string
      ? V
      : V extends boolean
        ? number
        : V extends undefined | null
          ? null
          : V extends object
            ? string
            : V;

/** A row of a query's result as the local replica holds it, see {@link LocalValue}. */
type LocalRow<R> = { [K in keyof R]: LocalValue<R[K]> };

/**
 * The rows a local read returns for a query whose server result is `T`. The replica keeps one table of
 * rows per function: an array of objects is stored as it is (in no guaranteed order), a single object as a
 * one-row table, and anything else (a scalar, `null`, an array of scalars) as an empty one. Rows the server
 * sent without a primary key are stored under a derived `id`.
 */
type LocalRowsOf<T> = T extends readonly (infer R)[] ? (R extends object ? LocalRow<R>[] : never[]) : T extends object ? LocalRow<T>[] : never[];

/** What a query hook returns for `source` `S`, given the network value `T` (`undefined` while nothing is known yet). */
type QueryValue<T, S extends QuerySource> = S extends "network" ? T : S extends "local" ? LocalRowsOf<T> : T | LocalRowsOf<T>;

/**
 * The slice of `LunoraClient` a local read needs. Structural, so a client the app built without a
 * `localReplica` (every server render, most apps) still fits: its two local methods throw and the
 * read below turns that into "no rows".
 */
interface LocalSourceClient {
    localQuery: (sql: string) => unknown[];
    subscribe: (
        functionRef: { __lunoraRef: string },
        args: Record<string, unknown>,
        callback: (data: unknown) => void,
        options?: { mirror?: boolean; onError?: (error: { message: string }) => void; shardKey?: string },
    ) => () => void;
    subscribeLocal: (listener: () => void) => () => void;
}

interface LocalRowsInput {
    args: Record<string, unknown>;
    functionRef: { __lunoraRef: string };
    /** Told when the replica refuses the query (another argument set of the function is already mirrored, or no `localReplica`). */
    onError?: (error: { message: string }) => void;
    /** Whether the subscription the replica rides on also reports the server's errors for it: `"local"` has no other hook doing it. */
    reportSubscriptionErrors: boolean;
    shardKey?: string;
}

/** A read of the mirrored rows that a framework binds to its own reactive primitive. */
interface LocalRowsStore<R> {
    /** The rows, or `undefined` while they cannot be read (replica not open yet, no row mirrored yet, no replica, server). The same array until something changed. */
    getSnapshot: () => R[] | undefined;
    /** Opts the query into the replica and listens for changes to it; the returned function undoes both. */
    subscribe: (listener: () => void) => () => void;
}

/** The replica's table for a function: `todos:list` is `fn_todos_list`. */
const localTableName = (functionRef: string): string => `fn_${functionRef.replaceAll(/[/:.]/g, "_")}`;

const noop = (): void => {};

/** What a hook that does not read locally binds to, so its hooks stay unconditional. */
const INERT_LOCAL_ROWS: LocalRowsStore<never> = { getSnapshot: () => undefined, subscribe: () => noop };

/**
 * The value a hook returns: the one place `source` decides between the two values. A hook returns
 * only this value, so where it came from can be reported later without changing a return shape.
 */
const resolveSourceValue = <N, L>(source: QuerySource, network: N | undefined, local: L | undefined): L | N | undefined => {
    if (source === "network") {
        return network;
    }

    if (source === "local") {
        return local;
    }

    return network === undefined ? local : network;
};

// Not generic: `<R>(…) =>` is read as JSX by the React build's Babel pass over this file. Callers type the rows they bind.
const createLocalRows = (client: LocalSourceClient, input: LocalRowsInput): LocalRowsStore<unknown> => {
    const sql = `SELECT * FROM \`${localTableName(input.functionRef.__lunoraRef).replaceAll("`", "``")}\``;
    let rows: unknown[] | undefined;
    let fresh = false;

    const read = (): unknown[] | undefined => {
        if (!fresh) {
            try {
                rows = client.localQuery(sql);
            } catch {
                // The replica is still opening, the identity is not known, the table is not created yet, or the client has
                // no `localReplica`: "cannot know", which must not read as the empty table a real "no rows" answers with.
                rows = undefined;
            }

            fresh = true;
        }

        return rows;
    };

    return {
        getSnapshot: read,
        subscribe: (listener) => {
            const stale = (): void => {
                fresh = false;
                listener();
            };

            let release = noop;

            try {
                release = client.subscribe(input.functionRef, input.args, noop, {
                    mirror: true,
                    onError: input.reportSubscriptionErrors ? input.onError : undefined,
                    shardKey: input.shardKey,
                });
            } catch (error) {
                input.onError?.({ message: error instanceof Error ? error.message : String(error) });
            }

            let stopListening = noop;

            try {
                stopListening = client.subscribeLocal(stale);
            } catch {
                // No `localReplica` on this client: nothing will ever be readable, which `read` already says.
            }

            // The replica may have opened between the render that read the snapshot and now.
            fresh = false;

            return () => {
                stopListening();
                release();
            };
        },
    };
};

/** {@link createLocalRows} for a framework that holds its own state: calls `onRows` now and after every change; returns the teardown. */
const watchLocalRows = (client: LocalSourceClient, input: LocalRowsInput, onRows: (rows: unknown[] | undefined) => void): (() => void) => {
    const store = createLocalRows(client, input);
    const stop = store.subscribe(() => {
        onRows(store.getSnapshot());
    });

    onRows(store.getSnapshot());

    return stop;
};

export type { LocalRow, LocalRowsInput, LocalRowsOf, LocalRowsStore, LocalSourceClient, LocalValue, QuerySource, QueryValue };
export { createLocalRows, INERT_LOCAL_ROWS, localTableName, resolveSourceValue, watchLocalRows };
