import { afterEach, describe, expect, it, vi } from "vitest";

import { recordAdminRequest, recordEject } from "../lunora/audit-log";
import { adminTarget, attachAdminToken, create, ejectTarget, releaseTarget } from "../lunora/deployments";
import { beginBackup, finish, heartbeat } from "../lunora/tenant-backups";
import { sealAccountToken } from "../src/cloudflare-accounts/store";
import type { AdminTokenOwner, StoredAdminToken } from "../src/deploy/admin-token";
import { adminTokenAad, resolveAdminToken, sealAdminToken, storedAdminTokenOf } from "../src/deploy/admin-token";
import { hashDeployKey } from "../src/deploy/keys";
import { createDeployPacer } from "../src/deploy/pacing";
import { createDeployRouter } from "../src/deploy/router";
import { deployDeps } from "../src/deploy/routes/deploy";
import type { QueueBatchLike } from "../src/fanout/platform-queue";
import { deliverQueueBatch } from "../src/fanout/platform-queue";
import { runTenantCrons } from "../src/fanout/tenant-crons";
import { tenantResourceName } from "../src/provision-contract";
import { decryptSecret } from "../src/secrets/crypto";
import type { DispatchNamespaceLike } from "../src/targets/cloudflare-wfp/dispatch";
import { registeredFleets } from "../src/targets/registry";
import type { Row } from "./_helpers/fake-ctx";
import { makeCtx } from "./_helpers/fake-ctx";
import type { StoredObject } from "./_helpers/fake-object-store";
import { fakeMultipart } from "./_helpers/fake-object-store";
import { memoryStore } from "./support/memory-store";

/**
 * A deployment's admin token is bound to its row: every path that unseals it
 * sends the plaintext to that row's own tenant, so a ciphertext sealed for any
 * other row must open on none of them. Each case sits next to a control that
 * shows the same path does send the row's own token.
 */

const KEY = "33".repeat(32);
const NOW = Date.UTC(2026, 11, 24, 12, 0, 0);
const OWN_TOKEN = "own-admin-token";
const FOREIGN_TOKEN = "other-row-admin-token";
const DEPLOY_KEY = "production:org_b|deploy-key-000000000000000000000000000000000000000000";
const OWN: AdminTokenOwner = { deploymentId: "dep_b", organizationId: "org_b" };
const OTHER_ORG_ROW: AdminTokenOwner = { deploymentId: "dep_a", organizationId: "org_a" };

type Fn = { handler: (ctx: unknown, args: Record<string, unknown>) => Promise<unknown> };

/** The functions the paths under test call, by their `module:name` reference. */
const HANDLERS: Record<string, unknown> = {
    "audit_log:recordAdminRequest": recordAdminRequest,
    "audit_log:recordEject": recordEject,
    "deployments:adminTarget": adminTarget,
    "deployments:ejectTarget": ejectTarget,
    "deployments:releaseTarget": releaseTarget,
    "tenant_backups:beginBackup": beginBackup,
    "tenant_backups:finish": finish,
    "tenant_backups:heartbeat": heartbeat,
};

const referenceOf = (reference: unknown): string => (reference as { __lunoraRef: string }).__lunoraRef;

/** The action context the edge runs with: each reference runs its real handler on the fake store. */
const bridge = (ctx: unknown) => {
    const run = async (reference: unknown, args: Record<string, unknown> = {}): Promise<unknown> => {
        const fn = HANDLERS[referenceOf(reference)] as Fn | undefined;

        if (!fn) {
            throw new Error(`bridge: no handler for ${referenceOf(reference)}`);
        }

        return fn.handler(ctx, args);
    };

    return { runAction: run, runMutation: run, runQuery: run };
};

const own = (): Promise<StoredAdminToken> => sealAdminToken(OWN_TOKEN, OWN, KEY);
/** A token sealed for another organization's deployment, copied onto `dep_b` together with its cipher version. */
const foreign = (): Promise<StoredAdminToken> => sealAdminToken(FOREIGN_TOKEN, OTHER_ORG_ROW, KEY);

