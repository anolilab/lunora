import type { LocalReplicaPort, LocalReplicaStorage } from "@lunora/client";
import { useQuery as reactUseQuery } from "@lunora/react";
import { describe, expect, it, vi } from "vitest";

import { createLunoraClient, useQuery } from "../src/index";

const fakePort = (): LocalReplicaPort => {
    return {
        close: vi.fn<() => void>(),
        confirmed: vi.fn<(key: string, value: unknown) => void>(),
        identityRetired: vi.fn<() => void>(),
        query: vi.fn<(sql: string) => unknown[]>(() => [{ id: "a" }]) as unknown as LocalReplicaPort["query"],
        reconcile: vi.fn<() => void>(),
        register: vi.fn<(key: string, functionRef: { __lunoraRef: string }, confirmedValue?: unknown) => void>(),
        release: vi.fn<(key: string) => void>(),
        rows: vi.fn<LocalReplicaPort["rows"]>(),
        subscribe: vi.fn<(listener: () => void) => () => void>(() => () => undefined),
        whenReady: vi.fn<() => Promise<void>>(async () => undefined),
    };
};

describe("localReplica on the native client", () => {
    it("hands the localReplica option to the client the factory builds", () => {
        expect.assertions(2);

        const connect = vi.fn<LocalReplicaStorage["connect"]>(fakePort);
        const client = createLunoraClient({ localReplica: { storage: { connect } }, url: "http://app.test" });

        expect(connect).toHaveBeenCalledTimes(1);
        expect(client.localQuery("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "a" }]);

        client.close();
    });

    it("re-exports the React useQuery, so its source option is the native one too", () => {
        expect.assertions(1);

        expect(useQuery).toBe(reactUseQuery);
    });
});
