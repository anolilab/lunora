import { describe, expect, it } from "vitest";

import { RELATION_HOP_HEADER, RELATION_HOP_KEY_INSTANCE, signRelationHop } from "../../../shared/relation-hop";
import type { ExecutionContextLike } from "../src/create-worker";
import { createWorker } from "../src/create-worker";
import { createCrossShardRelationCapabilities } from "../src/cross-shard-relations";
import { createQueryCoordinator, createStaticShardRegistry } from "../src/query-coordinator";
import type { ShardNamespaceLike } from "../src/resolve-shard";

/**
 * With no `LUNORA_SCHEDULER_SECRET` the hop is signed with a key the deployment mints into a reserved
 * shard instance, so it needs no configuration. The holder here stands in for that instance: one key per
 * deployment's storage, handed to whoever asks through the namespace.
 */
const fakeContext: ExecutionContextLike = { passThroughOnException: () => undefined, waitUntil: () => undefined };

const ROWS = [
    { _id: "m1", body: "alice-secret", tenantId: "alice" },
    { _id: "m2", body: "bob-secret", tenantId: "bob" },
];

interface Deployment {
    holderCalls: number;
    key: string;
    /** A namespace object over this deployment's storage; call again for another isolate's binding. */
    namespace: () => ShardNamespaceLike;
}

type ReadBody = { args: { where?: { tenantId?: unknown } } };

const serveRows = async (request: Request): Promise<Response> => {
    const body = JSON.parse(await request.text()) as ReadBody;

    return Response.json(ROWS.filter((row) => body.args.where === undefined || row.tenantId === body.args.where.tenantId));
};

const buildDeployment = (key: string): Deployment => {
    const deployment: Deployment = {
        holderCalls: 0,
        key,
        namespace: () => {
            const stubFor = (name: string) => {
                return {
                    fetch: (request: Request): Promise<Response> => {
                        if (name !== RELATION_HOP_KEY_INSTANCE) {
                            return serveRows(request);
                        }

                        deployment.holderCalls += 1;

                        return Promise.resolve(Response.json({ key }));
                    },
                };
            };

            return {
                get: (id) => stubFor((id as { __name: string }).__name),
                getByName: stubFor,
                idFromName: (name) => {
                    return { __name: name };
                },
            };
        },
    };

    return deployment;
};

const buildWorker = (namespace: ShardNamespaceLike): ReturnType<typeof createWorker> =>
    createWorker({
        authorizeFanOut: () => true,
        queryCoordinator: createQueryCoordinator({ registry: createStaticShardRegistry({ messages: ["s1"] }) }),
        shardDO: namespace,
    });

const envelope = (where?: Record<string, unknown>): string =>
    JSON.stringify({
        args: { table: "messages", ...(where === undefined ? {} : { where }) },
        fanOut: { merge: { kind: "concat" }, table: "messages" },
        functionPath: "__lunora_relation__:read",
    });

const post = (worker: ReturnType<typeof createWorker>, body: string, env: Record<string, unknown>, headers: Record<string, string> = {}): Promise<Response> =>
    worker.fetch(
        new Request("https://worker.test/_lunora/rpc", { body, headers: { "content-type": "application/json", ...headers }, method: "POST" }),
        env,
        fakeContext,
    );

const hopFrom = (worker: ReturnType<typeof createWorker>, env: Record<string, unknown>, shardNamespace: ShardNamespaceLike | undefined) =>
    createCrossShardRelationCapabilities({
        env,
        fetch: ((request: Request) => worker.fetch(request, env, fakeContext)) as typeof globalThis.fetch,
        origin: "https://worker.test",
        shardNamespace,
    });

describe("relation hop with a derived key", () => {
    it("refuses a client naming the reserved holder instance as a shard", async () => {
        expect.assertions(2);

        const deployment = buildDeployment("k".repeat(40));
        const worker = buildWorker(deployment.namespace());
        const body = JSON.stringify({ args: {}, functionPath: "messages:list", shardKey: RELATION_HOP_KEY_INSTANCE });
        const response = await post(worker, body, {});

        expect(response.ok).toBe(false);
        expect(deployment.holderCalls).toBe(0);
    });

    it("serves a legitimate hop with no secret and no admin token configured", async () => {
        expect.assertions(1);

        const deployment = buildDeployment("k".repeat(40));
        const worker = buildWorker(deployment.namespace());
        const page = await hopFrom(worker, {}, deployment.namespace()).crossShardReader("messages", { where: { tenantId: "alice" } });

        expect(page.page.map((row) => row["_id"])).toStrictEqual(["m1"]);
    });

    it("refuses a client-forged hop and never contacts the key holder for one with no signature", async () => {
        expect.assertions(2);

        const deployment = buildDeployment("k".repeat(40));
        const worker = buildWorker(deployment.namespace());
        const response = await post(worker, envelope(), {});

        expect(response.status).toBe(403);
        expect(deployment.holderCalls).toBe(0);
    });

    it("refuses a client signature made with a guess at the key", async () => {
        expect.assertions(1);

        const deployment = buildDeployment("k".repeat(40));
        const worker = buildWorker(deployment.namespace());
        const body = envelope();
        const response = await post(worker, body, {}, { [RELATION_HOP_HEADER]: await signRelationHop("guess", body) });

        expect(response.status).toBe(403);
    });

    it("lets an explicit LUNORA_SCHEDULER_SECRET win without ever contacting the holder", async () => {
        expect.assertions(3);

        const deployment = buildDeployment("k".repeat(40));
        const env = { LUNORA_SCHEDULER_SECRET: "explicit-secret" };
        const worker = buildWorker(deployment.namespace());
        const page = await hopFrom(worker, env, deployment.namespace()).crossShardReader("messages", { where: { tenantId: "bob" } });
        const body = envelope();
        const derivedSigned = await post(worker, body, env, { [RELATION_HOP_HEADER]: await signRelationHop(deployment.key, body) });

        expect(page.page.map((row) => row["_id"])).toStrictEqual(["m2"]);
        expect(derivedSigned.status).toBe(403);
        expect(deployment.holderCalls).toBe(0);
    });

    it("derives the same key on two isolates of one deployment, and fetches it once per isolate", async () => {
        expect.assertions(2);

        const deployment = buildDeployment("k".repeat(40));
        const workerIsolate = buildWorker(deployment.namespace());
        const shardIsolate = hopFrom(workerIsolate, {}, deployment.namespace());

        await shardIsolate.crossShardReader("messages", { where: { tenantId: "alice" } });
        const second = await shardIsolate.crossShardReader("messages", { where: { tenantId: "bob" } });

        expect(second.page.map((row) => row["_id"])).toStrictEqual(["m2"]);
        // One lookup by the signer and one by the verifier, then both are cached.
        expect(deployment.holderCalls).toBe(2);
    });

    it("refuses a hop signed by another deployment's key", async () => {
        expect.assertions(2);

        const ours = buildDeployment("a".repeat(40));
        const theirs = buildDeployment("b".repeat(40));
        const worker = buildWorker(ours.namespace());
        const foreignSigner = hopFrom(worker, {}, theirs.namespace());

        await expect(foreignSigner.crossShardReader("messages", { where: { tenantId: "alice" } })).rejects.toThrow(/403|reserved|FORBIDDEN/iu);
        expect(theirs.holderCalls).toBe(1);
    });
});