/** `dep_b`: org B's live production release on alias `shop`, carrying `token`. */
const liveRow = (token: StoredAdminToken): Row => {
    return {
        _id: "dep_b",
        ...token,
        alias: "shop",
        createdAt: NOW - 1000,
        cronSpecs: ["* * * * *"],
        kind: "production",
        liveAt: NOW - 1000,
        organizationId: "org_b",
        projectId: "proj_b",
        resourceRef: "shop",
        scriptName: "shop",
        status: "live",
        target: "cloudflare-wfp",
        updatedAt: NOW - 1000,
        url: "https://shop.example",
    };
};

const world = async (token: StoredAdminToken): Promise<Record<string, Row[]>> => {
    return {
        aliasOwnership: [],
        auditLog: [],
        deployKeys: [{ _id: "dk_b", createdAt: 1, hashedKey: await hashDeployKey(DEPLOY_KEY), name: "ci", organizationId: "org_b", type: "production" }],
        deployments: [liveRow(token)],
        halts: [],
        members: [{ _id: "mem_b", organizationId: "org_b", role: "owner", userId: "usr_1" }],
        organizations: [{ _id: "org_b", name: "b" }],
        projects: [{ _id: "proj_b", name: "shop", organizationId: "org_b", slug: "shop" }],
        tenantBackups: [],
    };
};

/** Every bearer sent over `fetch`, as `url authorization`. */
const captureFetch = (): string[] => {
    const sent: string[] = [];

    vi.stubGlobal(
        "fetch",
        vi.fn<typeof fetch>((input, init) => {
            sent.push(`${input instanceof Request ? input.url : String(input)} ${new Headers(init?.headers).get("authorization") ?? ""}`);

            return Promise.resolve(new Response("{}\n", { status: 200 }));
        }),
    );

    return sent;
};

/** A dispatch namespace that records each request as `script path authorization`. */
const recordingDispatcher = (): { dispatcher: DispatchNamespaceLike; seen: string[] } => {
    const seen: string[] = [];

    return {
        dispatcher: {
            get: (scriptName) => {
                return {
                    fetch: async (request) => {
                        const path = new URL(request.url).pathname;

                        seen.push(`${scriptName} ${path} ${request.headers.get("authorization") ?? ""}`);

                        if (path === "/_lunora/queue") {
                            return Response.json({ retry: [] });
                        }

                        return new Response(path.endsWith("/export") ? "{}\n" : "ok");
                    },
                };
            },
        },
        seen,
    };
};

const memoryBucket = () => {
    const objects = new Map<string, StoredObject>();
    const { createMultipartUpload } = fakeMultipart(objects);

    return {
        createMultipartUpload,
        delete: async (keys: string | string[]) => {
            for (const key of [keys].flat()) {
                objects.delete(key);
            }
        },
        get: async (key: string) => {
            const value = objects.get(key)?.body;

            return value ? { body: new Blob([value]).stream(), size: value.byteLength } : null;
        },
    };
};

const eject = async (token: StoredAdminToken): Promise<string[]> => {
    const { ctx } = makeCtx(await world(token), { now: NOW, userId: null });
    const sent = captureFetch();

    await createDeployRouter()
        .fetch(
            new Request("https://lunora.cloud/v1/eject", {
                body: JSON.stringify({ deploymentId: "dep_b" }),
                headers: { authorization: `Bearer ${DEPLOY_KEY}`, "cf-connecting-ip": "203.0.113.9", "content-type": "application/json" },
                method: "POST",
            }),
            { __lunoraCtx: bridge(ctx), SECRET_ENCRYPTION_KEY: KEY },
        )
        .catch(() => undefined);

    return sent;
};

