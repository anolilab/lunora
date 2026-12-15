import { decodeWire, encodeWire } from "@lunora/wire";
import { describe, expect, it } from "vitest";

import { definePolicies, definePolicy, initLunora, rls } from "../../server/src/index";
import type { ExecutionContextLike, WorkerOptions } from "../src/create-worker";
import { createWorker } from "../src/create-worker";
import type { ShardNamespaceLike } from "../src/resolve-shard";

const fakeContext: ExecutionContextLike = {
    passThroughOnException: () => undefined,
    waitUntil: () => undefined,
};

const shardCalls: Request[] = [];

const recordingNamespace: ShardNamespaceLike = {
    get: () => {
        return {
            fetch: async (request: Request) => {
                shardCalls.push(request);

                return new Response("not used", { status: 200 });
            },
        };
    },
    idFromName: (name) => {
        return { __name: name };
    },
};

const ADMIN_TOKEN = "explain-admin-bearer";

const explainRequest = (args: Record<string, unknown>, token: string): Request =>
    new Request("https://app.example/_lunora/rpc", {
        body: JSON.stringify({ args, functionPath: "__lunora_admin__:explainAccess" }),
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        method: "POST",
    });

const builders = initLunora.dataModel<unknown>().create();

type Chain = { mutation: (handler: () => unknown) => unknown; query: (handler: () => unknown) => unknown; use: (middleware: unknown) => Chain };

const ownerRead = definePolicy({
    on: "read",
    table: "docs",
    when: ({ auth }) => {
        return { ownerId: auth.userId };
    },
});
const adminUpdate = definePolicy({
    on: "update",
    table: "docs",
    when: ({ auth }) => auth.roles.includes("admin"),
});
// Reads the caller off the procedure context rather than the policy's own auth.
const ctxOwnerRead = definePolicy({
    on: "read",
    table: "notes",
    when: ({ ctx }) => {
        return { ownerId: (ctx as { auth: { userId: string | null } }).auth.userId };
    },
});
const bigEnough = definePolicy({ on: "insert", table: "docs", when: ({ row }) => typeof row?.["size"] === "bigint" });

const functions = {
    "docs:bare": (builders.query as unknown as Chain).query(() => null),
    "docs:create": (builders.mutation as unknown as Chain).use(rls(definePolicies([bigEnough]))).mutation(() => null),
    "docs:list": (builders.query as unknown as Chain).use(rls(definePolicies([ownerRead]))).query(() => null),
    "docs:mine": (builders.query as unknown as Chain).use(rls(definePolicies([ctxOwnerRead]))).query(() => null),
    "docs:update": (builders.mutation as unknown as Chain).use(rls(definePolicies([adminUpdate]))).mutation(() => null),
} as unknown as WorkerOptions["functions"];

const explain = async (
    args: Record<string, unknown>,
    options: Partial<WorkerOptions> = {},
    token = ADMIN_TOKEN,
): Promise<{ body: unknown; status: number }> => {
    const worker = createWorker({ adminToken: ADMIN_TOKEN, functions, shardDO: recordingNamespace, ...options });
    const response = await worker.fetch(explainRequest(args, token), {}, fakeContext);
    const body: { result?: unknown } = await response.json();

    return { body: response.ok ? decodeWire(body.result) : body, status: response.status };
};

