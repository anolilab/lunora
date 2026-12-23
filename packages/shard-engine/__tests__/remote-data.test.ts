import { decodeWire, encodeWire } from "@lunora/wire";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { REMOTE_DATA_ENVIRONMENT_VAR, REMOTE_DATA_KEY_VAR, REMOTE_DATA_PROXY_VAR, REMOTE_DATA_WRITES_VAR } from "../../../shared/remote-data-env";
import type { ExportRow } from "../src/admin-export-import";
import type { SqlExec } from "../src/ctx-db";
import type { CdcChange } from "../src/ctx-db-cdc";
import { ADMIN_FUNCTIONS } from "../src/introspect";
import {
    createRemoteDataLink,
    createRemoteDataTransport,
    readRemoteDataConfig,
    remoteDataReadOnlyError,
    remoteDataUnavailableError,
    remoteDataVerdict,
} from "../src/remote-data";
import type { ReplicaFollowerHost, ReplicaOwnerHost } from "../src/replica";
import { serveReplicaFrame } from "../src/replica";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * `lunora dev --remote-data` (plan 798): the deployed owner answers follow frames over the admin plane, and a local
 * owner-role shard follows it through the session proxy. The owner here is the real frame server over a scripted
 * changelog; the "proxy" is a fetch double that does what the CLI proxy and the deployed admin op do together:
 * check the key, serve the frame, and hand back the wire-encoded result.
 */

const PROXY = "http://127.0.0.1:4100/frame";

interface Owner {
    changes: CdcChange[];
    epoch: string | undefined;
    host: ReplicaOwnerHost;
    name: string;
    snapshot: ExportRow[];
}

const createOwner = (): Owner => {
    const owner = { changes: [], epoch: "epoch-1", name: "tenant-7", snapshot: [] } as unknown as Owner;

    owner.host = {
        doName: () => owner.name,
        // No LUNORA_RELAY_SECRET: the admin gate, not the sibling HMAC, authenticates this channel.
        env: () => {
            return {};
        },
        exportRows: async () => owner.snapshot,
        ownerCursor: () => owner.changes.at(-1)?.seq ?? 0,
        ownerEpoch: () => owner.epoch,
        ownerFloor: () => undefined,
        readChanges: (sinceSeq: number, limit: number) => {
            const page = owner.changes.filter((entry) => entry.seq > sinceSeq).slice(0, limit);

            return { changes: page, cursor: page.at(-1)?.seq ?? sinceSeq };
        },
        rowCount: () => owner.snapshot.length,
        shardBinding: () => "SHARD",
        shardJurisdiction: () => undefined,
        sql: () => ({}) as SqlExec,
    };

    return owner;
};

const change = (seq: number, id: string): CdcChange => {
    return { doc: { _id: id, title: `row-${String(seq)}` }, id, op: "insert", seq, table: "posts", ts: seq };
};

describe("serveReplicaFrame (the deployed side)", () => {
    it("serves a bootstrap without the sibling secret, cursor first", async () => {
        expect.assertions(1);

        const owner = createOwner();

        owner.changes = [change(1, "a"), change(2, "b")];
        owner.snapshot = [{ doc: { _id: "a" }, table: "posts" }];

        await expect(serveReplicaFrame(owner.host, { type: "replica_bootstrap" })).resolves.toStrictEqual({
            body: { cursor: 2, epoch: "epoch-1", rows: [{ doc: { _id: "a" }, table: "posts" }] },
        });
    });

    it("serves a pull page past the caller's cursor", async () => {
        expect.assertions(1);

        const owner = createOwner();

        owner.changes = [change(1, "a"), change(2, "b")];

        await expect(serveReplicaFrame(owner.host, { sinceSeq: 1, type: "replica_pull" })).resolves.toStrictEqual({
            body: { changes: [change(2, "b")], cursor: 2, epoch: "epoch-1" },
        });
    });

    it("refuses a deployment without a changelog and says which refusal it is", async () => {
        expect.assertions(1);

        const owner = createOwner();

        owner.epoch = undefined;

        await expect(serveReplicaFrame(owner.host, { type: "replica_bootstrap" })).resolves.toStrictEqual({
            reason: "no-changelog",
            refused: "shard has no changelog to replicate",
            status: 409,
        });
    });

    it("refuses to serve from a region replica", async () => {
        expect.assertions(1);

        const owner = createOwner();

        owner.name = "tenant-7::replica::weur";

        await expect(serveReplicaFrame(owner.host, { type: "replica_bootstrap" })).resolves.toMatchObject({ reason: "replica", status: 409 });
    });

    it("refuses anything that is not a follow frame", async () => {
        expect.assertions(2);

        const owner = createOwner();

        await expect(serveReplicaFrame(owner.host, { type: "applyCdc" })).resolves.toStrictEqual({ refused: "unknown replica frame", status: 400 });
        await expect(serveReplicaFrame(owner.host, "replica_bootstrap")).resolves.toStrictEqual({ refused: "unknown replica frame", status: 400 });
    });
});