const adminRead = async (token: StoredAdminToken): Promise<string[]> => {
    const { ctx } = makeCtx(await world(token), { now: NOW });
    const sent = captureFetch();

    await createDeployRouter().fetch(
        new Request("https://lunora.cloud/v1/admin", {
            body: JSON.stringify({ deploymentId: "dep_b", method: "GET", organizationId: "org_b", path: "functions" }),
            headers: { "cf-connecting-ip": "198.51.100.8", "content-type": "application/json" },
            method: "POST",
        }),
        { __lunoraCtx: bridge(ctx), SECRET_ENCRYPTION_KEY: KEY },
    );

    return sent;
};

const backupNow = async (token: StoredAdminToken): Promise<string[]> => {
    const { ctx } = makeCtx(await world(token), { now: NOW });
    const { dispatcher, seen } = recordingDispatcher();

    await createDeployRouter().fetch(
        new Request("https://lunora.cloud/v1/backups", {
            body: JSON.stringify({ organizationId: "org_b", projectId: "proj_b" }),
            headers: { "cf-connecting-ip": "198.51.100.21", "content-type": "application/json" },
            method: "POST",
        }),
        { __lunoraCtx: bridge(ctx), DISPATCHER: dispatcher, SECRET_ENCRYPTION_KEY: KEY, TENANT_BACKUPS: memoryBucket() },
    );

    return seen;
};

const fleetsOver = (dispatcher: DispatchNamespaceLike) => registeredFleets({ DISPATCHER: dispatcher }, { fanout: "dispatcher" });

const cronTick = async (token: StoredAdminToken, others: Row[] = []): Promise<string[]> => {
    const { dispatcher, seen } = recordingDispatcher();

    await runTenantCrons({
        fleets: fleetsOver(dispatcher).flatMap(({ dispatch, id }) => (dispatch ? [{ dispatch, target: id }] : [])),
        live: [...others, liveRow(token)] as never,
        now: new Date(NOW),
        secretEncryptionKey: KEY,
        store: memoryStore({ organizations: [{ _id: "org_b", plan: "free" }] }),
    });

    return seen;
};

const queueBatch = async (token: StoredAdminToken): Promise<string[]> => {
    const { dispatcher, seen } = recordingDispatcher();
    const batch: QueueBatchLike = {
        messages: [{ ack: () => undefined, body: { hello: "world" }, id: "m1", retry: () => undefined }],
        queue: tenantResourceName("shop", { binding: "JOBS", type: "queue_producer" }),
    };

    await deliverQueueBatch(batch, {
        dispatches: new Map(fleetsOver(dispatcher).flatMap((fleet) => (fleet.dispatch ? [[fleet.id, fleet.dispatch] as const] : []))),
        live: [liveRow(token) as never],
        now: NOW,
        secretEncryptionKey: KEY,
        store: memoryStore({ organizations: [{ _id: "org_b", plan: "free" }] }),
    });

    return seen;
};

/** The rollback path's unseal: the admin token a re-provision of `dep_b` would set on the Worker. */
const rollbackToken = async (token: StoredAdminToken): Promise<string> => {
    const { ctx } = makeCtx({ ...(await world(token)), deployments: [{ ...liveRow(token), status: "superseded" }] }, { now: NOW, userId: null });
    const deps = deployDeps(bridge(ctx) as never, { RELEASES: {} as never, SECRET_ENCRYPTION_KEY: KEY }, createDeployPacer());

    if (!deps) {
        throw new Error("deployDeps answered nothing with a RELEASES bucket");
    }

    const target = await deps.backend.releaseTarget({ deploymentId: "dep_b", key: DEPLOY_KEY, organizationId: "org_b" });

    return target.adminToken;
};