describe("createWorker — __lunora_admin__:explainAccess", () => {
    it("explains a read through the procedure's rls() step for the named caller, at the worker", async () => {
        expect.assertions(3);

        shardCalls.length = 0;

        const { body, status } = await explain({ functionPath: "docs:list", operation: "read", table: "docs", userId: "ada" });

        expect(status).toBe(200);
        expect(body).toMatchObject({ allowed: false, decision: "filter", filter: { ownerId: "ada" } });
        expect(shardCalls).toHaveLength(0);
    });

    it("reads the caller's roles off the identity claims", async () => {
        expect.assertions(2);

        const asAdmin = await explain({
            functionPath: "docs:update",
            identity: { roles: ["admin"] },
            nextRow: {},
            operation: "update",
            row: {},
            table: "docs",
            userId: "ada",
        });
        const asAnonymous = await explain({ functionPath: "docs:update", nextRow: {}, operation: "update", row: {}, table: "docs" });

        expect(asAdmin.body).toMatchObject({ decision: "allow" });
        expect(asAnonymous.body).toMatchObject({ decision: "deny" });
    });

    it("refuses identity claims without a userId instead of granting their roles to the anonymous caller", async () => {
        expect.assertions(2);

        const omitted = await explain({
            functionPath: "docs:update",
            identity: { roles: ["admin"] },
            nextRow: {},
            operation: "update",
            row: {},
            table: "docs",
        });
        const empty = await explain({
            functionPath: "docs:update",
            identity: { roles: ["admin"] },
            nextRow: {},
            operation: "update",
            row: {},
            table: "docs",
            userId: "",
        });

        expect(omitted.status).toBe(400);
        expect(empty.status).toBe(400);
    });

    it("gives a policy that reads ctx.auth the named caller", async () => {
        expect.assertions(3);

        const named = await explain({ functionPath: "docs:mine", operation: "read", table: "notes", userId: "ada" });
        const anonymous = await explain({ functionPath: "docs:mine", operation: "read", table: "notes" });

        expect(named.status).toBe(200);
        expect(named.body).toMatchObject({ decision: "filter", filter: { ownerId: "ada" } });
        expect(anonymous.status).toBe(200);
    });

    it("answers arguments that are not valid wire values as a bad request", async () => {
        expect.assertions(1);

        const { status } = await explain({
            functionPath: "docs:create",
            operation: "insert",
            row: { size: ["$lunora.wire$", "bigint", "9".repeat(5000)] },
            table: "docs",
        });

        expect(status).toBe(400);
    });

    it("decodes wire-encoded row values before the policies see them", async () => {
        expect.assertions(1);

        const { body } = await explain({
            functionPath: "docs:create",
            operation: "insert",
            row: encodeWire({ size: 5n }),
            table: "docs",
        });

        expect(body).toMatchObject({ decision: "allow" });
    });

    it("refuses a caller without the admin bearer", async () => {
        expect.assertions(1);

        const { status } = await explain({ functionPath: "docs:list", operation: "read", table: "docs" }, {}, "wrong");

        expect(status).toBe(403);
    });

    it("answers a procedure with no rls() step and an unknown one as errors, not as an allow", async () => {
        expect.assertions(2);

        const bare = await explain({ functionPath: "docs:bare", operation: "read", table: "docs" });
        const unknown = await explain({ functionPath: "docs:nope", operation: "read", table: "docs" });

        expect(bare.status).toBe(400);
        expect(unknown.status).toBe(404);
    });

    it("rejects an operation RLS has no policies for", async () => {
        expect.assertions(1);

        const { status } = await explain({ functionPath: "docs:list", operation: "count", table: "docs" });

        expect(status).toBe(400);
    });

    it("answers a write without the rows a request has as a bad request", async () => {
        expect.assertions(3);

        const insert = await explain({ functionPath: "docs:create", operation: "insert", table: "docs" });
        const update = await explain({ functionPath: "docs:update", operation: "update", row: {}, table: "docs", userId: "ada" });
        const remove = await explain({ functionPath: "docs:update", operation: "delete", table: "docs" });

        expect(insert).toMatchObject({ body: { error: { message: expect.stringMatching(/`row` is required for insert/u) } }, status: 400 });
        expect(update).toMatchObject({ body: { error: { message: expect.stringMatching(/`nextRow` is required for update/u) } }, status: 400 });
        expect(remove.status).toBe(400);
    });

    it('denies a read of a table codegen lists as .rls("required")-protected when no step has a read policy for it', async () => {
        expect.assertions(2);

        const args = { functionPath: "docs:create", operation: "read", table: "docs", userId: "ada" };
        const protectedTable = await explain(args, { rlsProtectedTables: ["docs"] });
        const unlisted = await explain(args, { rlsProtectedTables: ["notes"] });

        expect(protectedTable.body).toMatchObject({ decision: "deny", reason: expect.stringMatching(/requires RLS/u), steps: [] });
        expect(unlisted.body).toMatchObject({ decision: "allow" });
    });

    it("loads a lazy registry's stub before reading its policies", async () => {
        expect.assertions(1);

        const stubs = { "docs:list": { kind: "query" } } as unknown as WorkerOptions["functions"];
        const { body } = await explain(
            { functionPath: "docs:list", operation: "read", table: "docs", userId: "ada" },
            { functions: stubs, loadFunction: async (path) => functions?.[path] },
        );

        expect(body).toMatchObject({ decision: "filter" });
    });
});
