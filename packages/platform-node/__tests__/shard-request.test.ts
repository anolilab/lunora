import { mergeDurableObjects, ShardDO } from "@lunora/do";
import type { DirectShardDirectory } from "@lunora/platform";
import { resolveShard } from "@lunora/platform";
import { describe, expect, it } from "vitest";

import type { NodeDurableObjectClass } from "../src/node-durable-object";
import { createNodeDurableObjectFactory } from "../src/node-durable-object";
import { createNodeShardNamespace } from "../src/node-shard-namespace";
import type { NodeShardRegistryOptions } from "../src/node-shard-registry";
import { createNodeShardRegistry } from "../src/node-shard-registry";
import { createShardFetch, createShardRequest, requestFor } from "../src/shard-request";

const URL_RPC = "https://shard.internal/rpc";
const init = {
    body: JSON.stringify({ args: { name: "Zoë 🌙" }, functionPath: "users:get" }),
    headers: { "content-type": "application/json", "X-Lunora-UserId": "u1" },
    method: "POST",
};

const pair = (): [string, Request][] => [
    ["the platform's Request", new Request(URL_RPC, init)],
    ["the stand-in", createShardRequest(URL_RPC, init)],
];

describe(createShardRequest, () => {
    it.each(pair())("%s: answers the members a shard reads", async (_name, request) => {
        expect.assertions(11);

        expect(request.url).toBe(URL_RPC);
        expect(request.method).toBe("POST");
        expect(request.headers.get("x-lunora-userid")).toBe("u1");
        expect(request.headers.get("CONTENT-TYPE")).toBe("application/json");
        expect(request.headers.get("absent")).toBeNull();
        expect(request.headers.has("X-LUNORA-USERID")).toBe(true);
        expect(request.headers.has("constructor")).toBe(false);
        expect(request.bodyUsed).toBe(false);
        await expect(request.clone().json()).resolves.toStrictEqual(JSON.parse(init.body));
        await expect(request.json()).resolves.toStrictEqual(JSON.parse(init.body));
        expect(request.bodyUsed).toBe(true);
    });

    it.each(pair())("%s: answers the members a shard does not read", async (_name, request) => {
        expect.assertions(6);

        expect(request.redirect).toBe("follow");
        expect(request.signal.aborted).toBe(false);
        expect([...request.headers]).toStrictEqual([
            ["content-type", "application/json"],
            ["x-lunora-userid", "u1"],
        ]);

        const bytes = await request.arrayBuffer();

        expect(new TextDecoder().decode(bytes)).toBe(init.body);
        expect(request.bodyUsed).toBe(true);
        await expect(request.text()).rejects.toThrow(TypeError);
    });

    it.each(pair())("%s: reads its body once", async (_name, request) => {
        expect.assertions(4);

        await expect(request.text()).resolves.toBe(init.body);
        await expect(request.json()).rejects.toThrow(TypeError);
        await expect(request.arrayBuffer()).rejects.toThrow(TypeError);
        expect(() => request.clone()).toThrow(TypeError);
    });

    it.each(pair())("%s: shows a changed header to every later read", (_name, request) => {
        expect.assertions(2);

        request.headers.set("x-lunora-userid", "u2");
        request.headers.delete("content-type");

        expect(request.headers.get("X-Lunora-UserId")).toBe("u2");
        expect(request.headers.has("content-type")).toBe(false);
    });

    it.each([
        ["before anything else is read", () => undefined],
        ["after the signal was read", (request: Request) => request.signal],
        ["after the headers were listed", (request: Request) => [...request.headers]],
    ])("carries a header changed %s into its clone and its real request", (_name, read) => {
        expect.assertions(3);

        for (const consume of [(request: Request) => request.clone(), (request: Request) => requestFor({}, request)]) {
            const request = createShardRequest(URL_RPC, init);

            read(request);
            request.headers.set("x-added", "present");

            expect(consume(request).headers.get("x-added")).toBe("present");
        }

        const request = createShardRequest(URL_RPC, init);
        const { headers } = request;

        read(request);
        requestFor({}, request).headers.set("x-added", "there");

        expect(headers.get("x-added")).toBe("there");
    });

    it.each([" key ", "\tkey\r\n", "", "  ", "a  b", "Zo\u{EB}"])("stores the header value %j as Headers does", (value) => {
        expect.assertions(2);

        const headers = { "x-lunora-mutation-id": value };
        const request = createShardRequest(URL_RPC, { ...init, headers });

        expect(request.headers.get("x-lunora-mutation-id")).toBe(new Headers(headers).get("x-lunora-mutation-id"));
        expect([...request.headers]).toStrictEqual([...new Headers(headers)]);
    });

    it("refuses a header value Headers refuses, and joins a name given twice", () => {
        expect.assertions(2);

        expect(() => createShardRequest(URL_RPC, { ...init, headers: { "x-lunora-mutation-id": "\u{1F319}" } })).toThrow(TypeError);
        expect(createShardRequest(URL_RPC, { ...init, headers: { "X-A": "1", "x-a": "2" } }).headers.get("x-a")).toBe("1, 2");
    });

    it("follows the signal it was given", () => {
        expect.assertions(1);

        const controller = new AbortController();
        const request = createShardRequest(URL_RPC, { ...init, signal: controller.signal });

        controller.abort();

        expect(request.signal.aborted).toBe(true);
    });
});

