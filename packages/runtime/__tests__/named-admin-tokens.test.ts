import { DatabaseSync } from "node:sqlite";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ADMIN_SIGNAL_HEADER, mintAdminSignal, verifyAdminSignal, verifyAdminSignalGrant } from "../../../shared/admin-token";
import { mintNamedWsAdminToken, NAMED_WS_ADMIN_SOCKET_WINDOW_MS, verifyNamedWsAdminToken, verifyWsAdminToken } from "../../../shared/ws-admin-token";
import { createAuthAuditReader, createAuthAuditWriter } from "../../auth/src/audit";
import type { SqlExecutor } from "../../auth/src/sql-store";
import type { AdminTokenLookup } from "../src/admin-token-verifier";
import { ADMIN_TOKEN_CACHE_TTL_MS, ADMIN_TOKEN_REFUSAL_TTL_MS, ADMIN_TOKEN_UNKNOWN_NAME_BURST, createAdminTokenVerifier } from "../src/admin-token-verifier";
import type { ExecutionContextLike, FunctionRegistryLike } from "../src/create-worker";
import { createWorker as createBareWorker } from "../src/create-worker";
import { createQueryCoordinator, createStaticShardRegistry } from "../src/query-coordinator";
import type { ShardNamespaceLike } from "../src/resolve-shard";

const ROOT = "root-admin-token";
const ORIGIN = "https://app.example";
const TOKENS = `${ORIGIN}/_lunora/admin/tokens`;
const REGISTRY: FunctionRegistryLike = { "messages:list": { kind: "query" } };

/**
 * The admin revocation Durable Object: serves the same routes, answers only the root bearer,
 * and can be made to refuse writes. Shared by the worker wrapper below so a test can inspect it.
 */
const revocationStore = { expiries: new Map<string, number>(), failReads: false, failWrites: false, revoked: new Map<string, number[]>() };

const fakeRevocations = (): ShardNamespaceLike => {
    const fetch = async (request: Request): Promise<Response> => {
        if (request.headers.get("authorization") !== `Bearer ${ROOT}`) {
            return Response.json({ error: { code: "ADMIN_FORBIDDEN" } }, { status: 403 });
        }

        const url = new URL(request.url);

        if (url.pathname === "/revoke") {
            if (revocationStore.failWrites) {
                return new Response("down", { status: 503 });
            }

            const { createdAt, name } = await request.json<{ createdAt: number; name: string }>();

            revocationStore.revoked.set(name, [...(revocationStore.revoked.get(name) ?? []), createdAt]);

            return Response.json({ revoked: true });
        }

        if (url.pathname === "/expire") {
            if (revocationStore.failWrites) {
                return new Response("down", { status: 503 });
            }

            const { createdAt, expiresAt, name } = await request.json<{ createdAt: number; expiresAt: number; name: string }>();
            const key = `${name}:${String(createdAt)}`;
            const next = Math.min(expiresAt, revocationStore.expiries.get(key) ?? expiresAt);

            revocationStore.expiries.set(key, next);

            return Response.json({ expiresAt: next });
        }

        if (revocationStore.failReads) {
            return new Response("down", { status: 503 });
        }

        const revoked = revocationStore.revoked.get(url.searchParams.get("name") ?? "") ?? [];

        if (url.pathname === "/latest") {
            let highest: number | undefined;

            for (const value of revoked) {
                highest = highest === undefined ? value : Math.max(highest, value);
            }

            return Response.json({ latest: highest ?? null });
        }

        const createdAt = Number(url.searchParams.get("createdAt"));

        return Response.json({
            expiresAt: revocationStore.expiries.get(`${url.searchParams.get("name") ?? ""}:${String(createdAt)}`),
            revoked: revoked.includes(createdAt),
        });
    };

    return {
        get: () => {
            return { fetch };
        },
        idFromName: (name) => {
            return { __name: name };
        },
    };
};

/** `createWorker` with the revocation store every app gets from codegen already bound. */
const createWorker = (options: Parameters<typeof createBareWorker>[0]): ReturnType<typeof createBareWorker> =>
    createBareWorker({ adminRevocations: fakeRevocations(), ...options });

const fakeContext: ExecutionContextLike = { passThroughOnException: () => undefined, waitUntil: () => undefined };

interface SeenRequest {
    body: string;
    headers: Record<string, string>;
}

/**
 * A shard namespace that serves the token-store ops from a map (root bearer
 * only, as the real shard does) and records every request it receives, so a
 * test can assert what crossed the worker-to-shard boundary.
 */
interface ShardHooks {
    down?: boolean;
    /** Deleting a token row fails, after the revocation was already recorded. */
    failRevoke?: boolean;
    /** Acts like a shard on an older build: drops `scopes` on create and does not echo them back. */
    ignoreScopes?: boolean;
    /** The store answers a revoke with `revoked: false` and keeps the row, as when its issuance no longer matches. */
    keepRevoked?: boolean;
    /** Runs when a non-token admin op reaches a shard, before it is answered. */
    onAdminOp?: (functionPath: string) => Promise<void>;
}

/** The createdAt a create carried, or a fixed one when it carried none. */
const issuedAt = (value: unknown): number => (typeof value === "number" ? value : 1);

/** The store's answer to a revoke: it deletes the row only when the issuance matches, and keeps it when `keepRow` pins it. */
const revokeAnswer = (store: Map<string, { createdAt: number }>, name: string, createdAt: unknown, keepRow: boolean): boolean => {
    const stored = store.get(name);

    return !keepRow && stored !== undefined && stored.createdAt === createdAt && store.delete(name);
};

/** A create as a shard answers it. An older build drops the `scopes` it was sent and does not echo them back. */
const createAnswer = (args: Record<string, number | string>, olderShard: boolean): { answer: Record<string, unknown>; scopes: string[] } => {
    const scopes = olderShard ? [] : ((args as { scopes?: string[] }).scopes ?? []);
    const answer = { createdAt: issuedAt(args.createdAt), name: args.name, ...(olderShard ? {} : { scopes }) };

    return { answer, scopes };
};

const fakeShards = (
    hooks?: ShardHooks,
): { namespace: ShardNamespaceLike; seen: SeenRequest[]; store: Map<string, { createdAt: number; digest: string; expiresAt?: number; scopes?: string[] }> } => {
    // Every test builds its shards first, so this is where the revocation store starts clean.
    revocationStore.failReads = false;
    revocationStore.failWrites = false;
    revocationStore.revoked.clear();
    revocationStore.expiries.clear();

    const store = new Map<string, { createdAt: number; digest: string; expiresAt?: number; scopes?: string[] }>();
    const seen: SeenRequest[] = [];
    const reply = (result: unknown): Response => Response.json({ result });

    const fetch = async (request: Request): Promise<Response> => {
        const body = await request.text();

        seen.push({ body, headers: Object.fromEntries(request.headers) });

        if (body === "") {
            return new Response("upgrade");
        }

        const { args = {}, functionPath } = JSON.parse(body) as { args?: Record<string, number | string>; functionPath: string };

        if (!functionPath.endsWith("AdminToken") && !functionPath.endsWith("AdminTokens")) {
            await hooks?.onAdminOp?.(functionPath);

            return reply({ ok: "admin op served" });
        }

        if (hooks?.down === true) {
            return new Response("shard unavailable", { status: 503 });
        }

        if (request.headers.get("authorization") !== `Bearer ${ROOT}`) {
            return Response.json({ error: { code: "ADMIN_FORBIDDEN", message: "no" } }, { status: 403 });
        }

        switch (functionPath) {
            case "__lunora_admin__:createAdminToken": {
                const issued = createAnswer(args, hooks?.ignoreScopes === true);

                store.set(String(args.name), {
                    createdAt: issuedAt(args.createdAt),
                    digest: String(args.digest),
                    scopes: issued.scopes,
                    ...(typeof args.expiresAt === "number" ? { expiresAt: args.expiresAt } : {}),
                });

                return reply(issued.answer);
            }
            case "__lunora_admin__:expireAdminToken": {
                const held = store.get(String(args.name));

                if (held === undefined || held.createdAt !== args.createdAt) {
                    return reply({});
                }

                held.expiresAt = Math.min(Number(args.expiresAt), held.expiresAt ?? Number.POSITIVE_INFINITY);

                return reply({ expiresAt: held.expiresAt });
            }
            case "__lunora_admin__:listAdminTokens": {
                return reply({
                    tokens: [...store.keys()].map((name) => {
                        return { createdAt: store.get(name)?.createdAt ?? 1, name, scopes: store.get(name)?.scopes ?? [] };
                    }),
                });
            }
            case "__lunora_admin__:revokeAdminToken": {
                if (hooks?.failRevoke === true) {
                    return new Response("shard unavailable", { status: 503 });
                }

                return reply({ revoked: revokeAnswer(store, String(args.name), args.createdAt, hooks?.keepRevoked === true) });
            }
            default: {
                const stored = store.get(String(args.name));

                return reply(
                    stored !== undefined && stored.digest === args.digest
                        ? { createdAt: stored.createdAt, expiresAt: stored.expiresAt, ok: true, scopes: stored.scopes ?? [] }
                        : { known: stored !== undefined, ok: false },
                );
            }
        }
    };

    return {
        namespace: {
            get: () => {
                return { fetch };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        },
        seen,
        store,
    };
};

const call = async (worker: ReturnType<typeof createWorker>, url: string, bearer: string | undefined, init: RequestInit = {}): Promise<Response> =>
    worker.fetch(
        new Request(url, { ...init, headers: { ...(bearer === undefined ? {} : { authorization: `Bearer ${bearer}` }), "content-type": "application/json" } }),
        {},
        fakeContext,
    );

const status = async (pending: Promise<Response>): Promise<number> => {
    const response = await pending;

    return response.status;
};

const errorCodeOf = async (pending: Promise<Response>): Promise<string | undefined> => {
    const response = await pending;
    const body = await response.json<{ error?: { code?: string } }>();

    return body.error?.code;
};

const setup = async (): Promise<{ seen: SeenRequest[]; token: string; worker: ReturnType<typeof createWorker> }> => {
    const { namespace, seen } = fakeShards();
    const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });
    const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
    const { token } = await created.json<{ token: string }>();

    return { seen, token, worker };
};