describe("readRemoteDataConfig", () => {
    const complete = { [REMOTE_DATA_ENVIRONMENT_VAR]: "staging", [REMOTE_DATA_KEY_VAR]: "k", [REMOTE_DATA_PROXY_VAR]: PROXY };

    it("is off without the proxy variable", () => {
        expect.assertions(1);
        expect(readRemoteDataConfig({ [REMOTE_DATA_KEY_VAR]: "k" })).toBeUndefined();
    });

    it("reads a complete loopback configuration", () => {
        expect.assertions(1);
        expect(readRemoteDataConfig(complete)).toStrictEqual({ environment: "staging", key: "k", proxyUrl: PROXY, retries: 3, writes: false });
    });

    it("turns writes on only for the exact value the CLI sets", () => {
        expect.assertions(2);
        expect(readRemoteDataConfig({ ...complete, [REMOTE_DATA_WRITES_VAR]: "1" })?.writes).toBe(true);
        expect(readRemoteDataConfig({ ...complete, [REMOTE_DATA_WRITES_VAR]: "true" })?.writes).toBe(false);
    });

    it("reads LUNORA_REMOTE_WRITE_RETRIES as a positive integer, keeping 3 for a malformed value", () => {
        expect.assertions(4);
        expect(readRemoteDataConfig({ ...complete, LUNORA_REMOTE_WRITE_RETRIES: "5" })?.retries).toBe(5);
        expect(readRemoteDataConfig({ ...complete, LUNORA_REMOTE_WRITE_RETRIES: "0" })?.retries).toBe(3);
        expect(readRemoteDataConfig({ ...complete, LUNORA_REMOTE_WRITE_RETRIES: "2x" })?.retries).toBe(3);
        expect(readRemoteDataConfig({ ...complete, LUNORA_REMOTE_WRITE_RETRIES: "1.5" })?.retries).toBe(3);
    });

    it("refuses a half configuration rather than serving local rows as deployed ones", () => {
        expect.assertions(1);
        expect(() => readRemoteDataConfig({ [REMOTE_DATA_PROXY_VAR]: PROXY })).toThrow(/REMOTE_DATA_KEY/u);
    });

    it("refuses a proxy that is not on this machine, so the key never leaves it", () => {
        expect.assertions(2);
        expect(() => readRemoteDataConfig({ ...complete, [REMOTE_DATA_PROXY_VAR]: "http://example.com/frame" })).toThrow(/loopback/u);
        expect(() => readRemoteDataConfig({ ...complete, [REMOTE_DATA_PROXY_VAR]: "https://127.0.0.1/frame" })).toThrow(/loopback/u);
    });
});