/** Send one stand-in to shard "a" of a registry over `onFetch`, as the runtime does. */
const callShard = async (onFetch: NodeShardRegistryOptions["onFetch"]): Promise<Response> => {
    const registry = createNodeShardRegistry({ onFetch });

    try {
        const response = await resolveShard(registry.directory, "a").fetch(createShardRequest(URL_RPC, init));

        return new Response(await response.text(), response);
    } finally {
        registry.close({ force: true });
    }
};

/** Whether the class that answered was handed the platform's own `Request`. */
const answer = (request: Request): Response => Response.json({ real: request instanceof Request });

/** What `new Request(request)` makes of it, which throws on a stand-in. */
const rebuilt = (request: Request): Response => answer(new Request(request, { headers: { "x-added": "1" } }));

class PlainShard extends ShardDO {
    // eslint-disable-next-line class-methods-use-this -- a dispatch stub has no instance state to reach for
    public handleRpc(functionPath: string): Promise<unknown> {
        return Promise.resolve({ functionPath });
    }
}

class FetchMethodShard extends PlainShard {
    // eslint-disable-next-line class-methods-use-this -- the override under test
    public override fetch(request: Request): Promise<Response> {
        return Promise.resolve(rebuilt(request));
    }
}

class FetchFieldShard extends PlainShard {
    // eslint-disable-next-line class-methods-use-this -- the override under test
    public override fetch = (request: Request): Promise<Response> => Promise.resolve(rebuilt(request));
}

class DispatchShard extends PlainShard {
    // eslint-disable-next-line class-methods-use-this -- the override under test
    protected override dispatchFetchCloudflare(request: Request): Promise<Response> {
        return Promise.resolve(rebuilt(request));
    }
}

class HandleShard extends PlainShard {
    // eslint-disable-next-line class-methods-use-this -- the override under test
    protected override handleFetchCloudflare(request: Request): Promise<Response> {
        return Promise.resolve(rebuilt(request));
    }
}

class OrderShard extends PlainShard {
    protected override admitInClientOrder(request: Request): Promise<() => void> {
        return super.admitInClientOrder(new Request(request.clone()));
    }
}

const instances = (shardClass: unknown): ReturnType<typeof createNodeDurableObjectFactory> =>
    // The factory types the state a class takes as `never`, which no concrete class is.
    createNodeDurableObjectFactory(shardClass as NodeDurableObjectClass, {});

describe(createShardFetch, () => {
    it.each([
        ["ShardDO", PlainShard],
        ["a merged class over it", mergeDurableObjects({ shard: PlainShard })],
    ])("hands %s the stand-in, and it answers", async (_name, shardClass) => {
        expect.assertions(3);

        const instanceFor = instances(shardClass);
        const seen: boolean[] = [];
        const response = await callShard(
            createShardFetch(async (shard) => {
                const instance = await instanceFor(shard);

                return {
                    fetch: (request) => {
                        seen.push(request instanceof Request);

                        return instance.fetch(request);
                    },
                    takesShardRequest: instance.takesShardRequest,
                };
            }),
        );

        expect(seen).toStrictEqual([false]);
        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toMatchObject({ result: { functionPath: "users:get" } });
    });

    it.each([
        ["a fetch method", FetchMethodShard],
        ["a fetch field", FetchFieldShard],
        ["dispatchFetchCloudflare", DispatchShard],
        ["handleFetchCloudflare", HandleShard],
        ["a fetch field, merged", mergeDurableObjects({ shard: FetchFieldShard })],
        ["dispatchFetchCloudflare, merged", mergeDurableObjects({ shard: DispatchShard })],
    ])("hands a shard that overrides %s a Request it can build on", async (_name, shardClass) => {
        expect.assertions(1);

        const response = await callShard(createShardFetch(instances(shardClass)));

        await expect(response.json()).resolves.toStrictEqual({ real: true });
    });

    it("hands a shard that overrides admitInClientOrder a Request it can build on", async () => {
        expect.assertions(1);

        const response = await callShard(createShardFetch(instances(OrderShard)));

        expect(response.status).toBe(200);
    });

    it("hands an embedder's own onFetch a Request", async () => {
        expect.assertions(1);

        const response = await callShard((request) => rebuilt(request));

        await expect(response.json()).resolves.toStrictEqual({ real: true });
    });
});

describe(createNodeShardNamespace, () => {
    it("hands a stub from the embedder's own directory a Request it can build on", async () => {
        expect.assertions(2);

        const own: DirectShardDirectory = {
            get: () => {
                return { fetch: (request) => Promise.resolve(rebuilt(request)) };
            },
            getByName: () => {
                return { fetch: (request) => Promise.resolve(rebuilt(request)) };
            },
        };
        const namespace = createNodeShardNamespace(own);

        for (const stub of [namespace.get("a"), namespace.getByName!("a")]) {
            // eslint-disable-next-line no-await-in-loop -- two calls, each asserted on its own
            const response = await stub.fetch(namespace.createRequest!(URL_RPC, init));

            // eslint-disable-next-line no-await-in-loop -- as above
            await expect(response.json()).resolves.toStrictEqual({ real: true });
        }
    });
});