describe("a revocation that outlives a restore of the token store", () => {
    it("keeps a token refused after its row is brought back", async () => {
        expect.assertions(4);

        const { namespace, seen, store } = fakeShards();
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });
        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        const { token } = await created.json<{ token: string }>();
        const row = store.get("ci");
        const rpc = { body: JSON.stringify({ args: {}, functionPath: "__lunora_admin__:listTables" }), method: "POST" };
        const signalFor = async (target: ReturnType<typeof createWorker>): Promise<string | undefined> => {
            await call(target, `${ORIGIN}/_lunora/rpc`, token, rpc);

            return seen.findLast((request) => request.body.includes("listTables"))?.headers[ADMIN_SIGNAL_HEADER];
        };

        await expect(signalFor(worker)).resolves.toBeDefined();

        const revoked = await call(worker, `${TOKENS}?name=ci`, ROOT, { method: "DELETE" });

        expect(revoked.status).toBe(200);

        // A point-in-time restore of the default shard: the row is back, exactly as it was.
        store.set("ci", row as NonNullable<typeof row>);

        // A fresh isolate, so nothing is cached from before the revoke.
        const fresh = createWorker({ adminRevocations: fakeRevocations(), adminToken: ROOT, functions: REGISTRY, shardDO: namespace });

        seen.length = 0;

        await expect(signalFor(fresh)).resolves.toBeUndefined();

        // The control: without the outside record the restored row would be honoured.
        revocationStore.revoked.clear();

        await expect(
            signalFor(createWorker({ adminRevocations: fakeRevocations(), adminToken: ROOT, functions: REGISTRY, shardDO: namespace })),
        ).resolves.toBeDefined();
    });

    it("lists a revoked token whose row a restore brought back as revoked, and still lets it be cleaned up", async () => {
        expect.assertions(4);

        const { namespace, store } = fakeShards();
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });

        await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });

        const row = store.get("ci") as NonNullable<ReturnType<typeof store.get>>;

        await call(worker, `${TOKENS}?name=ci`, ROOT, { method: "DELETE" });
        // A point-in-time restore of the default shard: the row is back.
        store.set("ci", row);

        const listed = await call(worker, TOKENS, ROOT);

        // Not shown as live: it is flagged revoked, row still pending cleanup.
        await expect(listed.json()).resolves.toStrictEqual({ tokens: [{ createdAt: expect.any(Number), name: "ci", revoked: true, scopes: [] }] });

        // The name is still held by the revived row, so revoking it again must clear it and free the name.
        await expect(status(call(worker, `${TOKENS}?name=ci`, ROOT, { method: "DELETE" }))).resolves.toBe(200);
        expect(store.has("ci")).toBe(false);
        await expect(status(call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" }))).resolves.toBe(201);
    });

    it("accepts a token re-created in the same millisecond as the one just revoked", async () => {
        expect.assertions(2);

        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(5000);

        const { namespace, seen } = fakeShards();
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });

        await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        await call(worker, `${TOKENS}?name=ci`, ROOT, { method: "DELETE" });

        const again = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        const { createdAt, token } = await again.json<{ createdAt: number; token: string }>();
        const rpc = { body: JSON.stringify({ args: {}, functionPath: "__lunora_admin__:listTables" }), method: "POST" };

        await call(worker, `${ORIGIN}/_lunora/rpc`, token, rpc);

        // The second issuance has its own identity even though the clock did not move.
        expect(createdAt).toBeGreaterThan(5000);
        expect(seen.findLast((request) => request.body.includes("listTables"))?.headers[ADMIN_SIGNAL_HEADER]).toBeDefined();

        vi.useRealTimers();
    });

    it("creates a token for a name with a very long revocation history", async () => {
        expect.assertions(1);

        const { namespace } = fakeShards();

        // Revocations are never deleted, so a name that has cycled many times lists them all.
        revocationStore.revoked.set(
            "ci",
            Array.from({ length: 300_000 }, (_unused, index) => index),
        );

        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });

        await expect(status(call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" }))).resolves.toBe(201);
    });

    it("admits a real token on a fresh isolate while a flood of invented names drains its budget", async () => {
        expect.assertions(1);

        const { namespace, seen } = fakeShards();
        const creator = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });
        const created = await call(creator, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        const { token } = await created.json<{ token: string }>();
        // Another isolate: it has never seen the token, nor the name.
        const fresh = createWorker({ adminRevocations: fakeRevocations(), adminToken: ROOT, functions: REGISTRY, shardDO: namespace });
        const rpc = { body: JSON.stringify({ args: {}, functionPath: "__lunora_admin__:listTables" }), method: "POST" };

        await Promise.all(
            Array.from({ length: 60 }, async (_unused, index) => call(fresh, `${ORIGIN}/_lunora/rpc`, `lnat.fake${String(index)}.${"z".repeat(43)}`, rpc)),
        );
        await call(fresh, `${ORIGIN}/_lunora/rpc`, token, rpc);

        expect(seen.findLast((request) => request.body.includes("listTables"))?.headers[ADMIN_SIGNAL_HEADER]).toBeDefined();
    });

    it("stays correct for a name whose revocation history runs to thousands of entries", async () => {
        expect.assertions(4);

        const { namespace, seen, store } = fakeShards();
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });
        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        const { token } = await created.json<{ token: string }>();
        const issued = store.get("ci")?.createdAt ?? 0;

        // Thousands of earlier issuances of the same name, with the one that matters landing last.
        revocationStore.revoked.set("ci", [...Array.from({ length: 5000 }, (_unused, index) => index + 1), issued]);

        const fresh = createWorker({ adminRevocations: fakeRevocations(), adminToken: ROOT, functions: REGISTRY, shardDO: namespace });
        const rpc = { body: JSON.stringify({ args: {}, functionPath: "__lunora_admin__:listTables" }), method: "POST" };

        // Refused...
        await call(fresh, `${ORIGIN}/_lunora/rpc`, token, rpc);

        expect(seen.findLast((request) => request.body.includes("listTables"))?.headers[ADMIN_SIGNAL_HEADER]).toBeUndefined();

        // ...still shown as revoked...
        const listed = await call(fresh, TOKENS, ROOT);

        await expect(listed.json()).resolves.toMatchObject({ tokens: [{ name: "ci", revoked: true }] });

        // ...and a re-create is placed past the newest revoked issuance.
        await call(fresh, `${TOKENS}?name=ci`, ROOT, { method: "DELETE" });

        const again = await call(fresh, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        const { createdAt } = await again.json<{ createdAt: number }>();

        expect(createdAt).toBeGreaterThan(issued);
        expect(createdAt).toBeGreaterThan(5000);
    });

    it("tells the shard which issuance to delete", async () => {
        expect.assertions(1);

        const { namespace, seen } = fakeShards();
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });

        await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        await call(worker, `${TOKENS}?name=ci`, ROOT, { method: "DELETE" });

        const sent = seen.find((request) => request.body.includes("revokeAdminToken"));

        expect(JSON.parse(sent?.body ?? "{}")).toMatchObject({ args: { createdAt: expect.any(Number), name: "ci" } });
    });

    it("does not refuse a token created later under a revoked name", async () => {
        expect.assertions(1);

        const { namespace, seen, store } = fakeShards();
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });

        await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        await call(worker, `${TOKENS}?name=ci`, ROOT, { method: "DELETE" });

        const again = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        const { token } = await again.json<{ token: string }>();

        // The fake shard stamps every row createdAt 1, so give the new credential a later identity, as a real shard does.
        store.set("ci", { ...(store.get("ci") as NonNullable<ReturnType<typeof store.get>>), createdAt: 2 });

        const rpc = { body: JSON.stringify({ args: {}, functionPath: "__lunora_admin__:listTables" }), method: "POST" };

        await call(worker, `${ORIGIN}/_lunora/rpc`, token, rpc);

        expect(seen.findLast((request) => request.body.includes("listTables"))?.headers[ADMIN_SIGNAL_HEADER]).toBeDefined();
    });

    it("fails the revoke, and leaves the token row alone, when the outside write fails", async () => {
        expect.assertions(3);

        const { namespace, seen, store } = fakeShards();
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });

        await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });

        revocationStore.failWrites = true;

        const revoked = await call(worker, `${TOKENS}?name=ci`, ROOT, { method: "DELETE" });

        expect(revoked.status).toBeGreaterThanOrEqual(500);
        expect(seen.some((request) => request.body.includes("revokeAdminToken"))).toBe(false);
        expect(store.has("ci")).toBe(true);
    });

    it("refuses a token while the outside store cannot answer, and accepts it again once it can", async () => {
        expect.assertions(2);

        const { namespace, seen } = fakeShards();
        const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });
        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        const { token } = await created.json<{ token: string }>();
        const rpc = { body: JSON.stringify({ args: {}, functionPath: "__lunora_admin__:listTables" }), method: "POST" };
        const signal = async (): Promise<string | undefined> => {
            await call(worker, `${ORIGIN}/_lunora/rpc`, token, rpc);

            return seen.findLast((request) => request.body.includes("listTables"))?.headers[ADMIN_SIGNAL_HEADER];
        };

        revocationStore.failReads = true;

        const during = await signal();

        revocationStore.failReads = false;
        errors.mockRestore();

        expect(during).toBeUndefined();
        await expect(signal()).resolves.toBeDefined();
    });

    it("records a revocation in the configured jurisdiction, never on the unpinned namespace", async () => {
        expect.assertions(2);

        const { namespace } = fakeShards();
        const pinned: string[] = [];
        const unpinned = fakeRevocations();
        const inEu: ShardNamespaceLike = {
            ...unpinned,
            get: (id, options) => {
                pinned.push("eu");

                return unpinned.get(id, options);
            },
        };
        const worker = createWorker({
            adminRevocations: {
                ...unpinned,
                get: () => {
                    return { fetch: async () => new Response("unpinned namespace used", { status: 500 }) };
                },
                jurisdiction: () => inEu,
            },
            adminToken: ROOT,
            functions: REGISTRY,
            jurisdiction: "eu",
            shardDO: { ...namespace, jurisdiction: () => namespace },
        });

        await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });

        const revoked = await call(worker, `${TOKENS}?name=ci`, ROOT, { method: "DELETE" });

        expect(revoked.status).toBe(200);
        expect(pinned).toContain("eu");
    });

    it("keeps a half-revoked token visible as revoked, so its name can be freed", async () => {
        expect.assertions(5);

        const hooks: ShardHooks = {};
        const { namespace, store } = fakeShards(hooks);
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });

        await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });

        // The revocation lands in the outside store, then deleting the row fails.
        hooks.failRevoke = true;

        await expect(status(call(worker, `${TOKENS}?name=ci`, ROOT, { method: "DELETE" }))).resolves.toBeGreaterThanOrEqual(500);

        const listed = await call(worker, TOKENS, ROOT);

        await expect(listed.json()).resolves.toStrictEqual({ tokens: [{ createdAt: expect.any(Number), name: "ci", revoked: true, scopes: [] }] });

        // Retried once the shard answers again: the row goes and the name is free.
        hooks.failRevoke = false;

        await expect(status(call(worker, `${TOKENS}?name=ci`, ROOT, { method: "DELETE" }))).resolves.toBe(200);
        expect(store.has("ci")).toBe(false);
        await expect(status(call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" }))).resolves.toBe(201);
    });

    it("says so when no revocation store is bound instead of listing tokens as live", async () => {
        expect.assertions(2);

        const { namespace } = fakeShards();
        const worker = createBareWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });
        const listed = await call(worker, TOKENS, ROOT);

        expect(listed.status).toBe(400);
        await expect(listed.json()).resolves.toMatchObject({ error: { code: "ADMIN_TOKEN_NOT_CONFIGURED" } });
    });

    it("refuses to create a token when no revocation store is bound", async () => {
        expect.assertions(1);

        const { namespace } = fakeShards();
        const worker = createBareWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });

        await expect(status(call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" }))).resolves.toBe(400);
    });
});

