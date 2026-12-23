import { describe, expect, it } from "vitest";

import { createWorker } from "../src/create-worker";
import { createQueryCoordinator, createStaticShardRegistry } from "../src/query-coordinator";

const calls: { functionPath: string; shardKey: string }[] = [];

const namespace = {
    get: (id: unknown) => {
        const shardKey = String(id);

        return {
            fetch: async (request: Request): Promise<Response> => {
                const body: { functionPath: string } = await request.json();

                calls.push({ functionPath: body.functionPath, shardKey });

                if (shardKey === "tenant-secret-co") {
                    return Response.json({ error: { code: "FORBIDDEN", message: "not a member" } }, { status: 403 });
                }

                return Response.json({ result: [] });
            },
        };
    },
    idFromName: (name: string) => name,
};

const worker = (): ReturnType<typeof createWorker> =>
    createWorker({
        authorizeFanOut: (identity, table) => identity !== null && table === "messages",
        functions: {
            "messages:deleteAll": { kind: "mutation" },
            "messages:hidden": { kind: "query", visibility: "internal" },
            "messages:list": { kind: "query" },
            "messages:sync": { kind: "action" },
        } as never,
        queryCoordinator: createQueryCoordinator({ registry: createStaticShardRegistry({ messages: ["tenant-a", "tenant-b", "tenant-secret-co"] }) }),
        resolveIdentity: () => {
            return { userId: "user_42" };
        },
        shardDO: namespace,
    });

const fanOut = async (functionPath: string, merge: Record<string, unknown>): Promise<{ body: Record<string, unknown>; status: number }> => {
    calls.length = 0;

    const response = await worker().fetch(
        new Request("https://app.example/_lunora/rpc", {
            body: JSON.stringify({ args: {}, fanOut: { merge, table: "messages" }, functionPath }),
            method: "POST",
        }),
        {},
        { waitUntil: () => undefined },
    );

    return { body: await response.json(), status: response.status };
};

describe("public fan-out", () => {
    it("fans a query out to every tenant shard", async () => {
        expect.hasAssertions();

        const result = await fanOut("messages:list", { kind: "concat" });

        expect(result.status).toBe(200);
        expect(calls.map((call) => call.shardKey).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["tenant-a", "tenant-b", "tenant-secret-co"]);
    });

    it.each(["messages:deleteAll", "messages:sync", "messages:hidden", "messages:unknown"])("refuses %s without dispatching a shard", async (functionPath) => {
        expect.hasAssertions();

        const result = await fanOut(functionPath, { kind: "concat" });

        expect({ dispatched: calls.length, status: result.status }).toStrictEqual({ dispatched: 0, status: 400 });
    });

    it("does not reveal shard keys in a shard error", async () => {
        expect.hasAssertions();

        const result = await fanOut("messages:list", { kind: "concat" });
        const errors = result.body.errors as Record<string, unknown>[];

        expect(errors).toHaveLength(1);
        expect(errors[0]).not.toHaveProperty("shardKey");
        expect(JSON.stringify(result.body)).not.toContain("tenant-secret-co");
    });

    it("accepts a known groupBy merge op", async () => {
        expect.hasAssertions();

        const result = await fanOut("messages:list", { kind: "groupBy", op: "max" });

        expect(result.status).toBe(200);
    });

    it("refuses an unknown groupBy merge op without dispatching", async () => {
        expect.hasAssertions();

        const result = await fanOut("messages:list", { kind: "groupBy", op: "constructor" });

        expect({ dispatched: calls.length, status: result.status }).toStrictEqual({ dispatched: 0, status: 400 });
    });
});
