import { ShardDO } from "@lunora/do";
import { markTakesShardRequest, takesShardRequest } from "@lunora/platform";
import { describe, expect, it } from "vitest";

import { createNodeDurableObjectFactory } from "../src/node-durable-object";
import { createNodeShardNamespace } from "../src/node-shard-namespace";
import type { NodeShardRegistryOptions } from "../src/node-shard-registry";
import { createNodeShardRegistry } from "../src/node-shard-registry";
import { createShardFetch, createShardRequest } from "../src/shard-request";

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

    it("follows the signal it was given", () => {
        expect.assertions(1);

        const controller = new AbortController();
        const request = createShardRequest(URL_RPC, { ...init, signal: controller.signal });

        controller.abort();

        expect(request.signal.aborted).toBe(true);
    });
});

/** Send one stand-in to shard "a" of a registry over `onFetch`, as the runtime does. */
const callShard = async (onFetch: NodeShardRegistryOptions["onFetch"]): Promise<void> => {
    const registry = createNodeShardRegistry({ onFetch });

    try {
        const namespace = createNodeShardNamespace(registry.directory);

        await namespace.getByName?.("a").fetch(createShardRequest(URL_RPC, init));
    } finally {
        registry.close({ force: true });
    }
};

describe(createShardFetch, () => {
    const seen: Request[] = [];

    class Marked {
        // eslint-disable-next-line class-methods-use-this -- the instance shape a shard class has
        public async fetch(request: Request): Promise<Response> {
            seen.push(request);

            return new Response(await request.text());
        }

        static {
            markTakesShardRequest(this.prototype);
        }
    }

    class Overriding extends Marked {
        public override async fetch(request: Request): Promise<Response> {
            return super.fetch(new Request(request, { headers: { "x-added": "1" } }));
        }
    }

    it("hands a marked fetch the stand-in", async () => {
        expect.assertions(2);

        seen.length = 0;

        await callShard(createShardFetch(createNodeDurableObjectFactory(Marked, {})));

        expect(seen).toHaveLength(1);
        expect(seen[0]).not.toBeInstanceOf(Request);
    });

    it("hands a subclass that overrides a marked fetch a Request it can build on", async () => {
        expect.assertions(3);

        seen.length = 0;

        await callShard(createShardFetch(createNodeDurableObjectFactory(Overriding, {})));

        expect(seen).toHaveLength(1);
        expect(seen[0]).toBeInstanceOf(Request);
        expect(seen[0]?.headers.get("x-added")).toBe("1");
    });

    it("hands an embedder's own onFetch a Request", async () => {
        expect.assertions(3);

        const requests: Request[] = [];

        await callShard(async (request) => {
            requests.push(request);

            return new Response(await request.text());
        });

        expect(requests).toHaveLength(1);
        expect(requests[0]).toBeInstanceOf(Request);
        expect(requests[0]?.headers.get("x-lunora-userid")).toBe("u1");
    });

    it("finds ShardDO's own fetch marked", () => {
        expect.assertions(1);

        expect(takesShardRequest(ShardDO.prototype)).toBe(true);
    });
});
