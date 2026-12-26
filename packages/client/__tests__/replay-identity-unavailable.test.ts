import { afterEach, describe, expect, it, vi } from "vitest";

import { LunoraClient } from "../src/lunora-client";
import { createInMemoryPersistence } from "../src/persistence";
import { createSocketHarness, fnRef, jsonResponse, settle } from "./lib/harness";

// What the worker answers when the app's `resolveIdentity` threw: it never looked at the write.
const identityUnavailable = (): Response =>
    jsonResponse(
        { error: { code: "IDENTITY_UNAVAILABLE", message: "The caller's identity could not be resolved right now. Retry the call." } },
        { status: 503 },
    );

const createClient = (fetchImpl: typeof fetch) => {
    const { sockets, WebSocket } = createSocketHarness();
    const client = new LunoraClient({
        fetch: fetchImpl,
        heartbeatIntervalMs: 0,
        offlineQueue: { queueBeforeFirstConnect: true },
        persistence: createInMemoryPersistence(),
        url: "http://app.test",
        WebSocket,
    });

    client.subscribe(fnRef("todos.list"), {}, () => undefined);

    return { client, sockets };
};

describe("replay of a write the worker could not identify the caller for", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("keeps a lone write queued and delivers it once the resolver answers", async () => {
        expect.assertions(2);

        vi.useFakeTimers();

        let calls = 0;
        const fetchImpl = vi.fn<typeof fetch>(async () => {
            calls += 1;

            return calls <= 2 ? identityUnavailable() : jsonResponse({ result: { ok: true } });
        });
        const { client, sockets } = createClient(fetchImpl);
        const write = client.mutation(fnRef("todos.set"), { text: "kept" });

        await settle();
        sockets[0]?.open();
        await vi.advanceTimersByTimeAsync(40_000);

        await expect(write).resolves.toStrictEqual({ ok: true });
        expect(fetchImpl).toHaveBeenCalledTimes(3);

        client.close();
    });

    it("keeps every write of a batch queued when the whole batch is refused, and delivers them in order", async () => {
        expect.assertions(4);

        vi.useFakeTimers();

        let batches = 0;
        const delivered: string[] = [];
        const fetchImpl = vi.fn<typeof fetch>(async (_url, init) => {
            const { calls } = JSON.parse(init?.body as string) as { calls: { args: { text: string } }[] };

            batches += 1;

            if (batches === 1) {
                return identityUnavailable();
            }

            delivered.push(...calls.map((call) => call.args.text));

            return jsonResponse({
                results: calls.map((_call, id) => {
                    return { body: { result: { ok: true } }, id };
                }),
            });
        });
        const { client, sockets } = createClient(fetchImpl);
        const first = client.mutation(fnRef("todos.set"), { text: "first" });
        const second = client.mutation(fnRef("todos.set"), { text: "second" });

        await settle();
        sockets[0]?.open();
        await vi.advanceTimersByTimeAsync(40_000);

        await expect(first).resolves.toStrictEqual({ ok: true });
        await expect(second).resolves.toStrictEqual({ ok: true });
        expect(delivered).toStrictEqual(["first", "second"]);
        expect(client.pendingCount()).toBe(0);

        client.close();
    });

    it("keeps a batch slot the worker could not identify the caller for, and settles its siblings", async () => {
        expect.assertions(4);

        vi.useFakeTimers();

        let requests = 0;
        const fetchImpl = vi.fn<typeof fetch>(async (_url, init) => {
            requests += 1;

            // The first request is the batch of two; once the sibling has settled, the slot goes alone on the single-call path.
            if (requests > 1) {
                return jsonResponse({ result: { ok: true } });
            }

            const { calls } = JSON.parse(init?.body as string) as { calls: { args: { text: string } }[] };

            return jsonResponse({
                results: calls.map((call, id) =>
                    call.args.text === "slot"
                        ? { body: { error: { code: "IDENTITY_UNAVAILABLE", message: "retry" } }, id }
                        : { body: { result: { ok: true } }, id },
                ),
            });
        });
        const { client, sockets } = createClient(fetchImpl);
        const slot = client.mutation(fnRef("todos.set"), { text: "slot" });
        const sibling = client.mutation(fnRef("todos.set"), { text: "sibling" });

        await settle();
        sockets[0]?.open();
        await vi.advanceTimersByTimeAsync(40_000);

        await expect(slot).resolves.toStrictEqual({ ok: true });
        await expect(sibling).resolves.toStrictEqual({ ok: true });
        expect(fetchImpl).toHaveBeenCalledTimes(2);
        expect(client.pendingCount()).toBe(0);

        client.close();
    });
});