describe("named admin tokens", () => {
    it("creates a token whose secret the store never sees, and lists it without the secret", async () => {
        expect.assertions(4);

        const { seen, token, worker } = await setup();

        expect(token).toMatch(/^lnat\.ci\.[\w-]{43}$/u);

        const secret = token.split(".")[2] as string;

        expect(JSON.stringify(seen)).not.toContain(secret);

        const listed = await call(worker, TOKENS, ROOT);

        await expect(listed.json()).resolves.toStrictEqual({ tokens: [{ createdAt: expect.any(Number), name: "ci", scopes: [] }] });
        expect(listed.headers.get("cache-control")).toBe("no-store");
    });

    it("authorizes the admin plane with a named token and refuses unknown or malformed ones", async () => {
        expect.assertions(4);

        const { seen, token, worker } = await setup();

        await expect(status(call(worker, `${ORIGIN}/_lunora/admin/functions`, token))).resolves.toBe(200);
        await expect(status(call(worker, `${ORIGIN}/_lunora/admin/functions`, `lnat.ci.${"x".repeat(43)}`))).resolves.toBe(403);
        await expect(status(call(worker, `${ORIGIN}/_lunora/admin/functions`, `lnat.nobody.${"x".repeat(43)}`))).resolves.toBe(403);

        const before = seen.length;

        await call(worker, `${ORIGIN}/_lunora/admin/functions`, "lnat.ci.too-short");

        // A malformed bearer is refused before any store round trip.
        expect(seen).toHaveLength(before);
    });

    it("keeps a named token out of token management, and out of the live connection unless it holds `studio:live`", async () => {
        expect.assertions(4);

        const { token, worker } = await setup();

        await expect(errorCodeOf(call(worker, TOKENS, token))).resolves.toBe("ADMIN_ROOT_REQUIRED");
        await expect(errorCodeOf(call(worker, TOKENS, token, { body: JSON.stringify({ name: "ci2" }), method: "POST" }))).resolves.toBe("ADMIN_ROOT_REQUIRED");
        await expect(errorCodeOf(call(worker, `${TOKENS}?name=ci`, token, { method: "DELETE" }))).resolves.toBe("ADMIN_ROOT_REQUIRED");
        await expect(errorCodeOf(call(worker, `${ORIGIN}/_lunora/admin/ws-token`, token, { method: "POST" }))).resolves.toBe("ADMIN_SCOPE_REQUIRED");
    });

    it("gives the migrations scope to the SQL route alone, and a scoped token still cannot manage tokens or open admin sockets", async () => {
        expect.assertions(6);

        const { namespace } = fakeShards();
        const runs: { additiveOnly: boolean }[] = [];
        const worker = createWorker({
            adminToken: ROOT,
            applySqlMigrations: async (request) => {
                runs.push({ additiveOnly: request.additiveOnly });

                return { files: [] };
            },
            functions: REGISTRY,
            shardDO: namespace,
        });
        const scoped = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "migrate", scopes: ["migrations"] }), method: "POST" });
        const { token: scopedToken } = await scoped.json<{ token: string }>();
        const plain = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "plain" }), method: "POST" });
        const { token: plainToken } = await plain.json<{ token: string }>();
        const sql = `${ORIGIN}/_lunora/admin/sql-migrations`;

        await expect(status(call(worker, sql, scopedToken, { body: JSON.stringify({ files: [] }), method: "POST" }))).resolves.toBe(200);
        expect(runs).toStrictEqual([{ additiveOnly: true }]);
        await expect(errorCodeOf(call(worker, sql, plainToken, { body: JSON.stringify({ files: [] }), method: "POST" }))).resolves.toBe("ADMIN_SCOPE_REQUIRED");
        await expect(errorCodeOf(call(worker, TOKENS, scopedToken))).resolves.toBe("ADMIN_ROOT_REQUIRED");
        await expect(errorCodeOf(call(worker, `${TOKENS}?name=migrate`, scopedToken, { method: "DELETE" }))).resolves.toBe("ADMIN_ROOT_REQUIRED");
        await expect(errorCodeOf(call(worker, `${ORIGIN}/_lunora/admin/ws-token`, scopedToken, { method: "POST" }))).resolves.toBe("ADMIN_SCOPE_REQUIRED");
    });

    it("lets a named token list and revoke a user's API keys, the same as it revokes sessions", async () => {
        expect.assertions(4);

        const { namespace } = fakeShards();
        const listApiKeys = vi.fn<() => Promise<{ id: string; referenceId: string }[]>>(async () => [{ id: "k1", referenceId: "u1" }]);
        const deleteApiKey = vi.fn<() => Promise<undefined>>(async () => undefined);
        const worker = createBareWorker({
            adminRevocations: fakeRevocations(),
            adminToken: ROOT,
            authAdmin: {
                capabilities: async () => {
                    return {};
                },
                deleteApiKey,
                listApiKeys,
                listSessions: async () => {
                    return { rows: [], total: 0 };
                },
                listUsers: async () => {
                    return { rows: [], total: 0 };
                },
            } as never,
            functions: REGISTRY,
            shardDO: namespace,
        });
        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        const { token } = await created.json<{ token: string }>();

        await expect(status(call(worker, `${ORIGIN}/_lunora/admin/auth/api-keys?userId=u1`, token))).resolves.toBe(200);
        await expect(
            status(call(worker, `${ORIGIN}/_lunora/admin/auth/api-keys/delete`, token, { body: JSON.stringify({ apiKeyId: "k1" }), method: "POST" })),
        ).resolves.toBe(200);

        expect(listApiKeys).toHaveBeenCalledWith({ userId: "u1" });
        expect(deleteApiKey).toHaveBeenCalledWith({ apiKeyId: "k1" });
    });

    it("records a named token's auth mutation under the token's name, never its value", async () => {
        expect.assertions(3);

        const { namespace } = fakeShards();
        const rows: { actorId?: string; event: string }[] = [];
        const worker = createBareWorker({
            adminRevocations: fakeRevocations(),
            adminToken: ROOT,
            authAdmin: {
                banUser: async () => {
                    return { banned: true, id: "u1" };
                },
                listSessions: async () => {
                    return { rows: [], total: 0 };
                },
                listUsers: async () => {
                    return { rows: [], total: 0 };
                },
            },
            authAuditWriter: {
                write: async (entry) => {
                    rows.push(entry);
                },
            },
            functions: REGISTRY,
            shardDO: namespace,
        });
        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "oncall" }), method: "POST" });
        const { token } = await created.json<{ token: string }>();

        await expect(
            status(call(worker, `${ORIGIN}/_lunora/admin/auth/users/ban`, token, { body: JSON.stringify({ userId: "u1" }), method: "POST" })),
        ).resolves.toBe(200);

        expect(rows).toStrictEqual([expect.objectContaining({ actorId: "admin:token:oncall", event: "admin-user-ban" })]);
        expect(JSON.stringify(rows)).not.toContain(token);
    });

    it("records a named token's refusal on a root-only audited route as a failure row under its name", async () => {
        expect.assertions(2);

        const { namespace } = fakeShards();
        const rows: unknown[] = [];
        const worker = createBareWorker({
            adminRevocations: fakeRevocations(),
            adminToken: ROOT,
            authAdmin: {
                impersonateUser: async () => {
                    return { expiresAt: 1, token: "tok_u1", user: { id: "u1" } };
                },
                listSessions: async () => {
                    return { rows: [], total: 0 };
                },
                listUsers: async () => {
                    return { rows: [], total: 0 };
                },
            },
            authAuditWriter: {
                write: async (entry) => {
                    rows.push(entry);
                },
            },
            functions: REGISTRY,
            shardDO: namespace,
        });
        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "oncall" }), method: "POST" });
        const { token } = await created.json<{ token: string }>();

        await expect(
            errorCodeOf(call(worker, `${ORIGIN}/_lunora/admin/auth/users/impersonate`, token, { body: JSON.stringify({ userId: "u1" }), method: "POST" })),
        ).resolves.toBe("ADMIN_ROOT_REQUIRED");

        expect(rows).toStrictEqual([
            {
                actorId: "admin:token:oncall",
                detail: { code: "ADMIN_ROOT_REQUIRED", path: "/_lunora/admin/auth/users/impersonate", targetUserId: "u1" },
                event: "admin-impersonate-start",
                outcome: "failure",
                ts: expect.any(Number),
            },
        ]);
    });

    describe("a refused root-only call", () => {
        /** A worker whose admin plane records through the real writer, keyed by an auth secret, into in-memory SQLite. */
        const refusingWorker = async (): Promise<{ read: () => Promise<unknown[]>; token: string; worker: ReturnType<typeof createBareWorker> }> => {
            const { namespace } = fakeShards();
            const database = new DatabaseSync(":memory:");
            const executor: SqlExecutor = {
                all: (sql, parameters) => Promise.resolve(database.prepare(sql).all(...(parameters as never[])) as Record<string, unknown>[]),
                run: (sql, parameters) => {
                    database.prepare(sql).run(...(parameters as never[]));

                    return Promise.resolve();
                },
            };
            const worker = createBareWorker({
                adminRevocations: fakeRevocations(),
                adminToken: ROOT,
                authAdmin: {
                    listSessions: async () => {
                        return { rows: [], total: 0 };
                    },
                    listUsers: async () => {
                        return { rows: [], total: 0 };
                    },
                    removeUser: async () => undefined,
                },
                authAuditWriter: createAuthAuditWriter(executor, { options: { secret: "x".repeat(32) } }),
                functions: REGISTRY,
                shardDO: namespace,
            });
            const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "oncall" }), method: "POST" });
            const { token } = await created.json<{ token: string }>();

            return { read: () => createAuthAuditReader(executor).read({}), token, worker };
        };

        it("records the target it named as a digest, never as the plain id", async () => {
            expect.assertions(3);

            const { read, token, worker } = await refusingWorker();
            const target = "user-target-7f3a";

            await expect(
                errorCodeOf(call(worker, `${ORIGIN}/_lunora/admin/auth/users/remove`, token, { body: JSON.stringify({ userId: target }), method: "POST" })),
            ).resolves.toBe("ADMIN_ROOT_REQUIRED");

            const rows = await read();

            expect(rows).toStrictEqual([
                expect.objectContaining({
                    actorId: "admin:token:oncall",
                    detail: {
                        code: "ADMIN_ROOT_REQUIRED",
                        path: "/_lunora/admin/auth/users/remove",
                        targetUserId: expect.stringMatching(/^hmac-sha256:[\da-f]{64}$/u),
                    },
                    outcome: "failure",
                }),
            ]);
            expect(JSON.stringify(rows)).not.toContain(target);
        });

        it("records the target of a refused call whose body is incomplete", async () => {
            expect.assertions(3);

            const { read, token, worker } = await refusingWorker();
            const target = "user-target-9c21";

            // users/password needs newPassword too; the refusal must still name the user it was aimed at.
            await expect(
                errorCodeOf(call(worker, `${ORIGIN}/_lunora/admin/auth/users/password`, token, { body: JSON.stringify({ userId: target }), method: "POST" })),
            ).resolves.toBe("ADMIN_ROOT_REQUIRED");

            const rows = await read();

            expect(rows).toStrictEqual([
                expect.objectContaining({
                    actorId: "admin:token:oncall",
                    detail: {
                        code: "ADMIN_ROOT_REQUIRED",
                        path: "/_lunora/admin/auth/users/password",
                        targetUserId: expect.stringMatching(/^hmac-sha256:[\da-f]{64}$/u),
                    },
                    event: "admin-password-set",
                    outcome: "failure",
                }),
            ]);
            expect(JSON.stringify(rows)).not.toContain(target);
        });

        it("still answers the refusal and records a row without ids when the body is malformed", async () => {
            expect.assertions(2);

            const { read, token, worker } = await refusingWorker();

            await expect(
                errorCodeOf(call(worker, `${ORIGIN}/_lunora/admin/auth/users/remove`, token, { body: '{"userId": "u1"', method: "POST" })),
            ).resolves.toBe("ADMIN_ROOT_REQUIRED");
            await expect(read()).resolves.toStrictEqual([
                expect.objectContaining({ detail: { code: "ADMIN_ROOT_REQUIRED", path: "/_lunora/admin/auth/users/remove" }, outcome: "failure" }),
            ]);
        });
    });

    it("never records a token named root as the root credential", async () => {
        expect.assertions(1);

        const { namespace } = fakeShards();
        const rows: { actorId?: string }[] = [];
        const worker = createBareWorker({
            adminRevocations: fakeRevocations(),
            adminToken: ROOT,
            authAdmin: {
                banUser: async () => {
                    return { banned: true, id: "u1" };
                },
                listSessions: async () => {
                    return { rows: [], total: 0 };
                },
                listUsers: async () => {
                    return { rows: [], total: 0 };
                },
            },
            authAuditWriter: {
                write: async (entry) => {
                    rows.push(entry);
                },
            },
            functions: REGISTRY,
            shardDO: namespace,
        });
        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "root" }), method: "POST" });
        const { token } = await created.json<{ token: string }>();

        await call(worker, `${ORIGIN}/_lunora/admin/auth/users/ban`, token, { body: JSON.stringify({ userId: "u1" }), method: "POST" });
        await call(worker, `${ORIGIN}/_lunora/admin/auth/users/ban`, ROOT, { body: JSON.stringify({ userId: "u1" }), method: "POST" });

        expect(rows.map((row) => row.actorId)).toStrictEqual(["admin:token:root", "admin:root"]);
    });

    it("refuses a scoped create that the store did not keep, and removes the row it wrote", async () => {
        expect.assertions(3);

        const { namespace, store } = fakeShards({ ignoreScopes: true });
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });

        await expect(
            errorCodeOf(call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "migrate", scopes: ["migrations"] }), method: "POST" })),
        ).resolves.toBe("CONFLICT");
        expect(store.has("migrate")).toBe(false);
        await expect(status(call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "plain" }), method: "POST" }))).resolves.toBe(201);
    });

    it("says the name is still taken when the store keeps the refused row, instead of saying it was removed", async () => {
        expect.assertions(2);

        const { namespace } = fakeShards({ ignoreScopes: true, keepRevoked: true });
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });
        const response = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "migrate", scopes: ["migrations"] }), method: "POST" });
        const body = await response.json<{ error?: { code?: string; message?: string } }>();

        expect(body.error?.code).toBe("CONFLICT");
        expect(body.error?.message).toContain('revoke "migrate" to free the name');
    });

    it("logs why a refused token row was not removed, naming the token and never its secret", async () => {
        expect.assertions(2);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

        try {
            const { namespace } = fakeShards({ failRevoke: true, ignoreScopes: true });
            const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });

            await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "migrate", scopes: ["migrations"] }), method: "POST" });

            const logged = warn.mock.calls.map((args) => String(args[0])).join("\n");

            expect(logged).toContain('admin token "migrate"');
            expect(logged).not.toContain("lnat.");
        } finally {
            warn.mockRestore();
        }
    });

    it("accepts a token created right after its name was refused", async () => {
        expect.assertions(2);

        const { worker } = await setup();

        await expect(status(call(worker, `${ORIGIN}/_lunora/admin/functions`, `lnat.fresh.${"x".repeat(43)}`))).resolves.toBe(403);

        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "fresh" }), method: "POST" });
        const { token } = await created.json<{ token: string }>();

        await expect(status(call(worker, `${ORIGIN}/_lunora/admin/functions`, token))).resolves.toBe(200);
    });

    it("refuses a revoked token at once on the isolate that revoked it", async () => {
        expect.assertions(3);

        const { token, worker } = await setup();

        await expect(status(call(worker, `${ORIGIN}/_lunora/admin/functions`, token))).resolves.toBe(200);
        await expect(status(call(worker, `${TOKENS}?name=ci`, ROOT, { method: "DELETE" }))).resolves.toBe(200);
        await expect(status(call(worker, `${ORIGIN}/_lunora/admin/functions`, token))).resolves.toBe(403);
    });

    it("hands the shard a signed signal for an admin RPC, never the secret", async () => {
        expect.assertions(4);

        const { seen, token, worker } = await setup();

        await call(worker, `${ORIGIN}/_lunora/rpc`, token, { body: JSON.stringify({ args: {}, functionPath: "__lunora_admin__:listTables" }), method: "POST" });

        const forwarded = seen.at(-1) as SeenRequest;

        expect(forwarded.body).toContain("__lunora_admin__:listTables");
        expect(forwarded.headers.authorization).toBeUndefined();
        await expect(verifyAdminSignal(ROOT, forwarded.headers[ADMIN_SIGNAL_HEADER] ?? "")).resolves.toBe("ci");
        expect(JSON.stringify(seen)).not.toContain(token.split(".")[2]);
    });

    it("signs a token's scopes into the signal, so the shard enforces them itself", async () => {
        expect.assertions(2);

        const { namespace, seen } = fakeShards();
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });
        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "dev-laptop", scopes: ["remote-dev:write"] }), method: "POST" });
        const { token } = await created.json<{ token: string }>();

        await call(worker, `${ORIGIN}/_lunora/rpc`, token, {
            body: JSON.stringify({ args: {}, functionPath: "__lunora_admin__:commitRemoteWrites" }),
            method: "POST",
        });

        const signal = seen.at(-1)?.headers[ADMIN_SIGNAL_HEADER] ?? "";

        await expect(verifyAdminSignalGrant(ROOT, signal)).resolves.toStrictEqual({
            expiresAtMs: expect.any(Number),
            name: "dev-laptop",
            scopes: ["remote-dev:write"],
        });
        // A scope cannot be added on the way: the signature covers it.
        await expect(verifyAdminSignalGrant(ROOT, signal.replace("remote-dev:write", "migrations,remote-dev:write"))).resolves.toBeUndefined();
    });

    it("forwards neither secret nor signal for an unverified named token", async () => {
        expect.assertions(2);

        const { seen, worker } = await setup();
        const forged = `lnat.ci.${"y".repeat(43)}`;

        await call(worker, `${ORIGIN}/_lunora/rpc`, forged, {
            body: JSON.stringify({ args: {}, functionPath: "__lunora_admin__:listTables" }),
            method: "POST",
        });

        const forwarded = seen.at(-1) as SeenRequest;

        expect(forwarded.headers.authorization).toBeUndefined();
        expect(forwarded.headers[ADMIN_SIGNAL_HEADER]).toBeUndefined();
    });
});