describe("remoteDataVerdict", () => {
    it.each([
        ["posts:list", "query", "follow"],
        ["posts:create", "mutation", "refuse"],
        ["posts:sync", "action", "follow"],
        ["__lunora_relation__:read", "action", "follow"],
        ["__lunora_relation__:count", "action", "follow"],
        ["__lunora_admin__:readTablePage", "action", "follow"],
        ["__lunora_admin__:getLogs", "action", "serve"],
        ["__lunora_admin__:writeRow", "action", "refuse"],
        ["__lunora_admin__:importShard", "action", "refuse"],
        ["__lunora_admin__:applyCdc", "action", "refuse"],
        ["__lunora_admin__:runAs", "action", "refuse"],
        ["__lunora_admin__:runInternal", "action", "refuse"],
        ["__lunora_admin__:runSql", "action", "refuse"],
        ["__lunora_admin__:replicaFrame", "action", "refuse"],
        ["__lunora_admin__:requeueParkedAlerts", "action", "refuse"],
    ] as const)("%s (%s) → %s", (functionPath, kind, verdict) => {
        expect.assertions(1);
        expect(remoteDataVerdict(functionPath, kind, false)).toBe(verdict);
    });

    it("follows a mutation only in a writes session, and never an admin write", () => {
        expect.assertions(3);
        expect(remoteDataVerdict("posts:create", "mutation", true)).toBe("follow");
        expect(remoteDataVerdict("__lunora_admin__:writeRow", "action", true)).toBe("refuse");
        expect(remoteDataVerdict("__lunora_admin__:commitRemoteWrites", "action", true)).toBe("refuse");
    });

    it("refuses exactly these admin ops, so a new one is classified on purpose", () => {
        expect.assertions(1);

        const refused = Object.entries(ADMIN_FUNCTIONS)
            .filter(([, path]) => remoteDataVerdict(path, "action", false) === "refuse")
            .map(([name]) => name)
            .toSorted((left, right) => left.localeCompare(right));

        expect(refused).toStrictEqual([
            "aiAvailable",
            "aiChartConfig",
            "aiCronExpression",
            "aiGenerateSql",
            "aiNameQuery",
            "aiTableFilter",
            "applyCdc",
            "assignIssue",
            "backfillSearch",
            "backfillVectors",
            "cdcSync",
            "clearTable",
            "commitRemoteWrites",
            "createAdminToken",
            "createWorkflowInstance",
            "deleteRows",
            "dropOutboxEntry",
            "expireAdminToken",
            "explainAccess",
            "explainIssue",
            "getWorkflowInstanceStatus",
            "ignoreIssue",
            "importAbort",
            "importCommit",
            "importManifest",
            "importShard",
            "importStage",
            "importStagedRows",
            "listAdminTokens",
            "patchRows",
            "pitrRestore",
            "rebuildCompanions",
            "recordImportAudit",
            "releaseShardRegistration",
            "replayQueueMessage",
            "replicaFrame",
            "requeueParkedAlerts",
            "resolveIssue",
            "retryOutboxEntry",
            "retryVectorSync",
            "revokeAdminToken",
            "runAs",
            "runInternal",
            "runMigration",
            "runSql",
            "sendQueueMessage",
            "sendTestMail",
            "sendWorkflowEvent",
            "setAlertState",
            "setIssueSeverity",
            "writeRow",
        ]);
    });

    it.each(["recordMail", "recordQueueMessage", "recordAuthEvent", "getCapturedMail", "getQueueMessages", "listReactors"] as const)(
        "serves %s, which the dev catchers and Studio need on the root shard",
        (name) => {
            expect.assertions(1);
            expect(remoteDataVerdict(ADMIN_FUNCTIONS[name], "action", false)).toBe("serve");
        },
    );

    it("names the environment in a write's refusal", () => {
        expect.assertions(2);

        const error = remoteDataReadOnlyError("staging", "posts:create");

        expect(error.code).toBe("REMOTE_DATA_READ_ONLY");
        expect(error.message).toMatch(/posts:create.*staging/u);
    });

    it("suggests --allow-remote-writes only for a write that flag allows", () => {
        expect.assertions(2);

        expect(remoteDataReadOnlyError("staging", "posts:create").message).toContain("--allow-remote-writes");
        expect(remoteDataReadOnlyError("staging", ADMIN_FUNCTIONS.runInternal).message).not.toContain("--allow-remote-writes");
    });
});