describe("admin tokens open only on the row they were sealed for", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("eject sends the row's own token", async () => {
        await expect(eject(await own())).resolves.toStrictEqual([`https://shop.example/_lunora/admin/export Bearer ${OWN_TOKEN}`]);
    });

    it("eject sends nothing for a token sealed for another row", async () => {
        await expect(eject(await foreign())).resolves.toStrictEqual([]);
    });

    it("the studio admin proxy sends the row's own token", async () => {
        await expect(adminRead(await own())).resolves.toStrictEqual([`https://shop.example/_lunora/admin/functions Bearer ${OWN_TOKEN}`]);
    });

    it("the studio admin proxy sends nothing for a token sealed for another row", async () => {
        await expect(adminRead(await foreign())).resolves.toStrictEqual([]);
    });

    it("a tenant backup sends the row's own token", async () => {
        await expect(backupNow(await own())).resolves.toStrictEqual([`shop /_lunora/admin/export Bearer ${OWN_TOKEN}`]);
    });

    it("a tenant backup sends nothing for a token sealed for another row", async () => {
        await expect(backupNow(await foreign())).resolves.toStrictEqual([]);
    });

    it("the cron fan-out sends the row's own token", async () => {
        await expect(cronTick(await own())).resolves.toStrictEqual([`shop /_lunora/scheduled Bearer ${OWN_TOKEN}`]);
    });

    it("the cron fan-out sends nothing for a token sealed for another row", async () => {
        await expect(cronTick(await foreign())).resolves.toStrictEqual([]);
    });

    it("the cron fan-out still ticks every other tenant past a row whose token does not open, and names the skipped one", async () => {
        const unreadable = { ...liveRow(await foreign()), _id: "dep_c", alias: "other", resourceRef: "other", scriptName: "other" };
        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

        await expect(cronTick(await own(), [unreadable])).resolves.toStrictEqual([`shop /_lunora/scheduled Bearer ${OWN_TOKEN}`]);
        expect(warn.mock.calls.map(([line]) => String(line))).toStrictEqual([
            "[cron] crons skipped: the admin token of other does not open with this cell's key",
        ]);
    });

    it("the cron fan-out sends nothing for a Cloudflare-account token stamped as a bound admin token", async () => {
        const sealed = await sealAccountToken(KEY, { accountId: "a".repeat(32), organizationId: "org_b" }, "cloudflare-api-token");

        await expect(cronTick({ adminTokenCiphertext: sealed.ciphertext, adminTokenCipherVersion: 2, adminTokenIv: sealed.iv })).resolves.toStrictEqual([]);
    });

    it("the queue consumer sends the row's own token", async () => {
        await expect(queueBatch(await own())).resolves.toStrictEqual([`shop /_lunora/queue Bearer ${OWN_TOKEN}`]);
    });

    it("the queue consumer sends nothing for a token sealed for another row", async () => {
        await expect(queueBatch(await foreign())).resolves.toStrictEqual([]);
    });

    it("a rollback re-provisions with the row's own token", async () => {
        await expect(rollbackToken(await own())).resolves.toBe(OWN_TOKEN);
    });

    it("a rollback refuses a token sealed for another row", async () => {
        await expect(rollbackToken(await foreign())).rejects.toThrow("no usable admin token");
    });
});

describe("deployments.create", () => {
    it("stores no admin token from its arguments", async () => {
        const { ctx, ops } = makeCtx({ ...(await world(await own())), deployments: [] }, { now: NOW, userId: null });
        const copied = await foreign();

        await (create as unknown as Fn).handler(ctx, {
            ...copied,
            adminToken: "chosen-by-caller",
            deployKey: DEPLOY_KEY,
            kind: "production",
            organizationId: "org_b",
            projectId: "proj_b",
            scriptName: "shop",
        });

        const insert = ops.find((op) => op.kind === "insert" && op.table === "deployments");

        expect(insert).toBeDefined();
        expect(insert?.kind === "insert" ? Object.keys(insert.document).filter((field) => field.startsWith("adminToken")) : undefined).toStrictEqual([]);
    });
});

