import { describe, expect, it } from "vitest";

import { RELATION_HOP_HEADER, signRelationHop } from "../../../shared/relation-hop";
import type { ExecutionContextLike } from "../src/create-worker";
import { createWorker } from "../src/create-worker";
import { createCrossShardRelationCapabilities } from "../src/cross-shard-relations";
import { createQueryCoordinator, createStaticShardRegistry } from "../src/query-coordinator";
import type { ShardNamespaceLike } from "../src/resolve-shard";

/**
 * The reserved `__lunora_relation__:read` carries the child's read policy as data in a body posted to the
 * public `/_lunora/rpc`, and a shard applies only that `where`. So the worker must serve it only for the app's
 * own signed hop, whatever `authorizeFanOut` says, or any client could drop or swap the policy.
 */
const fakeContext: ExecutionContextLike = { passThroughOnException: () => undefined, waitUntil: () => undefined };

const HOP_ENV = { LUNORA_SCHEDULER_SECRET: "relation-hop-test-secret" };

// Each shard holds one row per tenant and serves the reserved read by applying only the `where` it is handed.
const ROWS: Record<string, Record<string, unknown>[]> = {
    s1: [
        { _id: "m1", body: "alice-secret", tenantId: "alice" },
        { _id: "m2", body: "bob-secret", tenantId: "bob" },
    ],
    s2: [{ _id: "m3", body: "carol-secret", tenantId: "carol" }],
};

const matches = (row: Record<string, unknown>, where: Record<string, unknown> | undefined): boolean =>
    where === undefined || Object.entries(where).every(([field, value]) => row[field] === value);

const buildCluster = (): { namespace: ShardNamespaceLike; reached: string[] } => {
    const reached: string[] = [];
    const namespace: ShardNamespaceLike = {
        get: (id) => {
            const shardKey = (id as { __name: string }).__name;

            return {
                fetch: async (request: Request) => {
                    const body = JSON.parse(await request.text()) as { args: { where?: Record<string, unknown> } };

                    reached.push(shardKey);

                    return Response.json((ROWS[shardKey] ?? []).filter((row) => matches(row, body.args.where)));
                },
            };
        },
        idFromName: (name) => {
            return { __name: name };
        },
    };

    return { namespace, reached };
};

const buildWorker = (namespace: ShardNamespaceLike, authorizeFanOut: (identity: unknown, table: string) => boolean): ReturnType<typeof createWorker> =>
    createWorker({
        authorizeFanOut,
        functions: { "messages:list": { kind: "query" } } as never,
        queryCoordinator: createQueryCoordinator({ registry: createStaticShardRegistry({ messages: ["s1", "s2"] }) }),
        resolveIdentity: async (request) => (request.headers.get("authorization") === "Bearer alice-session" ? { userId: "alice" } : null),
        shardDO: namespace,
    });

const forgedEnvelope = (extra: Record<string, unknown> = {}): string =>
    JSON.stringify({
        args: { table: "messages", ...extra },
        fanOut: { merge: { kind: "concat" }, table: "messages" },
        functionPath: "__lunora_relation__:read",
    });

const post = (worker: ReturnType<typeof createWorker>, body: string, headers: Record<string, string> = {}): Promise<Response> =>
    worker.fetch(
        new Request("https://worker.test/_lunora/rpc", { body, headers: { "content-type": "application/json", ...headers }, method: "POST" }),
        HOP_ENV,
        fakeContext,
    );

describe("reserved relation fan-out authentication", () => {
    it("serves the app's own signed hop and returns only the policy-visible rows", async () => {
        expect.assertions(2);

        const cluster = buildCluster();
        const worker = buildWorker(cluster.namespace, () => false);
        const capabilities = createCrossShardRelationCapabilities({
            env: HOP_ENV,
            fetch: ((request: Request) => worker.fetch(request, HOP_ENV, fakeContext)) as typeof globalThis.fetch,
            identity: { userId: "alice" },
            origin: "https://worker.test",
            userId: "alice",
        });

        const page = await capabilities.crossShardReader("messages", { where: { tenantId: "alice" } });

        expect(page.page.map((row) => row["_id"])).toStrictEqual(["m1"]);
        expect(page.page.map((row) => row["body"])).not.toContain("bob-secret");
    });

    it("refuses an anonymous client's envelope with the policy left out, even when the gate admits anonymous callers", async () => {
        expect.assertions(2);

        const cluster = buildCluster();
        const worker = buildWorker(cluster.namespace, () => true);
        const response = await post(worker, forgedEnvelope());

        expect(response.status).toBe(403);
        expect(cluster.reached).toStrictEqual([]);
    });

    it("refuses a signed-in caller's policy-free reserved read through a generic gate", async () => {
        expect.assertions(2);

        const cluster = buildCluster();
        const worker = buildWorker(cluster.namespace, (identity, table) => identity !== null && table === "messages");
        const response = await post(worker, forgedEnvelope(), { authorization: "Bearer alice-session" }); // secret-scanner:allow -- fixture token

        expect(response.status).toBe(403);
        expect(cluster.reached).toStrictEqual([]);
    });

    it("refuses a signed body that was altered after signing, so the policy cannot be swapped in flight", async () => {
        expect.assertions(2);

        const cluster = buildCluster();
        const worker = buildWorker(cluster.namespace, () => true);
        const signature = await signRelationHop(HOP_ENV.LUNORA_SCHEDULER_SECRET, forgedEnvelope({ where: { tenantId: "alice" } }));
        const response = await post(worker, forgedEnvelope({ where: { tenantId: "bob" } }), { [RELATION_HOP_HEADER]: signature });

        expect(response.status).toBe(403);
        expect(cluster.reached).toStrictEqual([]);
    });

    it("refuses a stale signature", async () => {
        expect.assertions(2);

        const cluster = buildCluster();
        const worker = buildWorker(cluster.namespace, () => true);
        const body = forgedEnvelope();
        const signature = await signRelationHop(HOP_ENV.LUNORA_SCHEDULER_SECRET, body, () => Date.now() - 10 * 60_000);
        const response = await post(worker, body, { [RELATION_HOP_HEADER]: signature });

        expect(response.status).toBe(403);
        expect(cluster.reached).toStrictEqual([]);
    });

    it("control: an ordinary fan-out through the same gate is unaffected", async () => {
        expect.assertions(1);

        const cluster = buildCluster();
        const worker = buildWorker(cluster.namespace, () => true);
        const response = await post(
            worker,
            JSON.stringify({ args: {}, fanOut: { merge: { kind: "concat" }, table: "messages" }, functionPath: "messages:list" }),
        );

        expect(response.status).toBe(200);
    });
});