describe("ending a token for a rotation", () => {
    const listTables = { body: JSON.stringify({ args: {}, functionPath: "__lunora_admin__:listTables" }), method: "POST" };

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(5000);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("keeps the token working through its grace period and refuses it after, even from a warm cache", async () => {
        expect.assertions(4);

        const { seen, token, worker } = await setup();
        const signalled = async (): Promise<boolean> => {
            seen.length = 0;
            await call(worker, `${ORIGIN}/_lunora/rpc`, token, listTables);

            return seen.some((request) => request.headers[ADMIN_SIGNAL_HEADER] !== undefined);
        };

        // Cached before the rotation, with no expiry.
        await expect(signalled()).resolves.toBe(true);

        const ended = await call(worker, `${TOKENS}?name=ci&createdAt=5000&graceMs=60000`, ROOT, { method: "DELETE" });

        await expect(ended.json()).resolves.toStrictEqual({ expiresAt: 65_000, revoked: false });

        vi.setSystemTime(64_999);

        await expect(signalled()).resolves.toBe(true);

        vi.setSystemTime(65_000);

        await expect(signalled()).resolves.toBe(false);
    });

    it("ends the token on time after a restore brought its row back with no expiry", async () => {
        expect.assertions(5);

        const { namespace, seen, store } = fakeShards();
        const options = { adminToken: ROOT, functions: REGISTRY, shardDO: namespace };
        const worker = createWorker(options);
        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        const { token } = await created.json<{ token: string }>();
        const row = { ...(store.get("ci") as NonNullable<ReturnType<typeof store.get>>) };
        // A fresh isolate each time, so only the stores decide.
        const honoured = async (): Promise<boolean> => {
            seen.length = 0;
            await call(createWorker(options), `${ORIGIN}/_lunora/rpc`, token, listTables);

            return seen.some((request) => request.headers[ADMIN_SIGNAL_HEADER] !== undefined);
        };

        await call(worker, `${TOKENS}?name=ci&createdAt=5000&graceMs=60000`, ROOT, { method: "DELETE" });
        // A point-in-time restore of the default shard to before the rotation.
        store.set("ci", row);

        expect(row).not.toHaveProperty("expiresAt");

        const listed = await call(worker, TOKENS, ROOT);

        await expect(listed.json()).resolves.toStrictEqual({ tokens: [{ createdAt: 5000, expiresAt: 65_000, name: "ci", scopes: [] }] });

        vi.setSystemTime(64_999);

        await expect(honoured()).resolves.toBe(true);

        vi.setSystemTime(65_000);

        await expect(honoured()).resolves.toBe(false);

        // A second rotation after the restore cannot give the token more time than the first left it.
        const again = await call(worker, `${TOKENS}?name=ci&createdAt=5000&graceMs=60000`, ROOT, { method: "DELETE" });

        await expect(again.json()).resolves.toStrictEqual({ expiresAt: 65_000, revoked: false });
    });

    it("fails the rotation, and leaves the token row alone, when the outside write fails", async () => {
        expect.assertions(2);

        const { namespace, store } = fakeShards();
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });

        await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        revocationStore.failWrites = true;

        await expect(status(call(worker, `${TOKENS}?name=ci&graceMs=60000`, ROOT, { method: "DELETE" }))).resolves.toBe(503);
        expect(store.get("ci")).not.toHaveProperty("expiresAt");
    });

    it("gives a shorter grace period one cache lifetime, so no other isolate honours the token past the time it answers", async () => {
        expect.assertions(3);

        const { namespace, seen } = fakeShards();
        const options = { adminToken: ROOT, functions: REGISTRY, shardDO: namespace };
        const rotating = createWorker(options);
        const other = createWorker(options);
        const created = await call(rotating, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        const { token } = await created.json<{ token: string }>();
        const honoured = async (): Promise<boolean> => {
            seen.length = 0;
            await call(other, `${ORIGIN}/_lunora/rpc`, token, listTables);

            return seen.some((request) => request.headers[ADMIN_SIGNAL_HEADER] !== undefined);
        };

        await expect(honoured()).resolves.toBe(true);

        const ended = await call(rotating, `${TOKENS}?name=ci&createdAt=5000&graceMs=1000`, ROOT, { method: "DELETE" });
        const { expiresAt } = await ended.json<{ expiresAt: number }>();

        expect(expiresAt).toBe(35_000);

        vi.setSystemTime(expiresAt);

        await expect(honoured()).resolves.toBe(false);
    });

    it.each(["", "&graceMs=10000"])("answers 409 and changes nothing when the name belongs to another token (%j)", async (grace) => {
        expect.assertions(3);

        const { namespace, store } = fakeShards();
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });

        await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });

        await expect(status(call(worker, `${TOKENS}?name=ci&createdAt=4999${grace}`, ROOT, { method: "DELETE" }))).resolves.toBe(409);
        expect(store.get("ci")).not.toHaveProperty("expiresAt");
        expect(revocationStore.revoked.has("ci")).toBe(false);
    });

    it.each(["graceMs=", "graceMs=-1", "graceMs=1e3", "createdAt=x"])("refuses %s instead of revoking at once", async (query) => {
        expect.assertions(2);

        const { seen, worker } = await setup();

        seen.length = 0;

        await expect(status(call(worker, `${TOKENS}?name=ci&${query}`, ROOT, { method: "DELETE" }))).resolves.toBe(400);
        expect(seen).toHaveLength(0);
    });
});

describe("which credential a caller holds", () => {
    const SELF = `${TOKENS}/self`;

    afterEach(() => {
        vi.useRealTimers();
    });

    it("tells a named token its own name, scopes and expiry, and never its secret", async () => {
        expect.assertions(4);

        const { namespace } = fakeShards();
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });
        const expiresAt = Date.now() + 3_600_000;
        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ expiresAt, name: "ci", scopes: ["migrations"] }), method: "POST" });
        const { token } = await created.json<{ token: string }>();

        const response = await call(worker, SELF, token);
        const text = await response.text();

        expect(response.headers.get("cache-control")).toBe("no-store");
        expect(JSON.parse(text)).toStrictEqual({ expiresAt, kind: "named", name: "ci", scopes: ["migrations"] });
        expect(text).not.toContain(token.split(".")[2]);

        const forever = await setup();
        const answer = await call(forever.worker, SELF, forever.token);

        // No expiry is an absent field, not a null or a date in the past.
        await expect(answer.json()).resolves.toStrictEqual({ kind: "named", name: "ci", scopes: [] });
    });

    it("tells the root token and an admin gate grant apart", async () => {
        expect.assertions(3);

        const { namespace } = fakeShards();
        const worker = createWorker({
            adminGate: (request) => request.headers.get("x-access") === "ok",
            adminToken: ROOT,
            functions: REGISTRY,
            shardDO: namespace,
        });

        const root = await call(worker, SELF, ROOT);

        await expect(root.json()).resolves.toStrictEqual({ kind: "root" });

        const gate = await worker.fetch(new Request(SELF, { headers: { "x-access": "ok" } }), {}, fakeContext);

        await expect(gate.json()).resolves.toStrictEqual({ kind: "gate" });
        await expect(status(call(worker, SELF, undefined))).resolves.toBe(403);
    });

    it("refuses a revoked token, a forged one, and any method but GET", async () => {
        expect.assertions(4);

        const { token, worker } = await setup();

        await expect(status(call(worker, SELF, token, { method: "DELETE" }))).resolves.toBe(405);
        await expect(status(call(worker, SELF, `lnat.ci.${"z".repeat(43)}`))).resolves.toBe(403);

        await call(worker, `${TOKENS}?name=ci`, ROOT, { method: "DELETE" });

        const refused = await call(worker, SELF, token);

        expect(refused.status).toBe(403);
        await expect(refused.json()).resolves.toMatchObject({ error: { code: "ADMIN_FORBIDDEN" } });
    });

    it("refuses a token past its expiry, even one it has just described", async () => {
        expect.assertions(2);

        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(5000);

        const { namespace } = fakeShards();
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });
        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ expiresAt: 6000, name: "ci" }), method: "POST" });
        const { token } = await created.json<{ token: string }>();

        await expect(status(call(worker, SELF, token))).resolves.toBe(200);

        vi.setSystemTime(6000);

        await expect(status(call(worker, SELF, token))).resolves.toBe(403);
    });
});