describe("deployments.attachAdminToken", () => {
    const queued = (fields: Row = {}): Row => {
        return { ...liveRow({}), status: "queued", ...fields };
    };

    const attach = async (row: Row, args: Record<string, unknown>) => {
        const fake = makeCtx({ ...(await world({})), deployments: [row] }, { now: NOW });

        await (attachAdminToken as unknown as Fn).handler(fake.ctx, { deployKey: DEPLOY_KEY, id: "dep_b", organizationId: "org_b", ...args });

        return fake.ops.filter((op) => op.kind === "patch");
    };

    it("stores a sealed token on its queued row, stamped with its cipher version", async () => {
        const sealed = await own();

        await expect(attach(queued(), { ...sealed })).resolves.toStrictEqual([
            {
                id: "dep_b",
                kind: "patch",
                patch: { adminTokenCiphertext: sealed.adminTokenCiphertext, adminTokenCipherVersion: 2, adminTokenIv: sealed.adminTokenIv },
            },
        ]);
    });

    it("refuses a sealed token that does not say it is bound", async () => {
        const sealed = await own();

        await expect(attach(queued(), { adminTokenCiphertext: sealed.adminTokenCiphertext, adminTokenIv: sealed.adminTokenIv })).rejects.toMatchObject({
            code: "BAD_REQUEST",
        });
    });

    it("refuses a deploy key of another organization", async () => {
        await expect(
            attach(queued(), { ...(await own()), deployKey: "production:org_a|deploy-key-000000000000000000000000000000000000000000" }),
        ).rejects.toThrow(Error);
    });

    it("refuses to replace a token already set", async () => {
        const sealed = await own();

        await expect(attach(queued({ ...sealed }), { adminTokenCiphertext: "other", adminTokenIv: "iv" })).rejects.toMatchObject({ code: "CONFLICT" });
    });

    it("refuses a row that is no longer queued", async () => {
        await expect(attach(queued({ status: "live" }), { adminToken: "dev-token" })).rejects.toMatchObject({ code: "CONFLICT" });
    });

    it("refuses a row of another organization", async () => {
        await expect(attach(queued({ organizationId: "org_a" }), { adminToken: "dev-token" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    });
});

describe("the deploy edge's createDeployment", () => {
    it("stores the minted token through the real create and attach, over the deploy key, sealed for the new row", async () => {
        const tables = { ...(await world({})), deployments: [] as Row[] };
        const { ctx, ops } = makeCtx(tables, { now: NOW, userId: null });
        const handlers: Record<string, unknown> = { "deployments:attachAdminToken": attachAdminToken, "deployments:create": create };
        const run = async (reference: unknown, args: Record<string, unknown> = {}): Promise<unknown> => {
            const fn = handlers[referenceOf(reference)] as Fn | undefined;

            if (!fn) {
                throw new Error(`no handler for ${referenceOf(reference)}`);
            }

            const result = await fn.handler(ctx, args);
            const insert = ops.find((op) => op.kind === "insert" && op.table === "deployments");

            // The double records an insert without keeping it; the attach that follows reads the row back.
            if (referenceOf(reference) === "deployments:create" && insert?.kind === "insert") {
                tables.deployments.push({ ...insert.document, _id: (result as { deploymentId: string }).deploymentId });
            }

            return result;
        };
        const deps = deployDeps(
            { runAction: run, runMutation: run, runQuery: run } as never,
            { RELEASES: {} as never, SECRET_ENCRYPTION_KEY: KEY },
            createDeployPacer(),
        );

        const created = await deps?.backend.createDeployment({
            adminToken: "minted",
            expectedPlacement: { target: "cloudflare-wfp" },
            key: DEPLOY_KEY,
            kind: "production",
            organizationId: "org_b",
            projectId: "proj_b",
            runtime: "lunora",
            scriptName: "shop",
            statefulClasses: [],
        });
        const attached = ops.find((op) => op.kind === "patch" && op.id === created?.deploymentId);
        const stored = { _id: created?.deploymentId ?? "", organizationId: "org_b", ...(attached?.kind === "patch" ? attached.patch : {}) };

        expect(stored).toMatchObject({ adminTokenCipherVersion: 2 });
        await expect(resolveAdminToken(storedAdminTokenOf(stored), KEY)).resolves.toBe("minted");
    });

    it.each([
        ["the attach is refused", KEY, "attach refused"],
        ["the master key is malformed, so the seal throws", "zz", "SECRET_ENCRYPTION_KEY"],
    ])("fails the new row when %s, rather than leaving it queued without a token", async (_case, masterKey, message) => {
        const calls: { args: Record<string, unknown>; ref: string }[] = [];
        const runMutation = vi.fn<(reference: unknown, args?: Record<string, unknown>) => Promise<unknown>>((reference, args = {}) => {
            const ref = referenceOf(reference);

            calls.push({ args, ref });

            if (ref === "deployments:attachAdminToken") {
                return Promise.reject(new Error("attach refused"));
            }

            return Promise.resolve(ref === "deployments:create" ? { deploymentId: "dep_new", version: 1 } : undefined);
        });
        const deps = deployDeps(
            { runAction: vi.fn<() => Promise<never>>(), runMutation, runQuery: vi.fn<() => Promise<never>>() } as never,
            { RELEASES: {} as never, SECRET_ENCRYPTION_KEY: masterKey },
            createDeployPacer(),
        );

        await expect(
            deps?.backend.createDeployment({
                adminToken: "minted",
                expectedPlacement: { target: "cloudflare-wfp" },
                key: DEPLOY_KEY,
                kind: "production",
                organizationId: "org_b",
                projectId: "proj_b",
                runtime: "lunora",
                scriptName: "shop",
                statefulClasses: [],
            }),
        ).rejects.toThrow(message);
        expect(calls.at(-1)).toStrictEqual({ args: { deployKey: DEPLOY_KEY, id: "dep_new", status: "failed" }, ref: "deployments:updateStatus" });
    });

    it("records the row without a token, then attaches one sealed for that row", async () => {
        const calls: { args: Record<string, unknown>; ref: string }[] = [];
        const runMutation = vi.fn<(reference: unknown, args?: Record<string, unknown>) => Promise<unknown>>((reference, args = {}) => {
            calls.push({ args, ref: referenceOf(reference) });

            return Promise.resolve(calls.length === 1 ? { deploymentId: "dep_new", version: 1 } : undefined);
        });
        const deps = deployDeps(
            { runAction: vi.fn<() => Promise<never>>(), runMutation, runQuery: vi.fn<() => Promise<never>>() } as never,
            { RELEASES: {} as never, SECRET_ENCRYPTION_KEY: KEY },
            createDeployPacer(),
        );

        await deps?.backend.createDeployment({
            adminToken: "minted",
            expectedPlacement: { target: "cloudflare-wfp" },
            key: DEPLOY_KEY,
            kind: "production",
            organizationId: "org_b",
            projectId: "proj_b",
            runtime: "lunora",
            scriptName: "shop",
            statefulClasses: [],
        });

        expect(calls.map((call) => call.ref)).toStrictEqual(["deployments:create", "deployments:attachAdminToken"]);
        expect(Object.keys(calls[0]?.args ?? {}).filter((field) => field.startsWith("adminToken"))).toStrictEqual([]);

        const attached = calls[1]?.args as { adminTokenCiphertext: string; adminTokenIv: string; id: string };
        const sealed = { ciphertext: attached.adminTokenCiphertext, iv: attached.adminTokenIv };

        expect(attached.id).toBe("dep_new");
        await expect(decryptSecret(KEY, sealed, adminTokenAad({ deploymentId: "dep_new", organizationId: "org_b" }))).resolves.toBe("minted");
        await expect(
            resolveAdminToken({ ...attached, adminTokenCipherVersion: 2, deploymentId: "dep_other", organizationId: "org_b" }, KEY),
        ).resolves.toBeUndefined();
    });
});
