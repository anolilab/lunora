import { expect } from "vitest";

/**
 * Behavioural parity of the query `source` option across the framework adapters that have it. Each adapter's
 * `source-modes.test.ts` supplies a thin {@link SourceDriver}; every scenario here drives one fake client that behaves like
 * a client built with a `localReplica` (or without one) and asserts only what a consumer can observe.
 *
 * Test-only and imported by relative path, like `adapter-scenarios.ts`.
 */

type Source = "local" | "local-then-network" | "network";

/** Structural stand-in for a `FunctionReference`. */
interface FakeRef {
    readonly __lunoraRef: string;
}

interface Mounted<T> {
    current: () => T;
    dispose: () => void;
}

interface SourceDriver {
    /** Run `fn` inside the framework's update batch (React's `act`); a plain call elsewhere. */
    act: (fn: () => Promise<void> | void) => Promise<void>;
    /** Mount the framework's query binding on `ref` with `source` (`undefined` leaves the option out). */
    query: (
        client: unknown,
        ref: FakeRef,
        args: Record<string, unknown> | "skip",
        source: Source | undefined,
        onError?: (error: { message: string }) => void,
    ) => Mounted<unknown>;
}

interface OptIn {
    active: boolean;
    ref: string;
}

interface SourceClient {
    /** The fake, typed loosely: each driver casts it to its `LunoraClient`. */
    client: unknown;
    /** Local reads the client was asked for. */
    localReads: () => number;
    /** The server confirms `value` as the result of `ref`: every network subscriber receives it. */
    network: (ref: string, value: unknown) => void;
    /** Opens the replica, as the real one does once the persisted rows are loaded. */
    open: () => void;
    /** Every `subscribe` call that opted into the replica. */
    optIns: OptIn[];
    /** Replaces a function's table and notifies. */
    setRows: (ref: string, rows: Record<string, unknown>[]) => void;
    /** Every `subscribeLocal` call. */
    subscribedLocal: () => number;
}

const tableOf = (ref: string): string => `fn_${ref.replaceAll(/[/:.]/g, "_")}`;

/** What `localQuery` throws while the replica cannot answer. */
class NotReady extends Error {
    public constructor() {
        super("the local replica is not open yet");
        this.name = "LocalReplicaNotReadyError";
    }
}