describe("credentials that outlive the request", () => {
    // A signed URL, a session for another user or a chosen password would keep
    // working after the named token that minted it is revoked.
    const mintingWorker = async () => {
        const { namespace } = fakeShards();
        const storageSignedUrl = vi.fn<() => Promise<string>>(async () => "https://signed.example/object");
        const impersonateUser = vi.fn<() => Promise<Record<string, unknown>>>(async () => {
            return { session: { token: "user-session" } };
        });
        const worker = createWorker({
            adminToken: ROOT,
            authAdmin: { impersonateUser } as never,
            functions: REGISTRY,
            shardDO: namespace,
            storageSignedUrl,
        });
        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        const { token } = await created.json<{ token: string }>();

        return { impersonateUser, storageSignedUrl, token, worker };
    };

    it("refuses a named token, and lets the root token through", async () => {
        expect.assertions(6);

        const { impersonateUser, storageSignedUrl, token, worker } = await mintingWorker();
        const signUrl = `${ORIGIN}/_lunora/admin/storage/url?key=a.txt`;
        const impersonate = (bearer: string): Promise<Response> =>
            call(worker, `${ORIGIN}/_lunora/admin/auth/users/impersonate`, bearer, { body: JSON.stringify({ userId: "u1" }), method: "POST" });

        await expect(errorCodeOf(call(worker, signUrl, token))).resolves.toBe("ADMIN_ROOT_REQUIRED");
        await expect(errorCodeOf(impersonate(token))).resolves.toBe("ADMIN_ROOT_REQUIRED");
        expect(storageSignedUrl).not.toHaveBeenCalled();
        expect(impersonateUser).not.toHaveBeenCalled();

        await expect(status(call(worker, signUrl, ROOT))).resolves.toBe(200);
        await expect(status(impersonate(ROOT))).resolves.toBe(200);
    });
});

describe("auth jurisdiction move", () => {
    it("is root-only: a named token can neither overwrite pinned auth rows nor purge the unpinned tables", async () => {
        expect.assertions(6);

        const { namespace } = fakeShards();
        const copy = vi.fn<() => Promise<{ done: boolean; tables: [] }>>(async () => {
            return { done: true, tables: [] };
        });
        const purge = vi.fn<() => Promise<{ dropped: string[] }>>(async () => {
            return { dropped: [] };
        });
        const worker = createWorker({ adminToken: ROOT, authJurisdictionMove: { copy, purge }, functions: REGISTRY, shardDO: namespace });
        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        const { token } = await created.json<{ token: string }>();
        const move = (bearer: string, functionPath: string): Promise<Response> =>
            call(worker, `${ORIGIN}/_lunora/rpc`, bearer, { body: JSON.stringify({ args: { force: true }, functionPath }), method: "POST" });

        await expect(errorCodeOf(move(token, "__lunora_admin__:copyAuthToJurisdiction"))).resolves.toBe("ADMIN_ROOT_REQUIRED");
        await expect(errorCodeOf(move(token, "__lunora_admin__:purgeUnpinnedAuth"))).resolves.toBe("ADMIN_ROOT_REQUIRED");
        expect(copy).not.toHaveBeenCalled();
        expect(purge).not.toHaveBeenCalled();

        await expect(status(move(ROOT, "__lunora_admin__:copyAuthToJurisdiction"))).resolves.toBe(200);
        await expect(status(move(ROOT, "__lunora_admin__:purgeUnpinnedAuth"))).resolves.toBe(200);
    });
});

describe("a token store outage", () => {
    it("refuses while the store is down, says so in the log without the secret, and recovers with the store", async () => {
        expect.assertions(4);

        const outage: ShardHooks = { down: false };
        const { namespace } = fakeShards(outage);
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });
        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        const { token } = await created.json<{ token: string }>();
        const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);

        outage.down = true;

        await expect(status(call(worker, `${ORIGIN}/_lunora/admin/functions`, token))).resolves.toBe(403);

        const logged = errors.mock.calls.flat().map(String).join("\n");

        errors.mockRestore();

        expect(logged).toContain('admin token store lookup for "ci" failed');
        expect(logged).not.toContain(token.split(".")[2]);

        // No clock moves: a refusal the store never decided is not remembered.
        outage.down = false;

        await expect(status(call(worker, `${ORIGIN}/_lunora/admin/functions`, token))).resolves.toBe(200);
    });
});

describe("named admin token import", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("signs the shard hop after the upload, so a slow body does not outlast the signal", async () => {
        expect.assertions(2);

        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(0);

        const { seen, token, worker } = await setup();
        const line = (id: string): Uint8Array => new TextEncoder().encode(`${JSON.stringify({ doc: { _id: id, body: "hi" }, table: "messages" })}\n`);
        let pulls = 0;
        const body = new ReadableStream<Uint8Array>(
            {
                pull(controller) {
                    pulls += 1;

                    if (pulls === 1) {
                        controller.enqueue(line("m1"));

                        return;
                    }

                    // The importer has read the first line: the rest of the upload takes longer than a signal lives.
                    vi.setSystemTime(61_000);
                    controller.enqueue(line("m2"));
                    controller.close();
                },
            },
            { highWaterMark: 0 },
        );

        await worker.fetch(
            new Request(`${ORIGIN}/_lunora/admin/import`, {
                body,
                duplex: "half",
                headers: { authorization: `Bearer ${token}`, "content-type": "application/x-ndjson" },
                method: "POST",
            } as RequestInit),
            {},
            fakeContext,
        );

        const imported = seen.find((request) => request.body.includes("__lunora_admin__:importShard"));
        const signal = imported?.headers[ADMIN_SIGNAL_HEADER] ?? "";

        expect(imported).toBeDefined();
        await expect(verifyAdminSignal(ROOT, signal)).resolves.toBe("ci");
    });
});

describe("named admin token fan-out", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    const SHARDS = ["s1", "s2", "s3"];

    /** A migration fanned out one shard at a time, with `onShard` run as each shard is reached. */
    const migrate = async (onShard: (index: number, worker: ReturnType<typeof createWorker>) => Promise<void>) => {
        const received: { now: number; signal: string | undefined }[] = [];
        const hooks: ShardHooks = {};
        const { namespace, seen } = fakeShards(hooks);
        const worker = createWorker({
            adminToken: ROOT,
            functions: REGISTRY,
            queryCoordinator: createQueryCoordinator({ maxConcurrency: 1, registry: createStaticShardRegistry({ messages: SHARDS }) }),
            shardDO: namespace,
        });
        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        const { token } = await created.json<{ token: string }>();

        hooks.onAdminOp = async (functionPath) => {
            if (functionPath !== "__lunora_admin__:runMigration") {
                return;
            }

            received.push({ now: Date.now(), signal: seen.at(-1)?.headers[ADMIN_SIGNAL_HEADER] });
            await onShard(received.length, worker);
        };

        await call(worker, `${ORIGIN}/_lunora/migrate`, token, {
            body: JSON.stringify({ args: { id: "m1" }, functionPath: "__lunora_admin__:runMigration", table: "messages" }),
            method: "POST",
        });

        return Promise.all(received.map(async ({ now, signal }) => (signal === undefined ? undefined : verifyAdminSignal(ROOT, signal, now))));
    };

    it("signs every shard call afresh, so a fan-out can outlast one signal", async () => {
        expect.assertions(1);

        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(0);

        const names = await migrate(async (index) => {
            if (index === 1) {
                vi.setSystemTime(61_000);
            }
        });

        expect(names).toStrictEqual(["ci", "ci", "ci"]);
    });

    it("signs an authorized admin fan-out sent over the RPC route", async () => {
        expect.assertions(1);

        const { namespace, seen } = fakeShards();
        const worker = createWorker({
            adminToken: ROOT,
            authorizeFanOut: () => true,
            functions: REGISTRY,
            queryCoordinator: createQueryCoordinator({ registry: createStaticShardRegistry({ messages: SHARDS }) }),
            shardDO: namespace,
        });
        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        const { token } = await created.json<{ token: string }>();

        await call(worker, `${ORIGIN}/_lunora/rpc`, token, {
            body: JSON.stringify({ args: {}, fanOut: { merge: { kind: "concat" }, table: "messages" }, functionPath: "__lunora_admin__:listTables" }),
            method: "POST",
        });

        const signals = seen
            .filter((request) => request.body.includes("__lunora_admin__:listTables"))
            .map((request) => request.headers[ADMIN_SIGNAL_HEADER] ?? "");

        await expect(Promise.all(signals.map(async (signal) => verifyAdminSignal(ROOT, signal)))).resolves.toStrictEqual(["ci", "ci", "ci"]);
    });

    it("refuses to fan a runInternal call out, even for the root token of an app that allows fan-out", async () => {
        expect.assertions(3);

        const { namespace, seen } = fakeShards();
        const worker = createWorker({
            adminToken: ROOT,
            authorizeFanOut: () => true,
            functions: REGISTRY,
            queryCoordinator: createQueryCoordinator({ registry: createStaticShardRegistry({ messages: SHARDS }) }),
            shardDO: namespace,
        });
        const run = async (target: Record<string, unknown>): Promise<Response> =>
            call(worker, `${ORIGIN}/_lunora/rpc`, ROOT, {
                body: JSON.stringify({ args: { functionPath: "jobs:backfill" }, functionPath: "__lunora_admin__:runInternal", ...target }),
                method: "POST",
            });

        const refused = await run({ fanOut: { merge: { kind: "concat" }, table: "messages" } });

        expect(refused.status).toBe(400);
        expect(seen.filter((request) => request.body.includes("runInternal"))).toHaveLength(0);

        await run({ shardKey: SHARDS[1] });

        expect(seen.filter((request) => request.body.includes("runInternal"))).toHaveLength(1);
    });

    it("leaves a malformed runInternal target for the shard to refuse", async () => {
        expect.assertions(2);

        const { namespace, seen } = fakeShards();
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });
        // An object whose string conversion throws.
        const response = await call(worker, `${ORIGIN}/_lunora/rpc`, ROOT, {
            body: JSON.stringify({ args: { functionPath: { toString: null } }, functionPath: "__lunora_admin__:runInternal" }),
            method: "POST",
        });

        expect(response.status).toBe(200);
        expect(seen.filter((request) => request.body.includes("runInternal"))).toHaveLength(1);
    });

    it("refuses runInternal on agents:agentRun off the default shard, as for any other dispatch", async () => {
        expect.assertions(2);

        const { namespace, seen } = fakeShards();
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });
        const response = await call(worker, `${ORIGIN}/_lunora/rpc`, ROOT, {
            body: JSON.stringify({ args: { functionPath: "agents:agentRun" }, functionPath: "__lunora_admin__:runInternal", shardKey: SHARDS[1] }),
            method: "POST",
        });

        expect(response.status).toBe(400);
        expect(seen.filter((request) => request.body.includes("agentRun"))).toHaveLength(0);
    });

    it("stops signing shard calls once the token is revoked mid-fan-out", async () => {
        expect.assertions(1);

        const names = await migrate(async (index, worker) => {
            if (index === 1) {
                await call(worker, `${TOKENS}?name=ci`, ROOT, { method: "DELETE" });
            }
        });

        expect(names).toStrictEqual(["ci", undefined, undefined]);
    });
});

describe("auth admin ops a named token may call", () => {
    it("allows only listed ops — a role grant needs the root token", async () => {
        expect.assertions(3);

        const { namespace } = fakeShards();
        const setRole = vi.fn<() => Promise<Record<string, unknown>>>(async () => {
            return { id: "u1" };
        });
        const listUsers = vi.fn<() => Promise<Record<string, unknown>>>(async () => {
            return { total: 0, users: [] };
        });
        const worker = createWorker({ adminToken: ROOT, authAdmin: { listUsers, setRole } as never, functions: REGISTRY, shardDO: namespace });
        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        const { token } = await created.json<{ token: string }>();

        await expect(status(call(worker, `${ORIGIN}/_lunora/admin/auth/users`, token))).resolves.toBe(200);
        await expect(
            errorCodeOf(
                call(worker, `${ORIGIN}/_lunora/admin/auth/users/role`, token, { body: JSON.stringify({ role: "admin", userId: "u1" }), method: "POST" }),
            ),
        ).resolves.toBe("ADMIN_ROOT_REQUIRED");
        expect(setRole).not.toHaveBeenCalled();
    });
});

describe("named admin tokens on the scheduler socket", () => {
    it("refuses a named bearer on the admin socket upgrade and admits the root token", async () => {
        expect.assertions(2);

        const { namespace } = fakeShards();
        const schedulerDO: ShardNamespaceLike = {
            get: () => {
                return { fetch: async () => new Response("socket") };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, schedulerDO, shardDO: namespace });
        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        const { token } = await created.json<{ token: string }>();
        const upgrade = (bearer: string): Promise<Response> =>
            worker.fetch(
                new Request(`${ORIGIN}/_lunora/admin/scheduled/ws`, { headers: { authorization: `Bearer ${bearer}`, upgrade: "websocket" } }),
                {},
                fakeContext,
            );

        // A socket outlives the request that opened it, so a named token would keep it past revocation.
        await expect(status(upgrade(token))).resolves.toBe(403);
        await expect(status(upgrade(ROOT))).resolves.toBe(200);
    });
});

