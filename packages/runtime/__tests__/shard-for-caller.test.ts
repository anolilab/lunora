/** `shardForCaller`: a client's call that names no shard goes to the shard the app picks for that caller, on every transport. */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkerOptions } from "../src/create-worker";
import { createWorker } from "../src/create-worker";
import type { ShardNamespaceLike } from "../src/resolve-shard";

const ADMIN_TOKEN = "s3cret-admin";

const context = { passThroughOnException: () => undefined, waitUntil: () => undefined };

/** The shard each forward reached, in order. */
let reached: string[];

const namespace: ShardNamespaceLike = {
    get: (id) => {
        const { name } = id as { name: string };

        return {
            fetch: async (request: Request) => {
                reached.push(name);

                if (new URL(request.url).pathname.endsWith("-batch")) {
                    const { calls } = await request.json<{ calls: { id: number }[] }>();

                    return Response.json({
                        results: calls.map((call) => {
                            return { body: { result: name }, id: call.id, status: 200 };
                        }),
                    });
                }

                return Response.json({ result: name });
            },
        };
    },
    idFromName: (name) => {
        return { name };
    },
};

/** Signed in as the user the `x-user` header names. */
const workerWith = (options: Partial<WorkerOptions> = {}): ReturnType<typeof createWorker> =>
    createWorker({
        adminToken: ADMIN_TOKEN,
        resolveIdentity: (request) => {
            const userId = request.headers.get("x-user");

            return userId === null ? null : { userId };
        },
        shardDO: namespace,
        shardForCaller: ({ identity }) => identity?.userId ?? undefined,
        ...options,
    });

const post = (path: string, body: unknown, headers: Record<string, string> = {}): Request =>
    new Request(`https://app.example${path}`, { body: JSON.stringify(body), headers: { "content-type": "application/json", ...headers }, method: "POST" });

const upgrade = (query = "", headers: Record<string, string> = {}): Request =>
    new Request(`https://app.example/_lunora/ws${query}`, { headers: { upgrade: "websocket", ...headers } });

const asUser = { "x-user": "u1" };

describe("shardForCaller", () => {
    beforeEach(() => {
        reached = [];
    });

    it("picks the shard of an RPC, and an anonymous caller stays on the default one", async () => {
        expect.assertions(3);

        const worker = workerWith();
        const response = await worker.fetch(post("/_lunora/rpc", { functionPath: "notes:list" }, asUser), {}, context);

        await worker.fetch(post("/_lunora/rpc", { functionPath: "notes:list" }), {}, context);

        expect(reached).toStrictEqual(["u1", "__root__"]);
        // What the client reads to tell the shard of its unnamed calls from the fixed default.
        expect(response.headers.get("x-lunora-shard-key")).toBe("u1");
        expect(response.headers.get("x-lunora-default-shard")).toBe("__root__");
    });

    it("leaves a shard the call names alone", async () => {
        expect.assertions(1);

        const worker = workerWith({ authorizeShard: () => true });

        await worker.fetch(post("/_lunora/rpc", { functionPath: "notes:list", shardKey: "team" }, asUser), {}, context);
        await worker.fetch(upgrade("?shard=team", asUser), {}, context);

        expect(reached).toStrictEqual(["team", "team"]);
    });

    it("picks it for each unnamed entry of a batch, and asks once", async () => {
        expect.assertions(2);

        const shardForCaller = vi.fn<NonNullable<WorkerOptions["shardForCaller"]>>(({ identity }) => Promise.resolve(identity?.userId ?? undefined));
        const worker = workerWith({ authorizeShard: () => true, shardForCaller });

        await worker.fetch(
            post(
                "/_lunora/rpc-batch",
                {
                    calls: [
                        { functionPath: "a:b", id: 0 },
                        { functionPath: "a:c", id: 1, shardKey: "team" },
                        { functionPath: "a:d", id: 2 },
                    ],
                },
                asUser,
            ),
            {},
            context,
        );

        expect(reached.toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["team", "u1"]);
        expect(shardForCaller).toHaveBeenCalledTimes(1);
    });

    it("picks it for a WebSocket upgrade and for the re-authentication of that socket", async () => {
        expect.assertions(1);

        const worker = workerWith();

        await worker.fetch(upgrade("", asUser), {}, context);
        await worker.fetch(post("/_lunora/ws/reauth", { connectionId: "c1" }, asUser), {}, context);

        expect(reached).toStrictEqual(["u1", "u1"]);
    });

    it("picks it for an in-process serverQuery and a REST call", async () => {
        expect.assertions(1);

        const worker = workerWith({ functions: { "notes:list": { expose: { rest: true }, kind: "query" } } });

        await worker.serverQuery(new Request("https://app.example/", { headers: asUser }), {}, { __lunoraRef: "notes:list" });
        await worker.fetch(new Request("https://app.example/_lunora/rest/notes/list", { headers: asUser }), {}, context);

        expect(reached).toStrictEqual(["u1", "u1"]);
    });

    it("runs authorizeShard on the picked shard", async () => {
        expect.assertions(3);

        const authorizeShard = vi.fn<NonNullable<WorkerOptions["authorizeShard"]>>(() => false);
        const worker = workerWith({ authorizeShard });
        const response = await worker.fetch(post("/_lunora/rpc", { functionPath: "notes:list" }, asUser), {}, context);

        expect(response.status).toBe(403);
        expect(authorizeShard).toHaveBeenCalledWith(expect.objectContaining({ shardKey: "u1" }));
        expect(reached).toStrictEqual([]);
    });

    it("still refuses another shard without authorizeShard", async () => {
        expect.assertions(2);

        const worker = workerWith();
        const response = await worker.fetch(post("/_lunora/rpc", { functionPath: "notes:list", shardKey: "u2" }, asUser), {}, context);

        expect(response.status).toBe(403);
        expect(reached).toStrictEqual([]);
    });

    it("keeps the admin plane on the default shard, whoever is signed in beside the credential", async () => {
        expect.assertions(1);

        const worker = workerWith();
        const headers = { ...asUser, authorization: `Bearer ${ADMIN_TOKEN}` };

        await worker.fetch(post("/_lunora/rpc", { functionPath: "__lunora_admin__:listTables" }, headers), {}, context);
        await worker.fetch(upgrade("", headers), {}, context);

        expect(reached).toStrictEqual(["__root__", "__root__"]);
    });
});
