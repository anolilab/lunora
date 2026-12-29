import { vi } from "vitest";

import type { MockClientHooks } from "./mock-client";
import { createMockClient } from "./mock-client";

/** The fake local replica a mock client holds: rows per table, an open state, and the listeners `subscribeLocal` registered. */
interface FakeReplica {
    /** Opens the replica and notifies, as the real one does once the persisted rows are loaded. */
    open: () => void;
    /** Every `subscribe` call that opted into the replica, and whether it has been released. */
    readonly optIns: { active: boolean; ref: string }[];
    /** Replaces a function's table and notifies. */
    setRows: (ref: string, rows: Record<string, unknown>[]) => void;
}

interface ReplicaMock extends MockClientHooks {
    localRows: ReturnType<typeof vi.fn<(reference: { __lunoraRef: string }) => unknown[]>>;
    replica: FakeReplica;
    subscribeLocal: ReturnType<typeof vi.fn<(listener: () => void) => () => void>>;
}

const tableOf = (ref: string): string => `fn_${ref.replaceAll(/[/:.]/g, "_")}`;

class NotReady extends Error {
    public constructor() {
        super("the local replica is not open yet");
        this.name = "LocalReplicaNotReadyError";
    }
}

/**
 * A mock client that also behaves like one built with a `localReplica`: `subscribe(..., { mirror: true })` opts the
 * query in, `localRows` reads the table of the function from rows the test sets, and `subscribeLocal` fires on `open` / `setRows`.
 * `withReplica: false` models a client without the option, whose two local methods throw `TypeError`.
 */
const createReplicaMock = ({
    queryImpl,
    withReplica = true,
}: { queryImpl?: (ref: string, args: unknown) => unknown; withReplica?: boolean } = {}): ReplicaMock => {
    const mock = createMockClient(queryImpl);
    const client = mock.asClient as unknown as Record<string, unknown>;
    const tables = new Map<string, Record<string, unknown>[]>();
    const listeners = new Set<() => void>();
    const optIns: FakeReplica["optIns"] = [];
    let opened = false;

    const notify = (): void => {
        for (const listener of listeners) {
            listener();
        }
    };

    const plainSubscribe = mock.subscribe.getMockImplementation() as (...input: unknown[]) => () => void;

    mock.subscribe.mockImplementation((reference, args, callback, options) => {
        const mirror = (options as { mirror?: boolean } | undefined)?.mirror === true;

        if (mirror && !withReplica) {
            throw new TypeError("no `localReplica` option");
        }

        const release = plainSubscribe(reference, args, callback, options);

        if (!mirror) {
            return release;
        }

        const entry = { active: true, ref: reference.__lunoraRef };

        optIns.push(entry);

        return () => {
            entry.active = false;
            release();
        };
    });

    const localRows = vi.fn<(reference: { __lunoraRef: string }) => unknown[]>((reference) => {
        if (!withReplica) {
            throw new TypeError("no `localReplica` option");
        }

        if (!opened) {
            throw new NotReady();
        }

        const table = tableOf(reference.__lunoraRef);
        const rows = tables.get(table);

        if (rows === undefined) {
            throw new Error(`no such table: ${table}`);
        }

        return rows;
    });
    const subscribeLocal = vi.fn<(listener: () => void) => () => void>((listener) => {
        if (!withReplica) {
            throw new TypeError("no `localReplica` option");
        }

        listeners.add(listener);

        return () => {
            listeners.delete(listener);
        };
    });

    client.localRows = localRows;
    client.subscribeLocal = subscribeLocal;

    return {
        ...mock,
        localRows,
        replica: {
            open: () => {
                opened = true;
                notify();
            },
            optIns,
            setRows: (ref, rows) => {
                tables.set(tableOf(ref), rows);
                notify();
            },
        },
        subscribeLocal,
    };
};

// Every window the replica was given, in order: a first-match lookup would pass for the wrong attachment.
const mirrorWindows = (mock: ReplicaMock): (number | undefined)[] =>
    mock.subscribe.mock.calls
        .map((call) => call[3] as { keepWarmMs?: number; mirror?: boolean } | undefined)
        .filter((options) => options?.mirror === true)
        .map((options) => options?.keepWarmMs);

// The shard of every mirror attachment, in order.
const mirrorShards = (mock: ReplicaMock): (string | undefined)[] =>
    mock.subscribe.mock.calls
        .map((call) => call[3] as { mirror?: boolean; shardKey?: string } | undefined)
        .filter((options) => options?.mirror === true)
        .map((options) => options?.shardKey);

export { createReplicaMock, mirrorShards, mirrorWindows };
export type { ReplicaMock };