describe("named admin token secrets in logs", () => {
    it("never writes the secret to the console across create, use, forward and revoke", async () => {
        expect.assertions(1);

        const logged: string[] = [];
        const spies = (["debug", "error", "info", "log", "warn"] as const).map((level) =>
            vi.spyOn(console, level).mockImplementation((...parts: unknown[]) => {
                logged.push(
                    parts.map((part) => (part instanceof Error ? `${part.message} ${String(part.stack)}` : (JSON.stringify(part) ?? String(part)))).join(" "),
                );
            }),
        );

        const { token, worker } = await setup();

        await call(worker, `${ORIGIN}/_lunora/admin/functions`, token);
        await call(worker, `${ORIGIN}/_lunora/rpc`, token, { body: JSON.stringify({ args: {}, functionPath: "__lunora_admin__:listTables" }), method: "POST" });
        await call(worker, `${ORIGIN}/_lunora/rpc`, token, { body: JSON.stringify({ args: {}, functionPath: "messages:list" }), method: "POST" });
        await call(worker, TOKENS, token, { body: JSON.stringify({ name: "ci2" }), method: "POST" });
        await call(worker, `${TOKENS}?name=ci`, ROOT, { method: "DELETE" });
        await call(worker, `${ORIGIN}/_lunora/admin/functions`, token);

        for (const spy of spies) {
            spy.mockRestore();
        }

        expect(logged.join("\n")).not.toContain(token.split(".")[2]);
    });
});

describe("a malformed named-token bearer", () => {
    it("never reaches the token store", async () => {
        expect.assertions(1);

        const { namespace, seen } = fakeShards();
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });
        const rpc = { body: JSON.stringify({ args: {}, functionPath: "__lunora_admin__:listTables" }), method: "POST" };

        await call(worker, `${ORIGIN}/_lunora/rpc`, `lnat.ci.${"z".repeat(42)}`, rpc);
        await call(worker, `${ORIGIN}/_lunora/admin/tokens`, `lnat.CI.${"z".repeat(43)}`);

        // Whatever the worker forwards, none of it asks the token store.
        expect(seen.filter((request) => request.body.includes("AdminToken"))).toHaveLength(0);
    });
});

describe("a named token's AI chat tool calls", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    /** A model that asks for one read tool, then answers. */
    const toolThenAnswer = (): { run: () => Promise<{ response: string }> } => {
        let turn = 0;

        return {
            run: async () => {
                turn += 1;

                return { response: turn === 1 ? '```tool\n{"name":"describeTables"}\n```' : "Done." };
            },
        };
    };

    const chat = (bearer: string): Request =>
        new Request(`${ORIGIN}/_lunora/rpc`, {
            body: JSON.stringify({ args: { prompt: "what tables?" }, functionPath: "__lunora_admin__:aiChat" }),
            headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
            method: "POST",
        });

    const toolCalls = (seen: SeenRequest[]): SeenRequest[] => seen.filter((request) => request.body.includes("describeTables"));

    it("reach the shard as the named token, never as root", async () => {
        expect.assertions(3);

        const { namespace, seen } = fakeShards();
        const worker = createWorker({ adminToken: ROOT, aiChatBinding: toolThenAnswer(), functions: REGISTRY, shardDO: namespace });
        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        const { token } = await created.json<{ token: string }>();

        const response = await worker.fetch(chat(token), {}, fakeContext);

        await response.text();

        const forwarded = toolCalls(seen);

        expect(forwarded.length).toBeGreaterThan(0);
        expect(forwarded.every((request) => request.headers["authorization"] === undefined)).toBe(true);
        expect(forwarded.every((request) => request.headers[ADMIN_SIGNAL_HEADER] !== undefined)).toBe(true);
    });

    it("carry a fresh signal on every call, so a long turn outlives the first one", async () => {
        expect.assertions(4);

        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(0);

        const { namespace, seen } = fakeShards();
        let turn = 0;
        const slowModel = {
            run: async (): Promise<{ response: string }> => {
                turn += 1;
                // Generation takes a minute between tool rounds: past any signal minted at the start.
                vi.setSystemTime(turn * 60_000);

                return { response: turn <= 2 ? '```tool\n{"name":"describeTables"}\n```' : "Done." };
            },
        };
        const worker = createWorker({ adminToken: ROOT, aiChatBinding: slowModel, functions: REGISTRY, shardDO: namespace });
        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        const { token } = await created.json<{ token: string }>();

        const response = await worker.fetch(chat(token), {}, fakeContext);

        await response.text();

        const forwarded = toolCalls(seen);

        expect(forwarded).toHaveLength(2);
        expect(forwarded.every((request) => request.headers["authorization"] === undefined)).toBe(true);

        // Each call's signal is valid when the call is made: the second is minted a minute after the first.
        const [first, second] = forwarded.map((request) => request.headers[ADMIN_SIGNAL_HEADER] ?? "");

        await expect(verifyAdminSignal(ROOT, first ?? "", 60_000 + 1)).resolves.toBe("ci");
        await expect(verifyAdminSignal(ROOT, second ?? "", 120_000 + 1)).resolves.toBe("ci");
    });

    it("still reach the shard as root for the root token", async () => {
        expect.assertions(2);

        const { namespace, seen } = fakeShards();
        const worker = createWorker({ adminToken: ROOT, aiChatBinding: toolThenAnswer(), functions: REGISTRY, shardDO: namespace });

        const response = await worker.fetch(chat(ROOT), {}, fakeContext);

        await response.text();

        const forwarded = toolCalls(seen);

        expect(forwarded.length).toBeGreaterThan(0);
        expect(forwarded.every((request) => request.headers["authorization"] === `Bearer ${ROOT}`)).toBe(true);
    });
});

describe("named admin token shard signals", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("never outlive the token's own expiry", async () => {
        expect.assertions(2);

        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(0);

        const { namespace, seen } = fakeShards();
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });
        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ expiresAt: 10_000, name: "ci" }), method: "POST" });
        const { token } = await created.json<{ token: string }>();

        await call(worker, `${ORIGIN}/_lunora/rpc`, token, { body: JSON.stringify({ args: {}, functionPath: "__lunora_admin__:listTables" }), method: "POST" });

        const signal = seen.at(-1)?.headers[ADMIN_SIGNAL_HEADER] ?? "";

        await expect(verifyAdminSignal(ROOT, signal, 9999)).resolves.toBe("ci");
        await expect(verifyAdminSignal(ROOT, signal, 10_000)).resolves.toBeUndefined();
    });

    it("outlive the worker-to-shard hop even when the grant is about to leave the cache", async () => {
        expect.assertions(1);

        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(0);

        const { namespace, seen } = fakeShards();
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });
        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        const { token } = await created.json<{ token: string }>();
        const rpc = { body: JSON.stringify({ args: {}, functionPath: "__lunora_admin__:listTables" }), method: "POST" };

        await call(worker, `${ORIGIN}/_lunora/rpc`, token, rpc);

        // One millisecond before the cached grant lapses.
        vi.setSystemTime(ADMIN_TOKEN_CACHE_TTL_MS - 1);
        await call(worker, `${ORIGIN}/_lunora/rpc`, token, rpc);

        const signal = seen.at(-1)?.headers[ADMIN_SIGNAL_HEADER] ?? "";

        await expect(verifyAdminSignal(ROOT, signal, ADMIN_TOKEN_CACHE_TTL_MS + 1000)).resolves.toBe("ci");
    });

    it("are not minted for a token revoked after its grant was recorded", async () => {
        expect.assertions(2);

        const { namespace, seen } = fakeShards();
        const hook: { revoke?: () => Promise<void> } = {};
        const worker = createWorker({
            adminToken: ROOT,
            functions: REGISTRY,
            // Identity resolution runs between the grant and the signal; the revoke lands there.
            resolveIdentity: async () => {
                const { revoke } = hook;

                hook.revoke = undefined;
                await revoke?.();

                return null;
            },
            shardDO: namespace,
        });
        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify({ name: "ci" }), method: "POST" });
        const { token } = await created.json<{ token: string }>();

        hook.revoke = async () => {
            await call(worker, `${TOKENS}?name=ci`, ROOT, { method: "DELETE" });
        };

        await call(worker, `${ORIGIN}/_lunora/rpc`, token, { body: JSON.stringify({ args: {}, functionPath: "__lunora_admin__:listTables" }), method: "POST" });

        const forwarded = seen.findLast((request) => request.body.includes("__lunora_admin__:listTables"));

        expect(forwarded).toBeDefined();
        expect(forwarded?.headers[ADMIN_SIGNAL_HEADER]).toBeUndefined();
    });
});

describe("a root token shaped like a named token", () => {
    it("is forwarded as the root bearer on an admin RPC and a WebSocket upgrade", async () => {
        expect.assertions(2);

        const root = `lnat.root.${"r".repeat(43)}`;
        const { namespace, seen } = fakeShards();
        const worker = createWorker({ adminToken: root, functions: REGISTRY, shardDO: namespace });

        await call(worker, `${ORIGIN}/_lunora/rpc`, root, { body: JSON.stringify({ args: {}, functionPath: "__lunora_admin__:listTables" }), method: "POST" });

        expect(seen.at(-1)?.headers["authorization"]).toBe(`Bearer ${root}`);

        await worker.fetch(
            new Request(`${ORIGIN}/_lunora/ws`, { headers: { authorization: `Bearer ${root}`, connection: "Upgrade", upgrade: "websocket" } }),
            {},
            fakeContext,
        );

        expect(seen.at(-1)?.headers["authorization"]).toBe(`Bearer ${root}`);
    });
});

describe("named admin tokens on a WebSocket upgrade", () => {
    it("strips the secret from the forwarded upgrade", async () => {
        expect.assertions(2);

        const { seen, token, worker } = await setup();

        await worker.fetch(
            new Request(`${ORIGIN}/_lunora/ws`, { headers: { authorization: `Bearer ${token}`, connection: "Upgrade", upgrade: "websocket" } }),
            {},
            fakeContext,
        );

        const forwarded = seen.at(-1) as SeenRequest;

        expect(forwarded.body).toBe("");
        expect(JSON.stringify(forwarded.headers)).not.toContain(token);
    });
});

const nameOf = async (pending: Promise<undefined | { name: string }>): Promise<string | undefined> => {
    const grant = await pending;

    return grant?.name;
};