describe("remote-data follower", () => {
    let harness: ReturnType<typeof createSqliteExec>;
    let owner: Owner;
    let imported: ExportRow[];
    let applied: CdcChange[];
    let requests: { authorization: string | null; body: { frame: { type: string }; shardKey: string }; url: string }[];
    let proxyRefusal: { message: string; status: number } | undefined;
    let env: Record<string, unknown>;

    const proxy = (async (url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const headers = new Headers(init?.headers);
        const body = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as { frame: { type: string }; shardKey: string };

        requests.push({ authorization: headers.get("authorization"), body, url: url instanceof Request ? url.url : url.toString() });

        if (proxyRefusal !== undefined) {
            return Response.json({ error: { code: "REMOTE_DATA_UNAVAILABLE", message: proxyRefusal.message } }, { status: proxyRefusal.status });
        }

        const answer = await serveReplicaFrame(owner.host, body.frame);

        return "refused" in answer ? Response.json({ error: { message: answer.refused } }, { status: answer.status }) : Response.json(encodeWire(answer.body));
    }) as typeof fetch;

    const follower = (name: string | undefined): ReplicaFollowerHost => {
        return {
            applyChanges: async (changes) => {
                applied.push(...changes);

                return changes.length;
            },
            doName: () => name,
            env: () => env,
            exportRows: async () => imported,
            importRows: async (rows) => {
                imported.push(...rows);

                return { errors: [] };
            },
            shardBinding: () => undefined,
            shardJurisdiction: () => undefined,
            sql: () => harness.sql,
            transactionLimits: () => {
                return {};
            },
        };
    };

    beforeEach(() => {
        harness = createSqliteExec();
        owner = createOwner();
        imported = [];
        applied = [];
        requests = [];
        proxyRefusal = undefined;
        env = { [REMOTE_DATA_ENVIRONMENT_VAR]: "staging", [REMOTE_DATA_KEY_VAR]: "session-key", [REMOTE_DATA_PROXY_VAR]: PROXY };
    });

    afterEach(() => {
        harness.close();
    });

    it("is not built outside a --remote-data session", () => {
        expect.assertions(1);

        env = {};

        expect(createRemoteDataLink(follower("tenant-7"), "tenant-7", proxy)).toBeUndefined();
    });

    it("leaves relays and region replicas to their own roles", () => {
        expect.assertions(2);
        expect(createRemoteDataLink(follower("tenant-7::relay::1"), "tenant-7::relay::1", proxy)).toBeUndefined();
        expect(createRemoteDataLink(follower("tenant-7::replica::weur"), "tenant-7::replica::weur", proxy)).toBeUndefined();
    });

    it("bootstraps from the deployed shard of its own name, through the proxy, with the session key", async () => {
        expect.assertions(5);

        owner.changes = [change(1, "a")];
        owner.snapshot = [{ doc: { _id: "a", title: "row-1" }, table: "posts" }];

        const link = createRemoteDataLink(follower(undefined), "__root__", proxy);

        await expect(link?.replica.ensureFresh()).resolves.toBe("fresh");
        expect(imported).toStrictEqual(owner.snapshot);
        expect(requests[0]?.authorization).toBe("Bearer session-key");
        expect(requests.every((request) => request.url === PROXY)).toBe(true);
        expect(requests.map((request) => [request.body.shardKey, request.body.frame.type])).toStrictEqual([
            ["__root__", "replica_bootstrap"],
            ["__root__", "replica_pull"],
        ]);
    });

    it("replays the deployed changes that land after the bootstrap", async () => {
        expect.assertions(2);

        owner.changes = [change(1, "a")];

        const link = createRemoteDataLink(follower("tenant-7"), "tenant-7", proxy);

        await link?.replica.ensureFresh();
        owner.changes.push(change(2, "b"), change(3, "c"));

        // A cursor requirement forces the pull a staleness window would otherwise wait out.
        await expect(link?.replica.ensureFresh(3)).resolves.toBe("fresh");
        expect(applied.map((entry) => entry.id)).toStrictEqual(["b", "c"]);
    });

    it("explains a deployment that cannot be followed", async () => {
        expect.assertions(3);

        owner.epoch = undefined;

        const link = createRemoteDataLink(follower("tenant-7"), "tenant-7", proxy);

        await expect(link?.replica.ensureFresh()).resolves.toBe("unavailable");

        const error = remoteDataUnavailableError(link!);

        expect(error.code).toBe("REMOTE_DATA_UNAVAILABLE");
        expect(error.message).toBe('the staging shard "tenant-7" refused to be followed: shard has no changelog to replicate');
    });

    it("names the local schema as a cause when the deployed rows do not import", async () => {
        expect.assertions(2);

        owner.snapshot = [{ doc: { _id: "a" }, table: "posts" }];

        const host = follower("tenant-7");
        const link = createRemoteDataLink(
            {
                ...host,
                importRows: async () => {
                    return { errors: [{ id: "a", message: "title is required" }] };
                },
            },
            "tenant-7",
            proxy,
        );

        await expect(link?.replica.ensureFresh()).resolves.toBe("unavailable");
        expect(remoteDataUnavailableError(link!).message).toMatch(/local schema/u);
    });

    it("names the row cap, not a restore, when the deployed shard is too large to copy", async () => {
        expect.assertions(2);

        owner.snapshot = [
            { doc: { _id: "a", title: "row-1" }, table: "posts" },
            { doc: { _id: "b", title: "row-2" }, table: "posts" },
        ];
        owner.host = {
            ...owner.host,
            env: () => {
                return { LUNORA_REPLICA_MAX_BOOTSTRAP_ROWS: "1" };
            },
        };

        const link = createRemoteDataLink(follower("tenant-7"), "tenant-7", proxy);

        await expect(link?.replica.ensureFresh()).resolves.toBe("unavailable");
        expect(remoteDataUnavailableError(link!).message).toBe(
            'the staging shard "tenant-7" has more rows than its LUNORA_REPLICA_MAX_BOOTSTRAP_ROWS lets it copy; restart `lunora dev` without `--remote-data`, then copy the tables with `lunora pull --from staging --tables …`',
        );
    });

    it("gives up on a frame the proxy never answers, so one hung request does not hold every read", async () => {
        expect.assertions(2);

        vi.useFakeTimers();

        try {
            const transport = createRemoteDataTransport(
                { environment: "staging", key: "k", proxyUrl: PROXY, retries: 3, writes: false },
                "tenant-7",
                async (_url, init) =>
                    new Promise<Response>((_resolve, reject) => {
                        init?.signal?.addEventListener("abort", () => {
                            reject(new Error("aborted"));
                        });
                    }),
            );
            const sent = transport.send({ sinceSeq: 0, type: "replica_pull" });

            await vi.advanceTimersByTimeAsync(30_000);

            await expect(sent).resolves.toBeUndefined();
            expect(transport.lastFailure()).toBe("the lunora dev proxy for staging could not be reached: no answer within 30s");
        } finally {
            vi.useRealTimers();
        }
    });

    it("explains a proxy it cannot reach", async () => {
        expect.assertions(2);

        const transport = createRemoteDataTransport({ environment: "staging", key: "k", proxyUrl: PROXY, retries: 3, writes: false }, "tenant-7", async () => {
            throw new TypeError("fetch failed");
        });

        await expect(transport.send({ type: "replica_bootstrap" })).resolves.toBeUndefined();
        expect(transport.lastFailure()).toBe("the lunora dev proxy for staging could not be reached: fetch failed");
    });

    it("forgets a failure once a frame goes through", async () => {
        expect.assertions(2);

        const transport = createRemoteDataTransport(
            { environment: "staging", key: "session-key", proxyUrl: PROXY, retries: 3, writes: false },
            "tenant-7",
            proxy,
        );

        proxyRefusal = { message: "admin endpoint requires a valid admin bearer", status: 403 };
        await transport.send({ type: "replica_bootstrap" });

        expect(transport.lastFailure()).toMatch(/valid admin bearer/u);

        proxyRefusal = undefined;
        await transport.send({ type: "replica_bootstrap" });

        expect(transport.lastFailure()).toBeUndefined();
    });
});

