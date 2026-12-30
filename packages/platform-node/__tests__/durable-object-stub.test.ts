import type { DurableObjectNamespaceLike } from "@lunora/scheduler";
import { createScheduler, SchedulerDO } from "@lunora/scheduler";
import { afterEach, describe, expect, it } from "vitest";

import { createNodeDurableObjectFactory } from "../src/node-durable-object";
import { createNodeHttpServer } from "../src/node-http-server";
import { createNodeShardNamespace } from "../src/node-shard-namespace";
import type { NodeShardRegistryOptions } from "../src/node-shard-registry";
import { createNodeShardRegistry } from "../src/node-shard-registry";
import { createShardFetch } from "../src/shard-request";

/** A Durable Object stub's `fetch` on Cloudflare, which takes what the global one does. */
interface DurableObjectStub {
    fetch: (input: Request | URL | string, init?: RequestInit) => Promise<Response>;
}

describe("a Durable Object stub on the node host", () => {
    const cleanups: (() => Promise<void> | void)[] = [];

    afterEach(async () => {
        for (const cleanup of cleanups.splice(0).toReversed()) {
            // eslint-disable-next-line no-await-in-loop -- the listener closes before the databases its requests use
            await cleanup();
        }
    });

    const namespaceOf = (options: NodeShardRegistryOptions) => {
        const registry = createNodeShardRegistry(options);

        cleanups.push(async () => {
            registry.suspendAlarms();
            await registry.drain();
            registry.close();
        });

        return createNodeShardNamespace(registry.directory);
    };

    it("takes a URL and an init, as on Cloudflare", async () => {
        expect.assertions(4);

        const namespace = namespaceOf({
            onFetch: async (request) => Response.json([request.method, request.url, request.headers.get("x-test"), await request.text()]),
        });
        const stubs = [namespace.getByName?.("a"), namespace.get(namespace.idFromName("a"))] as unknown as DurableObjectStub[];
        const url = "https://object.internal/path?q=1";
        const init = { body: "hello", headers: { "x-test": "1" }, method: "POST" };

        for (const stub of stubs) {
            for (const call of [stub.fetch(url, init), stub.fetch(new URL(url), init)]) {
                // eslint-disable-next-line no-await-in-loop -- one assertion after the other
                const response = await call;

                // eslint-disable-next-line no-await-in-loop -- see above
                await expect(response.json()).resolves.toStrictEqual(["POST", url, "1", "hello"]);
            }
        }
    });

    it("runs a job scheduled through the SchedulerDO", async () => {
        expect.assertions(2);

        const dispatched = Promise.withResolvers<{ authorization: string | null; body: unknown; path: string }>();
        const server = await createNodeHttpServer({
            fetch: async (request) => {
                dispatched.resolve({ authorization: request.headers.get("authorization"), body: await request.json(), path: new URL(request.url).pathname });

                return Response.json({ result: null });
            },
        });

        cleanups.push(async () => server.close());

        const environment = { LUNORA_ADMIN_TOKEN: "node-scheduler-test", LUNORA_ORIGIN_URL: server.origin };
        const instanceFor = createNodeDurableObjectFactory(SchedulerDO, environment);
        const namespace = namespaceOf({
            onAlarm: async (shard) => {
                const instance = await instanceFor(shard);

                await instance.alarm?.();
            },
            onFetch: createShardFetch(instanceFor),
        });
        const scheduler = createScheduler({ env: environment, namespace: namespace as unknown as DurableObjectNamespaceLike });

        await expect(scheduler.runAfter(0, "emails:send" as never, { to: "ada" } as never)).resolves.toStrictEqual(expect.any(String));
        await expect(dispatched.promise).resolves.toMatchObject({
            body: { args: { to: "ada" }, functionPath: "emails:send" },
            path: "/_lunora/scheduler/dispatch",
        });
    });
});