describe(createAdminTokenVerifier, () => {
    const bearer = `Bearer lnat.ci.${"z".repeat(43)}`;
    const LIVE: AdminTokenLookup = { live: true };
    const WRONG_SECRET: AdminTokenLookup = { live: false, nameKnown: true };

    it("serves a verified token from cache until the TTL, then asks the store again", async () => {
        expect.assertions(4);

        let clock = 0;
        let answer: AdminTokenLookup = LIVE;
        const lookup = vi.fn<() => Promise<AdminTokenLookup>>(async () => answer);
        const verifier = createAdminTokenVerifier({ lookup, now: () => clock });

        await expect(nameOf(verifier.verify(bearer))).resolves.toBe("ci");

        // Revoked elsewhere: this isolate keeps the cached answer, within the bound.
        answer = WRONG_SECRET;
        clock = ADMIN_TOKEN_CACHE_TTL_MS - 1;

        await expect(nameOf(verifier.verify(bearer))).resolves.toBe("ci");

        clock = ADMIN_TOKEN_CACHE_TTL_MS;

        await expect(verifier.verify(bearer)).resolves.toBeUndefined();
        expect(lookup).toHaveBeenCalledTimes(2);
    });

    it("never trusts a cached grant past the token's own expiry", async () => {
        expect.assertions(2);

        let clock = 0;
        let answer: AdminTokenLookup = { expiresAt: 1000, live: true };
        const verifier = createAdminTokenVerifier({ lookup: async () => answer, now: () => clock });

        await expect(nameOf(verifier.verify(bearer))).resolves.toBe("ci");

        answer = WRONG_SECRET;
        clock = 1000;

        await expect(verifier.verify(bearer)).resolves.toBeUndefined();
    });

    it("refuses a grant whose token expired while the store's answer was in flight", async () => {
        expect.assertions(2);

        let clock = 0;
        const lookup = vi.fn<() => Promise<AdminTokenLookup>>(async () => {
            // The store answered "live" just before expiry; the answer lands after it.
            clock = 1000;

            return { expiresAt: 1000, live: true };
        });
        const verifier = createAdminTokenVerifier({ lookup, now: () => clock });

        await expect(verifier.verify(bearer)).resolves.toBeUndefined();

        clock = 0;
        lookup.mockImplementation(async () => {
            return { expiresAt: 1000, live: true };
        });

        await expect(nameOf(verifier.verify(bearer))).resolves.toBe("ci");
    });

    it("does not remember a refusal the store did not decide", async () => {
        expect.assertions(3);

        const lookup = vi.fn<() => Promise<AdminTokenLookup>>(async () => {
            return { live: false, nameKnown: true, transient: true };
        });
        const verifier = createAdminTokenVerifier({ lookup, now: () => 0 });

        await expect(verifier.verify(bearer)).resolves.toBeUndefined();

        lookup.mockImplementation(async () => LIVE);

        await expect(nameOf(verifier.verify(bearer))).resolves.toBe("ci");
        expect(lookup).toHaveBeenCalledTimes(2);
    });

    it("does not cache a grant whose lookup raced a revoke", async () => {
        expect.assertions(3);

        // Each lookup parks; `asked` hands the test the release handle once the store is asked.
        const parked: ((release: (answer: AdminTokenLookup) => void) => void)[] = [];
        const asked = (): Promise<(answer: AdminTokenLookup) => void> =>
            new Promise((resolve) => {
                parked.push(resolve);
            });
        const lookup = vi.fn<() => Promise<AdminTokenLookup>>(
            () =>
                new Promise((resolve) => {
                    parked.shift()?.(resolve);
                }),
        );
        const verifier = createAdminTokenVerifier({ lookup, now: () => 0 });

        const firstAsked = asked();
        const inFlight = verifier.verify(bearer);
        const releaseFirst = await firstAsked;

        // The revoke lands while the store's (now stale) "live" answer is on its way back.
        verifier.evict("ci");
        releaseFirst(LIVE);

        await expect(inFlight).resolves.toBeUndefined();

        const secondAsked = asked();
        const next = verifier.verify(bearer);

        (await secondAsked)(WRONG_SECRET);

        await expect(next).resolves.toBeUndefined();
        expect(lookup).toHaveBeenCalledTimes(2);
    });

    it("remembers an unknown name briefly for every secret, and a wrong secret only for itself", async () => {
        expect.assertions(4);

        let clock = 0;
        const lookup = vi.fn<(name: string) => Promise<AdminTokenLookup>>(async (name) => {
            return { live: false, nameKnown: name === "ci" };
        });
        const verifier = createAdminTokenVerifier({ lookup, now: () => clock });

        await verifier.verify(`Bearer lnat.ghost.${"a".repeat(43)}`);
        await verifier.verify(`Bearer lnat.ghost.${"b".repeat(43)}`);

        // One round trip for the unknown name, whatever secret is guessed next.
        expect(lookup).toHaveBeenCalledTimes(1);

        await verifier.verify(`Bearer lnat.ci.${"a".repeat(43)}`);
        await verifier.verify(`Bearer lnat.ci.${"b".repeat(43)}`);

        // A known name is never locked out by guesses: each new secret is asked about.
        expect(lookup).toHaveBeenCalledTimes(3);

        clock = ADMIN_TOKEN_REFUSAL_TTL_MS;
        await verifier.verify(`Bearer lnat.ghost.${"a".repeat(43)}`);

        expect(lookup).toHaveBeenCalledTimes(4);

        verifier.evict("ghost");
        await verifier.verify(`Bearer lnat.ghost.${"a".repeat(43)}`);

        expect(lookup).toHaveBeenCalledTimes(5);
    });

    describe("concurrent checks of one token", () => {
        const header = `Bearer lnat.ci.${"z".repeat(43)}`;

        /** Lets every pending digest and lookup call run to its next await. */
        const settle = async (): Promise<void> =>
            new Promise((resolve) => {
                setImmediate(resolve);
            });

        /** A store whose answers the test releases by hand, and that says when its Nth lookup has reached it. */
        const heldStore = (): {
            lookup: ReturnType<typeof vi.fn<() => Promise<AdminTokenLookup>>>;
            release: (answer: AdminTokenLookup) => void;
            started: (count: number) => Promise<void>;
        } => {
            const releasers: ((answer: AdminTokenLookup) => void)[] = [];
            const waiters: { count: number; resolve: () => void }[] = [];
            let calls = 0;
            const lookup = vi.fn<() => Promise<AdminTokenLookup>>(async () => {
                calls += 1;

                for (const waiter of waiters) {
                    if (waiter.count <= calls) {
                        waiter.resolve();
                    }
                }

                return new Promise<AdminTokenLookup>((resolve) => {
                    releasers.push(resolve);
                });
            });

            return {
                lookup,
                release: (answer) => {
                    // The oldest lookup still waiting, so a test answers them in the order they were asked.
                    releasers.shift()?.(answer);
                },
                started: async (count) =>
                    new Promise<void>((resolve) => {
                        if (calls >= count) {
                            resolve();

                            return;
                        }

                        waiters.push({ count, resolve });
                    }),
            };
        };

        it("share one store lookup", async () => {
            expect.assertions(2);

            const store = heldStore();
            const verifier = createAdminTokenVerifier({ lookup: store.lookup, now: () => 0 });
            const waiting = Array.from({ length: 16 }, async () => verifier.verify(header));

            await store.started(1);
            await settle();
            store.release({ live: true });

            const grants = await Promise.all(waiting);

            expect(store.lookup).toHaveBeenCalledTimes(1);
            expect(grants.every((grant) => grant?.name === "ci")).toBe(true);
        });

        it("void a caller waiting on a lookup that raced a revoke, and never hand its answer to a later caller", async () => {
            expect.assertions(3);

            const store = heldStore();
            const verifier = createAdminTokenVerifier({ lookup: store.lookup, now: () => 0 });
            const first = verifier.verify(header);

            await store.started(1);
            // The revoke lands while the answer is in flight; a caller arriving after it must ask again.
            verifier.evict("ci");

            const third = verifier.verify(header);

            await store.started(2);
            store.release({ live: true });

            await expect(first).resolves.toBeUndefined();

            store.release({ live: false, nameKnown: true });

            await expect(third).resolves.toBeUndefined();
            expect(store.lookup).toHaveBeenCalledTimes(2);
        });
    });

    describe("against anonymous floods", () => {
        const secret = "z".repeat(43);
        const withName = (name: string): string => `Bearer lnat.${name}.${secret}`;

        it.each([
            ["a short secret", `Bearer lnat.ci.${"z".repeat(42)}`],
            ["a long secret", `Bearer lnat.ci.${"z".repeat(44)}`],
            ["a secret outside base64url", `Bearer lnat.ci.${"z".repeat(42)}+`],
            ["an upper-case name", `Bearer lnat.CI.${secret}`],
            ["a dotted name", `Bearer lnat.a.b.${secret}`],
            ["a name over 64 characters", `Bearer lnat.${"a".repeat(65)}.${secret}`],
            ["another prefix", `Bearer lnap.ci.${secret}`],
            ["no secret", "Bearer lnat.ci."],
        ])("never looks up %s", async (_label, header) => {
            expect.assertions(2);

            const lookup = vi.fn<() => Promise<AdminTokenLookup>>(async () => {
                return { live: true };
            });
            const verifier = createAdminTokenVerifier({ lookup });

            await expect(verifier.verify(header)).resolves.toBeUndefined();
            expect(lookup).not.toHaveBeenCalled();
        });

        it("makes at most the burst of lookups for a stream of fresh unknown names", async () => {
            expect.assertions(2);

            const lookup = vi.fn<() => Promise<AdminTokenLookup>>(async () => {
                return { live: false, nameKnown: false };
            });
            const verifier = createAdminTokenVerifier({ lookup, now: () => 0 });

            await Promise.all(
                Array.from({ length: ADMIN_TOKEN_UNKNOWN_NAME_BURST + 1 }, async (_unused, index) => verifier.verify(withName(`fresh${String(index)}`))),
            );

            expect(lookup).toHaveBeenCalledTimes(ADMIN_TOKEN_UNKNOWN_NAME_BURST);

            // The budget refills with time, so the stream is throttled rather than locked out.
            const clock = 60_000;
            const later = createAdminTokenVerifier({ lookup, now: () => clock });

            await later.verify(withName("again"));

            expect(lookup).toHaveBeenCalledTimes(ADMIN_TOKEN_UNKNOWN_NAME_BURST + 1);
        });

        it("still verifies a real token on an isolate whose unknown-name budget a flood has drained", async () => {
            expect.assertions(3);

            const lookup = vi.fn<(name: string) => Promise<AdminTokenLookup>>(async (name) =>
                name === "ci" ? { live: true } : { live: false, nameKnown: false },
            );
            const listNames = vi.fn<() => Promise<string[]>>(async () => ["ci"]);
            const verifier = createAdminTokenVerifier({ listNames, lookup, now: () => 0 });

            await Promise.all(
                Array.from({ length: ADMIN_TOKEN_UNKNOWN_NAME_BURST * 2 }, async (_unused, index) => verifier.verify(withName(`fake${String(index)}`))),
            );

            // The real token's name has never been seen here, and the budget is gone.
            await expect(nameOf(verifier.verify(withName("ci")))).resolves.toBe("ci");

            // Floods keep refusing invented names, and cost the store one name listing, not one lookup each.
            await Promise.all(Array.from({ length: 50 }, async (_unused, index) => verifier.verify(withName(`more${String(index)}`))));

            expect(listNames).toHaveBeenCalledTimes(1);
            expect(lookup.mock.calls.filter(([name]) => name.startsWith("more"))).toHaveLength(0);
        });

        it("refreshes the listed names again once its interval has passed, and a name not listed stays refused", async () => {
            expect.assertions(3);

            let clock = 0;
            let names = ["ci"];
            const lookup = vi.fn<(name: string) => Promise<AdminTokenLookup>>(async (name) =>
                names.includes(name) ? { live: true } : { live: false, nameKnown: false },
            );
            const listNames = vi.fn<() => Promise<string[]>>(async () => names);
            const verifier = createAdminTokenVerifier({ listNames, lookup, now: () => clock });

            await Promise.all(
                Array.from({ length: ADMIN_TOKEN_UNKNOWN_NAME_BURST + 1 }, async (_unused, index) => verifier.verify(withName(`fake${String(index)}`))),
            );

            // Created after the last listing: refused until the next refresh window, then accepted.
            names = ["ci", "later"];

            await expect(nameOf(verifier.verify(withName("later")))).resolves.toBeUndefined();

            clock = 6000;
            // Drain what the clock refilled, so only the name listing can admit the name.
            await Promise.all(Array.from({ length: 10 }, async (_unused, index) => verifier.verify(withName(`again${String(index)}`))));

            await expect(nameOf(verifier.verify(withName("later")))).resolves.toBe("later");
            expect(listNames).toHaveBeenCalledTimes(2);
        });

        it("keeps serving a cached token, and a known name, while the unknown-name budget is spent", async () => {
            expect.assertions(4);

            let clock = 0;
            const lookup = vi.fn<(name: string) => Promise<AdminTokenLookup>>(async (name) =>
                name === "ci" ? { live: true } : { live: false, nameKnown: false },
            );
            const verifier = createAdminTokenVerifier({ lookup, now: () => clock });

            await expect(nameOf(verifier.verify(withName("ci")))).resolves.toBe("ci");

            await Promise.all(
                Array.from({ length: ADMIN_TOKEN_UNKNOWN_NAME_BURST * 2 + 1 }, async (_unused, index) => verifier.verify(withName(`fresh${String(index)}`))),
            );

            const before = lookup.mock.calls.length;

            await expect(nameOf(verifier.verify(withName("ci")))).resolves.toBe("ci");

            // Past the cache window the known name is asked again — without spending the spent budget.
            clock = ADMIN_TOKEN_CACHE_TTL_MS + 1;

            await expect(nameOf(verifier.verify(withName("ci")))).resolves.toBe("ci");
            expect(lookup).toHaveBeenCalledTimes(before + 1);
        });

        it("makes a revoked name spend budget again", async () => {
            expect.assertions(2);

            const lookup = vi.fn<() => Promise<AdminTokenLookup>>(async () => {
                return { live: true };
            });
            const verifier = createAdminTokenVerifier({ lookup, now: () => 0 });

            await verifier.verify(withName("ci"));
            verifier.evict("ci");

            await Promise.all(
                Array.from({ length: ADMIN_TOKEN_UNKNOWN_NAME_BURST }, async (_unused, index) => verifier.verify(withName(`fresh${String(index)}`))),
            );

            lookup.mockClear();

            await expect(verifier.verify(withName("ci"))).resolves.toBeUndefined();
            expect(lookup).not.toHaveBeenCalled();
        });
    });
});

