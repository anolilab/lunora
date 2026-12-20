import type { EnvironmentInjector } from "@angular/core";
import { createEnvironmentInjector, Injector } from "@angular/core";
import type { LocalReplicaPort, LocalReplicaStorage } from "@lunora/client";
import { describe, expect, it, vi } from "vitest";

import { LUNORA_CLIENT, provideLunora } from "../src/client";

/** A replica port that answers `localQuery` with one fixed row and records what the client did to it. */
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

describe("provideLunora localReplica", () => {
    it("hands the localReplica option to the client it builds", () => {
        expect.assertions(2);

        const port = fakePort();
        const connect = vi.fn<LocalReplicaStorage["connect"]>(() => port);
        const injector = createEnvironmentInjector(
            [provideLunora({ localReplica: { storage: { connect } }, url: "http://app.test" })],
            Injector.NULL as EnvironmentInjector,
        );
        const client = injector.get(LUNORA_CLIENT);

        expect(connect).toHaveBeenCalledTimes(1);
        expect(client.localQuery("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "a" }]);

        injector.destroy();
        client.close();
    });

    it("leaves the client without a replica when the option is absent", () => {
        expect.assertions(1);

        const injector = createEnvironmentInjector([provideLunora({ url: "http://app.test" })], Injector.NULL as EnvironmentInjector);
        const client = injector.get(LUNORA_CLIENT);

        expect(() => client.localQuery("SELECT 1")).toThrow("no `localReplica` option");

        injector.destroy();
        client.close();
    });
});
