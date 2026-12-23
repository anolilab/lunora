import type { Mock } from "vitest";
import { vi } from "vitest";

import type { InitialAuth } from "../../src/auth";
import type { LunoraClientOptions, User } from "../../src/types";
import { createSocketHarness } from "./harness";

/** Two sessions a server render could have resolved, for the adapters' `initialAuth` tests. */
export const ADA: InitialAuth = { status: "authenticated", user: { id: "ada" } };
export const BOB: InitialAuth = { status: "authenticated", user: { id: "bob" } };

export interface SessionFixture<Client> {
    /** Answer the oldest `getCurrentUser()` still waiting. */
    answer: (user: User | null) => void;
    client: Client;
    fetchImpl: Mock<typeof fetch>;
}

/**
 * A client whose identity resolves only when the test answers, over a socket that never connects. The caller constructs
 * it, because an adapter resolves `@lunora/client` to its build, whose class is not the one in `src`.
 */
export const createSessionFixture = <Client>(
    create: (options: Required<Pick<LunoraClientOptions, "fetch" | "url" | "WebSocket">> & { persistence: false }) => Client,
): SessionFixture<Client> => {
    const waiting: ((response: Response) => void)[] = [];
    const fetchImpl = vi.fn<typeof fetch>(
        async () =>
            new Promise<Response>((resolve) => {
                waiting.push(resolve);
            }),
    );
    const { WebSocket } = createSocketHarness();

    return {
        answer: (user) => {
            waiting.shift()?.(Response.json(user === null ? null : { session: { id: "s" }, user }));
        },
        client: create({ fetch: fetchImpl, persistence: false, url: "https://app.example", WebSocket }),
        fetchImpl,
    };
};