describe("the live connection of a named token", () => {
    const MINT = `${ORIGIN}/_lunora/admin/ws-token`;
    const WS = `${ORIGIN}/_lunora/ws`;

    interface Minted {
        expiresAtMs: number;
        token: string;
    }

    const createToken = async (
        worker: ReturnType<typeof createWorker>,
        body: { expiresAt?: number; name: string; scopes?: string[] },
    ): Promise<{ createdAt: number; token: string }> => {
        const created = await call(worker, TOKENS, ROOT, { body: JSON.stringify(body), method: "POST" });

        return created.json<{ createdAt: number; token: string }>();
    };

    const mintTicket = async (worker: ReturnType<typeof createWorker>, bearer: string): Promise<Minted> => {
        const response = await call(worker, MINT, bearer, { method: "POST" });

        return response.json<Minted>();
    };

    const upgrade = async (worker: ReturnType<typeof createWorker>, ticket: string, headers: Record<string, string> = {}): Promise<Response> =>
        worker.fetch(new Request(`${WS}?token=${encodeURIComponent(ticket)}`, { headers: { ...headers, Upgrade: "websocket" } }), {}, fakeContext);

    const liveSetup = async (
        body: { expiresAt?: number; scopes?: string[] } = {},
    ): Promise<{ seen: SeenRequest[]; ticket: Minted; token: string; worker: ReturnType<typeof createWorker> }> => {
        const { namespace, seen } = fakeShards();
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });
        const { token } = await createToken(worker, { name: "console", scopes: ["studio:live"], ...body });
        const minted = await call(worker, MINT, token, { method: "POST" });

        return { seen, ticket: await minted.json<Minted>(), token, worker };
    };

    afterEach(() => {
        vi.useRealTimers();
    });

    it("mints a ticket for a named token with `studio:live`, signed for that token and no one else's", async () => {
        expect.assertions(6);

        const { ticket, worker } = await liveSetup();
        const verified = await verifyNamedWsAdminToken(ROOT, ticket.token);

        expect(verified).toMatchObject({ name: "console", scopes: ["studio:live"] });
        expect(ticket.expiresAtMs).toBeGreaterThan(Date.now());
        expect(ticket.expiresAtMs).toBeLessThanOrEqual(Date.now() + 60_000);
        // A root ticket's verifier, which is what every root-only socket gate runs, never takes it for one.
        await expect(verifyWsAdminToken(ROOT, ticket.token)).resolves.toBe(false);
        await expect(verifyNamedWsAdminToken("another-root", ticket.token)).resolves.toBeUndefined();
        await expect(status(upgrade(worker, ticket.token))).resolves.toBe(200);
    });

    it("caps the ticket at the token's own expiry", async () => {
        expect.assertions(2);

        const expiresAt = Date.now() + 20_000;
        const { ticket } = await liveSetup({ expiresAt });

        expect(ticket.expiresAtMs).toBeLessThanOrEqual(expiresAt);
        await expect(verifyNamedWsAdminToken(ROOT, ticket.token)).resolves.toMatchObject({ tokenExpiresAt: expiresAt });
    });

    it("mints a verifiable ticket for a token whose expiry is fractional", async () => {
        expect.assertions(1);

        const minted = await mintNamedWsAdminToken(ROOT, { createdAt: 5, expiresAt: Date.now() + 120_000.5, name: "console", scopes: ["studio:live"] });

        await expect(verifyNamedWsAdminToken(ROOT, minted.token)).resolves.toMatchObject({ createdAt: 5, name: "console" });
    });

    it("admits the upgrade, handing the shard a signal for the token and withholding its secret and its ticket's authority", async () => {
        expect.assertions(6);

        const { seen, ticket, token, worker } = await liveSetup({ scopes: ["studio:live", "migrations"] });

        seen.length = 0;

        const response = await upgrade(worker, ticket.token);

        expect(response.status).toBe(200);

        const forwarded = seen.find((request) => request.body === "");
        const signal = forwarded?.headers[ADMIN_SIGNAL_HEADER];
        const grant = signal === undefined ? undefined : await verifyAdminSignalGrant(ROOT, signal);

        expect(grant).toMatchObject({ name: "console", scopes: ["migrations", "studio:live"] });
        // The socket's authority ends within the window, and never after the ticket's token does.
        expect(grant?.expiresAtMs).toBeLessThanOrEqual(Date.now() + NAMED_WS_ADMIN_SOCKET_WINDOW_MS);
        expect(grant?.expiresAtMs).toBeGreaterThan(Date.now());
        expect(forwarded?.headers["authorization"]).toBeUndefined();
        expect(JSON.stringify(forwarded?.headers)).not.toContain(token.split(".")[2] as string);
    });

    it("ends the socket's authority at the token's expiry when that comes before the window", async () => {
        expect.assertions(1);

        const { seen, ticket, worker } = await liveSetup({ expiresAt: Date.now() + 30_000 });

        seen.length = 0;
        await upgrade(worker, ticket.token);

        const signal = seen.find((request) => request.body === "")?.headers[ADMIN_SIGNAL_HEADER] as string;
        const grant = await verifyAdminSignalGrant(ROOT, signal);

        expect(grant?.expiresAtMs).toBeLessThanOrEqual(Date.now() + 30_000);
    });

    it("refuses the upgrade of a revoked token's ticket, forwarding nothing", async () => {
        expect.assertions(4);

        const { seen, ticket, worker } = await liveSetup();

        seen.length = 0;

        await expect(status(upgrade(worker, ticket.token))).resolves.toBe(200);

        const revoked = await call(worker, `${TOKENS}?name=console`, ROOT, { method: "DELETE" });

        expect(revoked.status).toBe(200);

        seen.length = 0;

        // The ticket is still signed and unexpired; it is the revocation store that refuses it.
        const refused = await upgrade(worker, ticket.token);

        expect(refused.status).toBe(403);
        expect(seen).toHaveLength(0);
    });

    it("refuses an old ticket once the name is issued again", async () => {
        expect.assertions(2);

        const { ticket, worker } = await liveSetup();

        await call(worker, `${TOKENS}?name=console`, ROOT, { method: "DELETE" });
        await createToken(worker, { name: "console", scopes: ["studio:live"] });

        await expect(status(upgrade(worker, ticket.token))).resolves.toBe(403);

        // A token issued under another name mints its own.
        const other = await createToken(worker, { name: "console2", scopes: ["studio:live"] });
        const next = await mintTicket(worker, other.token);

        await expect(status(upgrade(worker, next.token))).resolves.toBe(200);
    });

    it("refuses a ticket after its token expires", async () => {
        expect.assertions(2);

        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(1_000_000);

        const { ticket, worker } = await liveSetup({ expiresAt: 1_000_000 + 30_000 });

        await expect(status(upgrade(worker, ticket.token))).resolves.toBe(200);

        vi.setSystemTime(1_000_000 + 31_000);

        await expect(status(upgrade(worker, ticket.token))).resolves.toBe(403);
    });

    it("refuses a ticket whose token has too little life left to carry the upgrade", async () => {
        expect.assertions(1);

        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(1_000_000);

        const { ticket, worker } = await liveSetup({ expiresAt: 1_000_000 + 30_000 });

        vi.setSystemTime(1_000_000 + 27_000);

        await expect(status(upgrade(worker, ticket.token))).resolves.toBe(403);
    });

    it("fails closed when the revocation store cannot answer", async () => {
        expect.assertions(1);

        const { ticket, worker } = await liveSetup();

        revocationStore.failReads = true;

        await expect(status(upgrade(worker, ticket.token))).resolves.toBe(403);
    });

    it("treats a string that is not a ticket this worker signed as an ordinary socket, which the shard never reads as admin", async () => {
        expect.assertions(4);

        const { seen, ticket, worker } = await liveSetup();
        const forged = ticket.token.replace(".console.", ".other.");

        seen.length = 0;

        await expect(status(upgrade(worker, forged))).resolves.toBe(200);
        await expect(status(upgrade(worker, `${ticket.token}x`))).resolves.toBe(200);
        expect(seen.filter((request) => request.body === "")).toHaveLength(2);
        expect(seen.some((request) => request.headers[ADMIN_SIGNAL_HEADER] !== undefined)).toBe(false);
    });

    it("refuses a named ticket on an app WebSocket route, which would otherwise take it for a session credential", async () => {
        expect.assertions(2);

        const { namespace } = fakeShards();
        const worker = createWorker({
            adminToken: ROOT,
            functions: { ...REGISTRY, "rooms:chat": { kind: "mutation", lifecycle: "socket", socketPath: "/_lunora/ws/chat" } },
            shardDO: namespace,
        });
        const { token } = await createToken(worker, { name: "console", scopes: ["studio:live"] });
        const minted = await mintTicket(worker, token);

        await expect(status(upgrade(worker, minted.token))).resolves.toBe(200);
        await expect(
            status(
                worker.fetch(
                    new Request(`${ORIGIN}/_lunora/ws/chat?token=${encodeURIComponent(minted.token)}`, { headers: { Upgrade: "websocket" } }),
                    {},
                    fakeContext,
                ),
            ),
        ).resolves.toBe(403);
    });

    it("lets a named token's request header nothing: a forged signal on the upgrade is stripped", async () => {
        expect.assertions(1);

        const { namespace, seen } = fakeShards();
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });
        const forged = await mintAdminSignal("some-other-root", "console");

        seen.length = 0;
        await worker.fetch(new Request(WS, { headers: { [ADMIN_SIGNAL_HEADER]: forged, Upgrade: "websocket" } }), {}, fakeContext);

        expect(seen.find((request) => request.body === "")?.headers[ADMIN_SIGNAL_HEADER]).toBeUndefined();
    });

    it("lifts a deployment pause for a named ticket's Studio socket and for no other upgrade", async () => {
        expect.assertions(3);

        const { namespace } = fakeShards();
        const scheduler: ShardNamespaceLike = {
            get: () => {
                return { fetch: async () => Response.json({ paused: true }) };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, schedulerDO: scheduler, shardDO: namespace });
        const { token } = await createToken(worker, { name: "console", scopes: ["studio:live"] });
        const minted = await mintTicket(worker, token);
        const upgradeAt = async (path: string): Promise<number> => {
            const response = await worker.fetch(
                new Request(`${ORIGIN}${path}?token=${encodeURIComponent(minted.token)}`, { headers: { Upgrade: "websocket" } }),
                {},
                fakeContext,
            );

            return response.status;
        };

        await expect(upgradeAt("/_lunora/ws")).resolves.toBe(200);
        // Another upgrade path stays paused: the ticket was minted for the console.
        await expect(upgradeAt("/_lunora/rpc")).resolves.toBe(503);
        await expect(
            worker.fetch(new Request(`${ORIGIN}/_lunora/ws`, { headers: { Upgrade: "websocket" } }), {}, fakeContext).then((r) => r.status),
        ).resolves.toBe(503);
    });

    it("leaves the root token's live connection as it was", async () => {
        expect.assertions(5);

        const { namespace, seen } = fakeShards();
        const worker = createWorker({ adminToken: ROOT, functions: REGISTRY, shardDO: namespace });
        const minted = await mintTicket(worker, ROOT);

        await expect(verifyWsAdminToken(ROOT, minted.token)).resolves.toBe(true);
        await expect(verifyNamedWsAdminToken(ROOT, minted.token)).resolves.toBeUndefined();

        seen.length = 0;

        await expect(status(upgrade(worker, minted.token))).resolves.toBe(200);
        // A root socket carries no named token's signal: the shard reads it as root authority.
        expect(seen.find((request) => request.body === "")?.headers[ADMIN_SIGNAL_HEADER]).toBeUndefined();
        await expect(status(call(worker, MINT, undefined, { method: "POST" }))).resolves.toBe(403);
    });
});
