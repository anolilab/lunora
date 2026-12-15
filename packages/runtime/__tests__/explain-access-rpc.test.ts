import { decodeWire, encodeWire } from "@lunora/wire";
import { describe, expect, it } from "vitest";

import { definePolicies, definePolicy, initLunora, mask, rls } from "../../server/src/index";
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
// Reads a claim named like the caller id, which a request never carries as a claim.
const claimOwnerRead = definePolicy({
    on: "read",
    table: "notes",
    when: ({ auth }) => {
        return { ownerId: auth.identity?.["userId"] ?? auth.userId, withClaims: auth.identity !== null };
    },
});
const ownUpdate = definePolicy({ on: "update", table: "docs", when: ({ row }) => row?.["ownerId"] === "ada" });
const stringSinceRead = definePolicy({ on: "read", table: "docs", when: ({ auth }) => typeof auth.identity?.["since"] === "string" });

const byAuthorRead = definePolicy({
    on: "read",
    table: "docs",
    when: () => {
        return { author: { is: { name: "ada" } } };
    },
});

const functions = {
    "docs:bare": (builders.query as unknown as Chain).query(() => null),
    "docs:by-author": (builders.query as unknown as Chain).use(rls(definePolicies([byAuthorRead]))).query(() => null),
    "docs:claimed": (builders.query as unknown as Chain).use(rls(definePolicies([claimOwnerRead]))).query(() => null),
    "docs:since": (builders.query as unknown as Chain).use(rls(definePolicies([stringSinceRead]))).query(() => null),
    "docs:own": (builders.mutation as unknown as Chain).use(rls(definePolicies([ownUpdate]))).mutation(() => null),
    "docs:own-masked": (builders.mutation as unknown as Chain)
        .use(rls(definePolicies([ownerRead, ownUpdate])))
        .use(mask({ notes: { body: "redact" } } as never))
        .use(rls(definePolicies([ownUpdate])))
        .mutation(() => null),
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

    it("hands policies the claims as a request forwards them, as JSON", async () => {
        expect.assertions(2);

        const dated = await explain({
            functionPath: "docs:since",
            identity: encodeWire({ since: new Date(0) }),
            operation: "read",
            table: "docs",
            userId: "ada",
        });
        const big = await explain({ functionPath: "docs:since", identity: encodeWire({ since: 5n }), operation: "read", table: "docs", userId: "ada" });

        expect(dated.body).toMatchObject({ decision: "allow" });
        expect(big.status).toBe(400);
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

    it("hands the protected tables on, so a relation filter into one no step covers is refused", async () => {
        expect.assertions(2);

        const args = { functionPath: "docs:by-author", operation: "read", table: "docs", userId: "ada" };
        const refused = await explain(args, { rlsProtectedTables: ["authors"] });
        const unprotected = await explain(args);

        expect(refused).toMatchObject({ body: { error: { message: expect.stringMatching(/crosses a relation/u) } }, status: 400 });
        expect(unprotected.body).toMatchObject({ decision: "filter" });
    });

    it("gives policies the top-level userId as the only caller id, and an empty claim bag as null", async () => {
        expect.assertions(2);

        const conflicting = await explain({ functionPath: "docs:claimed", identity: { userId: "mallory" }, operation: "read", table: "notes", userId: "ada" });
        const empty = await explain({ functionPath: "docs:claimed", identity: {}, operation: "read", table: "notes", userId: "ada" });

        expect(conflicting.body).toMatchObject({ filter: { ownerId: "ada", withClaims: false } });
        expect(empty.body).toMatchObject({ filter: { ownerId: "ada", withClaims: false } });
    });

    it("gives policies an empty claims object for claims that are all undefined, as the shard gets one", async () => {
        expect.assertions(1);

        const undefinedClaim = await explain({
            functionPath: "docs:claimed",
            // A tagged undefined, which the decoder keeps as a key holding undefined.
            identity: { optional: ["$lunora.wire$", "undefined"] },
            operation: "read",
            table: "notes",
            userId: "ada",
        });

        expect(undefinedClaim.body).toMatchObject({ filter: { ownerId: "ada", withClaims: true } });
    });

    it("refuses a caller whose identity fails the app's defineIdentity contract", async () => {
        expect.assertions(3);

        const contract = (onInvalid: "anonymous" | "reject") => {
            return {
                onInvalid,
                validate: (identity: Record<string, unknown>) =>
                    typeof identity["tenantId"] === "string" ? ({ ok: true } as const) : ({ error: "tenantId is required", ok: false } as const),
            };
        };
        const args = { functionPath: "docs:list", operation: "read", table: "docs", userId: "ada" };
        const downgraded = await explain(args, { identity: contract("anonymous") });
        const rejected = await explain(args, { identity: contract("reject") });
        const valid = await explain({ ...args, identity: { tenantId: "t1" } }, { identity: contract("reject") });

        expect(downgraded).toMatchObject({ body: { error: { message: expect.stringMatching(/tenantId is required.*anonymous caller/u) } }, status: 400 });
        expect(rejected).toMatchObject({ body: { error: { message: expect.stringMatching(/refused \(401\)/u) } }, status: 400 });
        expect(valid.status).toBe(200);
    });

    it("checks the contract against the claims as decoded, then hands policies their JSON form", async () => {
        expect.assertions(2);

        const stringSince = {
            onInvalid: "reject" as const,
            validate: (identity: Record<string, unknown>) =>
                typeof identity["since"] === "string" ? ({ ok: true } as const) : ({ error: "since must be a string", ok: false } as const),
        };
        const dateSince = {
            onInvalid: "reject" as const,
            validate: (identity: Record<string, unknown>) =>
                identity["since"] instanceof Date ? ({ ok: true } as const) : ({ error: "since must be a Date", ok: false } as const),
        };
        const args = { functionPath: "docs:since", identity: encodeWire({ since: new Date(0) }), operation: "read", table: "docs", userId: "ada" };

        await expect(explain(args, { identity: stringSince })).resolves.toMatchObject({
            body: { error: { message: expect.stringMatching(/since must be a string/u) } },
            status: 400,
        });
        await expect(explain(args, { identity: dateSince })).resolves.toMatchObject({ body: { decision: "allow" }, status: 200 });
    });

    it("refuses a table the schema does not have, and checks none when the worker has no table list", async () => {
        expect.assertions(3);

        const args = { functionPath: "docs:list", operation: "read", userId: "ada" };
        const listSchemaTables = () => ["docs"];

        const misspelled = await explain({ ...args, table: "dcos" }, { listSchemaTables });
        const known = await explain({ ...args, table: "docs" }, { listSchemaTables });
        const unchecked = await explain({ ...args, table: "dcos" });

        expect(misspelled).toMatchObject({ body: { error: { code: "UNKNOWN_TABLE" } }, status: 404 });
        expect(known.status).toBe(200);
        expect(unchecked.status).toBe(200);
    });

    it("answers an inherited registry key as an unregistered function, eager and lazy", async () => {
        expect.assertions(2);

        const args = { functionPath: "constructor", operation: "read", table: "docs" };
        const stubs = { "docs:list": { kind: "query" } } as unknown as WorkerOptions["functions"];

        const eager = await explain(args);
        const lazy = await explain(args, { functions: stubs, loadFunction: async (path) => functions?.[path] });

        expect(eager.status).toBe(404);
        expect(lazy.status).toBe(404);
    });

    it("explains a restore on the current row alone, as ctx.db.restore checks it", async () => {
        expect.assertions(2);

        const restore = { functionPath: "docs:own", operation: "restore", row: { ownerId: "ada" }, table: "docs", userId: "ada" };

        await expect(explain(restore)).resolves.toMatchObject({ body: { decision: "allow" }, status: 200 });
        // A restore takes no post-image check, so a post-image the update policy refuses changes nothing.
        await expect(explain({ ...restore, nextRow: { ownerId: "bob" } })).resolves.toMatchObject({ body: { decision: "allow" }, status: 200 });
    });

    it("tells the explainer a restore is one, as its soft-deleted row changes what a lookup finds", async () => {
        expect.assertions(2);

        const { body, status } = await explain({
            functionPath: "docs:own-masked",
            operation: "restore",
            row: { ownerId: "ada" },
            table: "docs",
            userId: "ada",
        });

        expect(status).toBe(400);
        expect(JSON.stringify(body)).toMatch(/cannot explain the restore/u);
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