/** A fake client with the surface the query bindings touch. `withReplica: false` models a client built without the option. */
const createSourceClient = ({ withReplica = true }: { withReplica?: boolean } = {}): SourceClient => {
    const callbacks = new Map<string, Set<(value: unknown) => void>>();
    const tables = new Map<string, Record<string, unknown>[]>();
    const listeners = new Set<() => void>();
    const optIns: OptIn[] = [];
    let opened = false;
    let reads = 0;
    let subscribedLocal = 0;

    const notify = (): void => {
        for (const listener of listeners) {
            listener();
        }
    };

    const client = {
        localQuery: (sql: string): unknown[] => {
            reads += 1;

            if (!withReplica) {
                throw new TypeError("no `localReplica` option");
            }

            if (!opened) {
                throw new NotReady();
            }

            const table = /FROM `([^`]+)`/.exec(sql)?.[1] ?? "";
            const rows = tables.get(table);

            if (rows === undefined) {
                throw new Error(`no such table: ${table}`);
            }

            return rows;
        },
        subscribe: (ref: FakeRef, _args: unknown, callback: (value: unknown) => void, options?: { mirror?: boolean }): (() => void) => {
            const mirror = options?.mirror === true;

            if (mirror && !withReplica) {
                throw new TypeError("no `localReplica` option");
            }

            const entry: OptIn | undefined = mirror ? { active: true, ref: ref.__lunoraRef } : undefined;
            const set = callbacks.get(ref.__lunoraRef) ?? new Set();

            callbacks.set(ref.__lunoraRef, set);
            set.add(callback);

            if (entry !== undefined) {
                optIns.push(entry);
            }

            return () => {
                set.delete(callback);

                if (entry !== undefined) {
                    entry.active = false;
                }
            };
        },
        subscribeLocal: (listener: () => void): (() => void) => {
            subscribedLocal += 1;

            if (!withReplica) {
                throw new TypeError("no `localReplica` option");
            }

            listeners.add(listener);

            return () => {
                listeners.delete(listener);
            };
        },
    };

    return {
        client,
        localReads: () => reads,
        network: (ref, value) => {
            for (const callback of callbacks.get(ref) ?? []) {
                callback(value);
            }
        },
        open: () => {
            opened = true;
            notify();
        },
        optIns,
        setRows: (ref, rows) => {
            tables.set(tableOf(ref), rows);
            notify();
        },
        subscribedLocal: () => subscribedLocal,
    };
};

const LIST: FakeRef = { __lunoraRef: "todos:list" };
const NO_ARGS: Record<string, unknown> = {};

// The same query's rows on both sides: the server sends a boolean and a nested object, the replica holds `1` and JSON text,
// so a fixture of flat strings would pass for the wrong reason.
const SERVER_ROWS = [{ done: true, id: "a", meta: { tag: "x" }, title: "network" }];
const LOCAL_ROWS = [{ done: 1, id: "a", meta: '{"tag":"x"}', title: "local" }];

interface SourceScenario {
    name: string;
    run: (driver: SourceDriver) => Promise<void>;
}

// Each scenario is a named const so its `expect`s read as a helper's, run from the adapter's `it`.

const defaultSourceReadsTheNetwork = async (driver: SourceDriver, source: Source | undefined): Promise<void> => {
    const fake = createSourceClient();

    fake.open();
    fake.setRows("todos:list", LOCAL_ROWS);

    const mounted = driver.query(fake.client, LIST, NO_ARGS, source);

    await driver.act(() => {
        fake.network("todos:list", SERVER_ROWS);
    });

    expect(mounted.current()).toStrictEqual(SERVER_ROWS);
    expect(fake.optIns).toHaveLength(0);
    expect(fake.localReads()).toBe(0);
    expect(fake.subscribedLocal()).toBe(0);

    mounted.dispose();
};

const defaultSourceLeftOut = async (driver: SourceDriver): Promise<void> => defaultSourceReadsTheNetwork(driver, undefined);

const defaultSourceSpelledOut = async (driver: SourceDriver): Promise<void> => defaultSourceReadsTheNetwork(driver, "network");

const localReadsTheReplica = async (driver: SourceDriver): Promise<void> => {
    const fake = createSourceClient();
    const mounted = driver.query(fake.client, LIST, NO_ARGS, "local");

    // Nothing is known until the replica is open and holds the table: not an empty list.
    expect(mounted.current()).toBeUndefined();

    await driver.act(() => {
        fake.open();
        fake.setRows("todos:list", LOCAL_ROWS);
    });

    expect(mounted.current()).toStrictEqual(LOCAL_ROWS);

    await driver.act(() => {
        fake.network("todos:list", SERVER_ROWS);
    });

    expect(mounted.current()).toStrictEqual(LOCAL_ROWS);
    expect(fake.optIns.map((entry) => entry.ref)).toStrictEqual(["todos:list"]);

    await driver.act(() => {
        fake.setRows("todos:list", []);
    });

    // Once the table exists an empty result is a real, empty answer.
    expect(mounted.current()).toStrictEqual([]);

    mounted.dispose();

    expect(fake.optIns.every((entry) => !entry.active)).toBe(true);
};

const localThenNetworkSwitchesToTheNetwork = async (driver: SourceDriver): Promise<void> => {
    const fake = createSourceClient();

    fake.open();
    fake.setRows("todos:list", LOCAL_ROWS);

    const mounted = driver.query(fake.client, LIST, NO_ARGS, "local-then-network");

    expect(mounted.current()).toStrictEqual(LOCAL_ROWS);

    await driver.act(() => {
        fake.network("todos:list", SERVER_ROWS);
    });

    expect(mounted.current()).toStrictEqual(SERVER_ROWS);
    expect(fake.optIns.map((entry) => entry.ref)).toStrictEqual(["todos:list"]);

    mounted.dispose();

    expect(fake.optIns.every((entry) => !entry.active)).toBe(true);
};

const noReplicaReadsNoLocalRows = async (driver: SourceDriver): Promise<void> => {
    const fake = createSourceClient({ withReplica: false });
    const local = driver.query(fake.client, LIST, NO_ARGS, "local");
    const fallback = driver.query(fake.client, LIST, NO_ARGS, "local-then-network");

    await driver.act(() => {
        fake.network("todos:list", SERVER_ROWS);
    });

    expect(local.current()).toBeUndefined();
    expect(fallback.current()).toStrictEqual(SERVER_ROWS);

    local.dispose();
    fallback.dispose();
};

const skipReadsNothing = async (driver: SourceDriver): Promise<void> => {
    for (const source of ["local", "local-then-network"] as const) {
        const fake = createSourceClient();

        fake.open();
        fake.setRows("todos:list", LOCAL_ROWS);

        const mounted = driver.query(fake.client, LIST, "skip", source);

        expect(mounted.current()).toBeUndefined();
        expect(fake.localReads()).toBe(0);
        expect(fake.optIns).toHaveLength(0);

        mounted.dispose();
    }
};

const refusalIsReportedThroughOnError = async (driver: SourceDriver): Promise<void> => {
    // A client built without the option: the replica refuses the opt-in, and the binding says so instead of staying silent.
    const fake = createSourceClient({ withReplica: false });
    const messages: string[] = [];
    const mounted = driver.query(fake.client, LIST, NO_ARGS, "local", (error) => {
        messages.push(error.message);
    });

    expect(messages).toContain("no `localReplica` option");

    mounted.dispose();
};

const serverRenderReadsNothing = async (driver: SourceDriver, source: "local" | "local-then-network"): Promise<void> => {
    const fake = createSourceClient();

    fake.open();
    fake.setRows("todos:list", LOCAL_ROWS);

    const mounted = driver.query(fake.client, LIST, NO_ARGS, source);

    expect(mounted.current()).toBeUndefined();
    expect(fake.localReads()).toBe(0);
    expect(fake.subscribedLocal()).toBe(0);
    expect(fake.optIns).toHaveLength(0);

    mounted.dispose();
};

/**
 * A server render: the driver mounts with no browser (`window` absent), and no mode reads or opts into a replica
 * there, whatever the client holds. Run it outside `sourceScenarios`, which want the browser.
 */
const serverRenderScenario = async (driver: SourceDriver): Promise<void> => {
    await serverRenderReadsNothing(driver, "local");
    await serverRenderReadsNothing(driver, "local-then-network");
};

/** Run from each adapter's `source-modes.test.ts` as `it.each(sourceScenarios)("$name", ({ run }) => run(driver))`. */
const sourceScenarios: SourceScenario[] = [
    { name: "the default source, left out, reads the network and never touches the replica", run: defaultSourceLeftOut },
    { name: "the default source, spelled network, reads the network and never touches the replica", run: defaultSourceSpelledOut },
    { name: 'source "local" returns the replica rows, opts the query in, and ignores the network value', run: localReadsTheReplica },
    { name: 'source "local-then-network" returns the replica rows first and the network value once it arrives', run: localThenNetworkSwitchesToTheNetwork },
    { name: 'source "skip" args read nothing in either local mode', run: skipReadsNothing },
    { name: "a client without a replica reports the refusal through onError", run: refusalIsReportedThroughOnError },
    { name: "a client without a replica reads no local rows: local stays empty, local-then-network falls back to the network", run: noReplicaReadsNoLocalRows },
];

export type { FakeRef, Mounted, Source, SourceDriver };
export { createSourceClient, LOCAL_ROWS, serverRenderScenario, sourceScenarios };