describe("remote-data write commits", () => {
    const config = { environment: "staging", key: "k", proxyUrl: PROXY, retries: 3, writes: true };
    const set = { baseSeq: 3, epoch: "epoch-1", tables: ["posts"], writes: [{ doc: { n: 1n }, id: "p1", op: "insert" as const, table: "posts" }] };

    it("posts the set wire-encoded as a remote_write frame and answers the deployed cursor", async () => {
        expect.assertions(3);

        let posted: { frame: { set: unknown; type: string }; shardKey: string } | undefined;
        const transport = createRemoteDataTransport(config, "tenant-7", async (_url, init) => {
            posted = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as typeof posted;

            // The proxy answers the admin op's wire-encoded result, unwrapped.
            return Response.json(encodeWire({ cursor: 9 }));
        });

        await expect(transport.commit(set)).resolves.toStrictEqual({ committed: 9 });
        expect(posted?.frame.type).toBe("remote_write");
        // The bigint survives the trip: plain JSON would have thrown on it.
        expect(decodeWire(posted?.frame.set)).toStrictEqual(set);
    });

    it("refuses a write set over the proxy's byte limit before sending it", async () => {
        expect.assertions(2);

        const fetchImpl = vi.fn<typeof fetch>(async () => Response.json(encodeWire({ cursor: 9 })));
        const transport = createRemoteDataTransport(config, "tenant-7", fetchImpl);
        const shared = "x".repeat(64 * 1024);
        const bulk = {
            ...set,
            writes: Array.from({ length: 20 }, (_, index) => {
                return { id: `p${String(index)}`, op: "update" as const, set: { body: shared }, table: "posts" };
            }),
        };

        await expect(transport.commit(bulk)).resolves.toStrictEqual({
            error: expect.objectContaining({
                code: "REMOTE_DATA_READ_ONLY",
                message: expect.stringMatching(/^a write set of 20 row\(s\) encodes to \d+ bytes, above the 1048576-byte limit .*split the mutation/u),
            }),
            unsent: true,
        });
        expect(fetchImpl).not.toHaveBeenCalled();
    });

    it("refuses a write set the wire codec cannot encode before sending it", async () => {
        expect.assertions(2);

        const fetchImpl = vi.fn<typeof fetch>(async () => Response.json(encodeWire({ cursor: 9 })));
        const transport = createRemoteDataTransport(config, "tenant-7", fetchImpl);

        await expect(transport.commit({ ...set, writes: [{ id: "p1", op: "update", set: { at: new Headers() }, table: "posts" }] })).resolves.toStrictEqual({
            error: expect.objectContaining({
                code: "WIRE_ENCODE_FAILED",
                message: expect.stringMatching(/^the write set could not be encoded .*nothing from this run was sent/u),
            }),
            unsent: true,
        });
        expect(fetchImpl).not.toHaveBeenCalled();
    });

    it("answers a replayed commit with the first run's result", async () => {
        expect.assertions(1);

        const transport = createRemoteDataTransport(config, "tenant-7", async () =>
            Response.json(encodeWire({ cursor: 9, replayed: true, result: { id: "p0", n: 2n } })),
        );

        await expect(transport.commit(set)).resolves.toStrictEqual({ committed: 9, replayed: { result: { id: "p0", n: 2n } } });
    });

    it("gives up on a commit the proxy never answers", async () => {
        expect.assertions(1);

        vi.useFakeTimers();

        try {
            const transport = createRemoteDataTransport(
                config,
                "tenant-7",
                async (_url, init) =>
                    new Promise<Response>((_resolve, reject) => {
                        init?.signal?.addEventListener("abort", () => {
                            reject(new Error("aborted"));
                        });
                    }),
            );
            const committed = transport.commit(set);

            await vi.advanceTimersByTimeAsync(30_000);

            await expect(committed).resolves.toStrictEqual({
                error: expect.objectContaining({ message: "the lunora dev proxy for staging could not be reached: no answer within 30s" }),
            });
        } finally {
            vi.useRealTimers();
        }
    });

    it("reads a conflict and the cursor to pull to from the error data", async () => {
        expect.assertions(1);

        const transport = createRemoteDataTransport(config, "tenant-7", async () =>
            Response.json({ error: { code: "REMOTE_WRITE_CONFLICT", data: { conflict: "changed", cursor: 12 }, message: "changed since" } }, { status: 409 }),
        );

        await expect(transport.commit(set)).resolves.toStrictEqual({ conflict: "changed since", cursor: 12 });
    });

    it("answers any other refusal, and an unreachable proxy, as an error naming the environment", async () => {
        expect.assertions(4);

        const refused = await createRemoteDataTransport(config, "tenant-7", async () =>
            Response.json({ error: { code: "ADMIN_SCOPE_REQUIRED", message: "needs remote-dev:write" } }, { status: 403 }),
        ).commit(set);
        const unreachable = await createRemoteDataTransport(config, "tenant-7", async () => {
            throw new TypeError("fetch failed");
        }).commit(set);

        expect("error" in refused && refused.error.code).toBe("ADMIN_SCOPE_REQUIRED");
        expect("error" in refused && refused.error.message).toMatch(/staging shard refused the write: needs remote-dev:write/u);
        expect("error" in unreachable && unreachable.error.code).toBe("REMOTE_DATA_UNAVAILABLE");
        expect("error" in unreachable && unreachable.error.message).toMatch(/could not be reached: fetch failed/u);
    });
});
