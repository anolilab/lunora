/**
 * `POST /_lunora/admin/import?mode=replace` end to end, single-request and
 * staged (`&stage=<session>` + `/import/commit` / `/import/abort`): a worker
 * over a cluster of real in-memory SQLite ShardDOs whose `storage.transaction`
 * rolls back, so "a refused swap leaves the shard as it was" is the real
 * rollback, not an assumption about it.
 */
import { DatabaseSync } from "node:sqlite";

import type { RunShardImportArgs, ShardDOState } from "@lunora/do";
import { importShardRows, ShardDO } from "@lunora/do";
import { LunoraError } from "@lunora/errors";
import type { DatabaseWriterLike, SchemaLike } from "@lunora/shard-engine";
import { createShardCtxDb, readAuditLog, runShardMigrations } from "@lunora/shard-engine";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ExecutionContextLike, GlobalImportStaging, GlobalIntrospector, ShardingInfo, WorkerOptions } from "../src/create-worker";
import { createWorker } from "../src/create-worker";
import { createQueryCoordinator, createStaticShardRegistry } from "../src/query-coordinator";
import type { ShardNamespaceLike } from "../src/resolve-shard";
import { STORAGE_UPLOAD_MAX_BODY_BYTES } from "../src/storage-admin-routes";
import { createStores } from "./helpers/section-stores";

const ADMIN_TOKEN = "replace-admin";
const ROOT = "__root__";
const SHARD_KEYS = [ROOT, "c1", "c2"];

const text = {
    kind: "string",
    parse(value: unknown) {
        if (typeof value !== "string") {
            throw new TypeError("expected string");
        }

        return value;
    },
};

const schema: SchemaLike = {
    tables: {
        messages: { indexes: [], shape: { channelId: text, text }, shardMode: { field: "channelId", kind: "shardBy" } as never },
    },
};

const fakeContext: ExecutionContextLike = { passThroughOnException: () => undefined, waitUntil: () => undefined };

/** `storage.sql` + a `storage.transaction` with the platform's semantics: a throwing closure rolls back. */
const buildStorage = (): { close: () => void; storage: ShardDOState["storage"] } => {
    const database = new DatabaseSync(":memory:");
    const exec = (query: string, ...parameters: unknown[]) => {
        const rows = database.prepare(query).all(...(parameters as never[])) as Record<string, unknown>[];

        return {
            one: () => rows[0]!,
            [Symbol.iterator]: () => rows[Symbol.iterator](),
            toArray: () => rows,
        };
    };
    const transaction = async <R>(closure: () => Promise<R>): Promise<R> => {
        database.exec("SAVEPOINT replace_test");

        try {
            const result = await closure();

            database.exec("RELEASE replace_test");

            return result;
        } catch (error) {
            database.exec("ROLLBACK TO replace_test");
            database.exec("RELEASE replace_test");

            throw error;
        }
    };

    return {
        close: () => {
            database.close();
        },
        storage: { sql: { exec } as never, transaction } as never,
    };
};

class TestShard extends ShardDO {
    // eslint-disable-next-line class-methods-use-this -- override stub; this test never dispatches a user RPC
    public override async handleRpc(): Promise<unknown> {
        throw new Error("handleRpc not used in this test");
    }

    protected override async runShardImport(args: RunShardImportArgs) {
        return importShardRows(createShardCtxDb({ schema, sql: this.sql as never }), schema, args);
    }
}

interface ShardEntry {
    close: () => void;
    shard: TestShard;
    storage: ShardDOState["storage"];
    writer: DatabaseWriterLike;
}

/**
 * The cluster, with a hook to make a shard unreachable for one RPC: `refuse`
 * answers `true` for a `(shardKey, functionPath, args)` that must fail as if the
 * shard never answered. `before` runs ahead of an RPC and holds it until it
 * settles, to interleave two requests at a chosen point.
 */
const buildCluster = () => {
    const shards = new Map<string, ShardEntry>();
    const hooks: {
        before?: (shardKey: string, functionPath: string, args: Record<string, unknown>) => Promise<void>;
        refuse?: (shardKey: string, functionPath: string, args: Record<string, unknown>) => boolean;
    } = {};

    // `__root__` is the default shard: it holds no `messages`, only the audit log.
    for (const key of [...SHARD_KEYS, "__root__"]) {
        const { close, storage } = buildStorage();

        runShardMigrations(storage.sql as never, schema);
        shards.set(key, {
            close,
            shard: new TestShard({ acceptWebSocket() {}, getWebSockets: () => [], storage }, { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN }),
            storage,
            writer: createShardCtxDb({ schema, sql: storage.sql as never }),
        });
    }

    const namespace: ShardNamespaceLike = {
        get: (id) => {
            const name = (id as { __name: string }).__name;
            const { shard } = shards.get(name)!;

            return {
                fetch: async (request: Request) => {
                    const body: { args: Record<string, unknown>; functionPath: string } = await request.clone().json();

                    if (hooks.refuse?.(name, body.functionPath, body.args)) {
                        throw new Error("shard unreachable");
                    }

                    await hooks.before?.(name, body.functionPath, body.args);

                    return shard.fetch(request);
                },
            };
        },
        idFromName: (name) => {
            return { __name: name };
        },
    };

    return { hooks, namespace, shards };
};

let cluster: ReturnType<typeof buildCluster>;

const seed = async (): Promise<void> => {
    cluster = buildCluster();

    await cluster.shards.get("c1")!.writer.insert("messages", { _id: "m1", channelId: "c1", text: "edited since" }, { allowExplicitId: true });
    await cluster.shards.get("c1")!.writer.insert("messages", { _id: "m2", channelId: "c1", text: "created since" }, { allowExplicitId: true });
    await cluster.shards.get("c2")!.writer.insert("messages", { _id: "m3", channelId: "c2", text: "created since" }, { allowExplicitId: true });
};

const texts = async (key: string): Promise<Record<string, unknown>> => {
    const { page } = await cluster.shards.get(key)!.writer.findMany("messages", {});

    return Object.fromEntries(page.map((row) => [row["_id"], row["text"]]));
};

/** Rows left in a shard's staging table (the reserved table exists once any session touched the shard). */
const stagedRows = (key: string): number => {
    try {
        return Number(
            (cluster.shards.get(key)!.storage.sql as unknown as { exec: (query: string) => { toArray: () => { n: number }[] } })
                .exec(`SELECT COUNT(*) AS n FROM "__lunora_import_stage__"`)
                .toArray()[0]?.n,
        );
    } catch {
        return 0;
    }
};

/** An in-memory `.global()` stager with the D1 one's contract: rows wait until commit, a committed session answers its result again. */
const memoryGlobalStaging = () => {
    const table = new Map<string, Record<string, unknown>>([["p-old", { _id: "p-old", userId: "u0" }]]);
    const staged = new Map<string, Record<string, unknown>[]>();
    const committed = new Map<string, { conflicts: number; deleted: Record<string, number>; errors: never[]; inserted: Record<string, number> }>();
    const staging: GlobalImportStaging = {
        abort: vi.fn<GlobalImportStaging["abort"]>(async ({ session }) => {
            staged.delete(session);
        }),
        commit: vi.fn<GlobalImportStaging["commit"]>(async ({ session }) => {
            const done = committed.get(session);

            if (done) {
                return done;
            }

            const rows = staged.get(session) ?? [];
            const keep = new Set(rows.map((row) => String(row["_id"])));
            const deleted = [...table.keys()].filter((id) => !keep.has(id)).length;

            table.clear();

            for (const row of rows) {
                table.set(String(row["_id"]), row);
            }

            const result = { conflicts: 0, deleted: { profiles: deleted }, errors: [], inserted: { profiles: rows.length } };

            committed.set(session, result);
            staged.delete(session);

            return result;
        }),
        stage: vi.fn<GlobalImportStaging["stage"]>(async ({ rows, session }) => {
            staged.set(session, [...(staged.get(session) ?? []), ...rows.map((row) => row.doc)]);

            return { errors: [], staged: { profiles: rows.length } };
        }),
    };

    return { staging, table };
};

const workerWith = (overrides: Partial<WorkerOptions> = {}) =>
    createWorker({
        adminToken: ADMIN_TOKEN,
        listSchemaTables: () => ["messages", "profiles"],
        queryCoordinator: createQueryCoordinator({ registry: createStaticShardRegistry({ messages: ["c1", "c2"] }) }),
        resolveTableSharding: (table: string): ShardingInfo | undefined => {
            if (table === "messages") {
                return { mode: { field: "channelId", kind: "shardBy" } };
            }

            return table === "profiles" ? { mode: { kind: "global" } } : undefined;
        },
        shardDO: cluster.namespace,
        ...overrides,
    });

const postImport = async (worker: ReturnType<typeof createWorker>, query: string, rows: ReadonlyArray<unknown>, bearer = ADMIN_TOKEN) =>
    worker.fetch(
        new Request(`https://app.example/_lunora/admin/import${query}`, {
            body: rows.map((row) => JSON.stringify(row)).join("\n"),
            headers: { authorization: `Bearer ${bearer}`, "content-type": "application/x-ndjson" },
            method: "POST",
        }),
        {},
        fakeContext,
    );

const postSession = async (worker: ReturnType<typeof createWorker>, action: "abort" | "commit", session: string, bearer = ADMIN_TOKEN) =>
    worker.fetch(
        new Request(`https://app.example/_lunora/admin/import/${action}`, {
            body: JSON.stringify({ session }),
            headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
            method: "POST",
        }),
        {},
        fakeContext,
    );

const message = (id: string, channelId: string, value: unknown) => {
    return { doc: { _id: id, channelId, text: value }, table: "messages" };
};

const closeCluster = (): void => {
    vi.useRealTimers();

    for (const { close } of cluster.shards.values()) {
        close();
    }
};

describe("admin import — single-request replace", () => {
    afterEach(closeCluster);

    it("rewinds every shard and the global plane to exactly the imported rows", async () => {
        expect.assertions(4);

        await seed();

        const globals = memoryGlobalStaging();
        const response = await postImport(workerWith({ importGlobalsStaging: globals.staging }), "?mode=replace", [
            { doc: { _creationTime: 1, _id: "m1", channelId: "c1", text: "as snapshotted" }, table: "messages" },
            { doc: { _creationTime: 2, _id: "m4", channelId: "c1", text: "deleted since" }, table: "messages" },
            { doc: { _id: "p1", userId: "u1" }, table: "profiles" },
        ]);

        await expect(response.json()).resolves.toMatchObject({
            deleted: { messages: 2, profiles: 1 },
            errors: [],
            failed: [],
            inserted: { messages: 2, profiles: 1 },
        });
        await expect(texts("c1")).resolves.toStrictEqual({ m1: "as snapshotted", m4: "deleted since" });
        // c2 is not named by a single row, yet it is in scope, so it is emptied.
        await expect(texts("c2")).resolves.toStrictEqual({});
        expect([...globals.table.keys()]).toStrictEqual(["p1"]);
    });

    it("refuses a replace whose global scope the staging cannot commit as one unit, before any shard is written", async () => {
        expect.assertions(4);

        await seed();

        const before = await texts("c1");
        const globals = memoryGlobalStaging();
        const assertScope = vi.fn<(tables: ReadonlyArray<string>) => void>((): void => {
            throw new LunoraError("GLOBAL_DATABASE_PLANE_UNSUPPORTED", "the scope spans two global databases", { status: 400 });
        });
        // No row of the stream is a global row, so nothing in staging would have noticed the scope before the commit.
        const response = await postImport(workerWith({ importGlobalsStaging: { ...globals.staging, assertScope } }), "?mode=replace&tables=messages,profiles", [
            { doc: { _creationTime: 1, _id: "m1", channelId: "c1", text: "replacement" }, table: "messages" },
        ]);

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toMatchObject({ error: { code: "GLOBAL_DATABASE_PLANE_UNSUPPORTED" } });
        expect(assertScope).toHaveBeenCalledWith(["profiles"]);
        await expect(texts("c1")).resolves.toStrictEqual(before);
    });

    it("audits the global half on the default shard with counts and table names, never row values", async () => {
        expect.assertions(2);

        await seed();

        const globals = memoryGlobalStaging();

        await postImport(workerWith({ importGlobalsStaging: globals.staging }), "?mode=replace", [
            { doc: { _id: "p1", userId: "secret-user" }, table: "profiles" },
        ]);

        const entries = readAuditLog(cluster.shards.get(ROOT)!.storage.sql as never);
        const entry = entries.find((candidate) => candidate.op === "importGlobal");

        expect(entry?.detail).toStrictEqual({
            conflicts: 0,
            deleted: { profiles: 1 },
            errors: 0,
            inserted: { profiles: 1 },
            mode: "replace",
            replaceTables: ["profiles"],
            session: expect.stringMatching(/^once-/u),
            tables: ["profiles"],
        });
        expect(JSON.stringify(entries)).not.toContain("secret-user");
    });

    it("writes nothing on any shard, nor the global plane, when one shard's row would not land", async () => {
        expect.assertions(5);

        await seed();

        const globals = memoryGlobalStaging();
        const response = await postImport(workerWith({ importGlobalsStaging: globals.staging }), "?mode=replace&tables=messages,profiles", [
            message("m1", "c1", "as snapshotted"),
            message("m5", "c2", 42),
            { doc: { _id: "p1", userId: "u1" }, table: "profiles" },
        ]);
        const body: { errors: { code: string }[] } = await response.json();

        expect(body.errors).toMatchObject([{ code: "VALIDATION_ERROR" }]);
        // c1's rows were fine, and still nothing landed there: the dry run refused the commit.
        await expect(texts("c1")).resolves.toStrictEqual({ m1: "edited since", m2: "created since" });
        await expect(texts("c2")).resolves.toStrictEqual({ m3: "created since" });
        expect(globals.staging.commit).not.toHaveBeenCalled();
        expect(stagedRows("c1") + stagedRows("c2")).toBe(0);
    });

    it("drops what it staged when staging throws, since the caller never learns the session to abort", async () => {
        expect.assertions(4);

        await seed();

        const globals = memoryGlobalStaging();

        vi.mocked(globals.staging.stage).mockRejectedValueOnce(new Error("D1 batch failed"));

        const response = await postImport(workerWith({ importGlobalsStaging: globals.staging }), "?mode=replace&tables=messages,profiles", [
            message("m1", "c1", "as snapshotted"),
            message("m5", "c2", "as snapshotted"),
            { doc: { _id: "p1", userId: "u1" }, table: "profiles" },
        ]);

        expect(response.ok).toBe(false);
        expect(globals.staging.abort).toHaveBeenCalledWith(expect.objectContaining({ session: expect.stringMatching(/^once-/u) }));
        expect(stagedRows("c1") + stagedRows("c2")).toBe(0);
        await expect(texts("c1")).resolves.toStrictEqual({ m1: "edited since", m2: "created since" });
    });

    it("answers a commit that lost a shard part-way with its session, and that session can be committed again", async () => {
        expect.assertions(5);

        await seed();

        const worker = workerWith();

        // c2 answers the dry run, then is unreachable for the real swap.
        cluster.hooks.refuse = (key, functionPath, args) => key === "c2" && functionPath.endsWith(":importCommit") && args["dryRun"] === false;

        const response = await postImport(worker, "?mode=replace&tables=messages", [
            message("m1", "c1", "as snapshotted"),
            message("m4", "c2", "deleted since"),
        ]);
        const body: { session: string } = await response.json();

        expect(response.status).toBe(502);
        expect(body).toMatchObject({ failed: [{ shardKey: "c2" }], session: expect.stringMatching(/^once-/u), status: "partial" });
        await expect(texts("c1")).resolves.toStrictEqual({ m1: "as snapshotted" });

        cluster.hooks.refuse = undefined;

        const retried = await postSession(worker, "commit", body.session);

        expect(retried.status).toBe(200);
        await expect(texts("c2")).resolves.toStrictEqual({ m4: "deleted since" });
    });

    it.each([
        [
            "reports errors",
            () =>
                Promise.resolve({
                    conflicts: 0,
                    deleted: {},
                    errors: [{ code: "GLOBAL_WRITE_FAILED", line: 0, message: "no", table: "profiles" }],
                    inserted: {},
                }),
        ],
        ["throws", () => Promise.reject(new Error("D1 batch failed"))],
    ])("answers with the session when the global plane %s after the shards were replaced", async (_label, commit) => {
        expect.assertions(4);

        await seed();

        const globals = memoryGlobalStaging();

        vi.mocked(globals.staging.commit).mockImplementationOnce(commit);

        const worker = workerWith({ importGlobalsStaging: globals.staging });
        const response = await postImport(worker, "?mode=replace", [
            message("m1", "c1", "as snapshotted"),
            { doc: { _id: "p1", userId: "u1" }, table: "profiles" },
        ]);
        const body: { session: string } = await response.json();

        expect(response.status).toBe(502);
        expect(body).toMatchObject({ errors: [{ line: 0 }], session: expect.stringMatching(/^once-/u), status: "partial" });

        const retried = await postSession(worker, "commit", body.session);

        expect(retried.status).toBe(200);
        expect([...globals.table.keys()]).toStrictEqual(["p1"]);
    });

    it("drops what it staged when the commit fails before it begins", async () => {
        expect.assertions(3);

        await seed();

        cluster.hooks.refuse = (_key, functionPath, args) => functionPath.endsWith(":importManifest") && args["state"] === "committing";

        const response = await postImport(workerWith(), "?mode=replace&tables=messages", [message("m1", "c1", "as snapshotted")]);

        expect(response.ok).toBe(false);
        expect(stagedRows("c1")).toBe(0);
        await expect(texts("c1")).resolves.toStrictEqual({ m1: "edited since", m2: "created since" });
    });

    it("offers no session to commit when the commit never began and its staging could not be dropped", async () => {
        expect.assertions(3);

        await seed();

        cluster.hooks.refuse = (_key, functionPath, args) =>
            functionPath.endsWith(":importAbort") || (functionPath.endsWith(":importManifest") && args["state"] === "committing");

        const response = await postImport(workerWith(), "?mode=replace&tables=messages", [message("m1", "c1", "as snapshotted")]);

        expect(response.ok).toBe(false);
        await expect(response.json()).resolves.not.toHaveProperty("session");
        await expect(texts("c1")).resolves.toStrictEqual({ m1: "edited since", m2: "created since" });
    });

    it("writes nothing when a line is refused before the fan-out", async () => {
        expect.assertions(3);

        await seed();

        const response = await postImport(workerWith(), "?mode=replace&tables=messages", [
            message("m1", "c1", "as snapshotted"),
            { doc: { _id: "x", text: "no shard field" }, table: "messages" },
        ]);

        await expect(response.json()).resolves.toMatchObject({ errors: [{ code: "BAD_ROW", line: 2 }], inserted: {} });
        await expect(texts("c1")).resolves.toStrictEqual({ m1: "edited since", m2: "created since" });
        await expect(texts("c2")).resolves.toStrictEqual({ m3: "created since" });
    });

    it("refuses an unknown mode, an unknown table, a global scope with no stager, a stage without replace, and a wrong bearer", async () => {
        expect.assertions(2);

        await seed();

        const worker = workerWith();

        const statuses = await Promise.all([
            postImport(worker, "?mode=upsert", []),
            postImport(worker, "?mode=replace&tables=nope", []),
            postImport(worker, "?mode=replace", []),
            postImport(worker, "?stage=s1", []),
            postImport(worker, "?mode=replace&tables=messages&stage=bad/id", []),
            postImport(worker, "?mode=replace&tables=messages", [], "wrong"),
        ]);

        expect(statuses.map((response) => response.status)).toStrictEqual([400, 400, 400, 400, 400, 403]);
        await expect(texts("c1")).resolves.toStrictEqual({ m1: "edited since", m2: "created since" });
    });
});

describe("admin import — staged replace", () => {
    afterEach(closeCluster);

    it("stages batches without touching the data, then swaps every shard in at commit", async () => {
        expect.assertions(7);

        await seed();

        const worker = workerWith();
        const first = await postImport(worker, "?mode=replace&tables=messages&stage=restore-1", [message("m1", "c1", "as snapshotted")]);
        const second = await postImport(worker, "?mode=replace&tables=messages&stage=restore-1", [message("m4", "c2", "deleted since")]);

        await expect(first.json()).resolves.toMatchObject({ errors: [], failed: [], session: "restore-1", staged: { messages: 1 } });
        expect(second.status).toBe(200);
        // Between the batches and the commit, a reader sees the data as it was.
        await expect(texts("c1")).resolves.toStrictEqual({ m1: "edited since", m2: "created since" });

        const committed = await postSession(worker, "commit", "restore-1");

        await expect(committed.json()).resolves.toMatchObject({ deleted: { messages: 2 }, inserted: { messages: 2 }, status: "committed" });
        await expect(texts("c1")).resolves.toStrictEqual({ m1: "as snapshotted" });
        await expect(texts("c2")).resolves.toStrictEqual({ m4: "deleted since" });
        expect(stagedRows("c1") + stagedRows("c2")).toBe(0);
    });

    it("leaves the data untouched when an upload fails mid-way, and refuses to commit the session", async () => {
        expect.assertions(5);

        await seed();

        const worker = workerWith();

        await postImport(worker, "?mode=replace&tables=messages&stage=broken", [message("m1", "c1", "as snapshotted")]);

        const failing = await postImport(worker, "?mode=replace&tables=messages&stage=broken", [
            { doc: { _id: "x", text: "no shard field" }, table: "messages" },
        ]);

        await expect(failing.json()).resolves.toMatchObject({ errors: [{ code: "BAD_ROW" }] });

        const answer1 = await postSession(worker, "commit", "broken");

        expect(answer1.status).toBe(409);

        const answer5 = await postSession(worker, "abort", "broken");

        await expect(answer5.json()).resolves.toStrictEqual({ aborted: true });
        await expect(texts("c1")).resolves.toStrictEqual({ m1: "edited since", m2: "created since" });
        expect(stagedRows("c1")).toBe(0);
    });

    it("answers a retried commit with the same totals and writes nothing again", async () => {
        expect.assertions(3);

        await seed();

        const worker = workerWith();

        await postImport(worker, "?mode=replace&tables=messages&stage=twice", [message("m1", "c1", "as snapshotted")]);

        const firstCommit = await postSession(worker, "commit", "twice");
        const first: unknown = await firstCommit.json();

        // A write after the commit must survive the retry: running the swap again would prune it.
        await cluster.shards.get("c1")!.writer.insert("messages", { _id: "m9", channelId: "c1", text: "after" }, { allowExplicitId: true });

        const again = await postSession(worker, "commit", "twice");

        expect(again.status).toBe(200);
        await expect(again.json()).resolves.toStrictEqual(first);
        await expect(texts("c1")).resolves.toStrictEqual({ m1: "as snapshotted", m9: "after" });
    });

    it("finishes a commit that lost a shard part-way when it is sent again, and refuses to abort it", async () => {
        expect.assertions(6);

        await seed();

        const worker = workerWith();

        await postImport(worker, "?mode=replace&tables=messages&stage=flaky", [message("m1", "c1", "as snapshotted"), message("m4", "c2", "deleted since")]);

        // c2 answers the dry run, then is unreachable for the real swap.
        cluster.hooks.refuse = (key, functionPath, args) => key === "c2" && functionPath.endsWith(":importCommit") && args["dryRun"] === false;

        const partial = await postSession(worker, "commit", "flaky");

        expect(partial.status).toBe(502);
        await expect(texts("c1")).resolves.toStrictEqual({ m1: "as snapshotted" });
        await expect(texts("c2")).resolves.toStrictEqual({ m3: "created since" });

        const answer2 = await postSession(worker, "abort", "flaky");

        expect(answer2.status).toBe(409);

        cluster.hooks.refuse = undefined;

        const answer3 = await postSession(worker, "commit", "flaky");

        expect(answer3.status).toBe(200);
        await expect(texts("c2")).resolves.toStrictEqual({ m4: "deleted since" });
    });

    it("sweeps an expired session when the next one opens", async () => {
        expect.assertions(3);

        await seed();

        const worker = workerWith();

        vi.useFakeTimers({ now: 1_000_000, toFake: ["Date"] });
        await postImport(worker, "?mode=replace&tables=messages&stage=old", [message("m1", "c1", "stale")]);

        expect(stagedRows("c1")).toBe(1);

        vi.setSystemTime(1_000_000 + 2 * 60 * 60 * 1000);
        await postImport(worker, "?mode=replace&tables=messages&stage=new", [message("m4", "c2", "fresh")]);

        expect(stagedRows("c1")).toBe(0);

        const answer4 = await postSession(worker, "commit", "old");

        expect(answer4.status).toBe(404);
    });

    it("audits each staged batch and each shard's commit", async () => {
        expect.assertions(2);

        await seed();

        const worker = workerWith();

        await postImport(worker, "?mode=replace&tables=messages&stage=audited", [message("m1", "c1", "as snapshotted")]);
        await postSession(worker, "commit", "audited");

        const entries = readAuditLog(cluster.shards.get("c1")!.storage.sql as never);

        expect(entries.find((entry) => entry.op === "importStage")?.detail).toMatchObject({
            mode: "replace",
            replaceTables: ["messages"],
            session: "audited",
            staged: { messages: 1 },
        });
        expect(entries.find((entry) => entry.op === "importCommit")?.detail).toMatchObject({
            deleted: { messages: 1 },
            inserted: { messages: 1 },
            mode: "replace",
            session: "audited",
        });
    });

    it("makes KV, storage and auth exact too when the snapshot's header declares them", async () => {
        expect.assertions(7);

        await seed();

        const stores = createStores();
        const cache = stores.kv.get("CACHE")!;
        const bucket = stores.buckets.get("default")!;
        const encode = (value: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(value);

        cache.set("kept", { value: encode("edited since") });
        cache.set("created-since", { value: encode("new") });
        bucket.set("a.txt", { bytes: encode("edited since") });
        bucket.set("created-since.txt", { bytes: encode("new") });
        bucket.set("_lunora/uploads/u1", { bytes: encode("lunora's own") });
        stores.auth.get("user")!.set("u-new", { id: "u-new" });

        const worker = workerWith({ ...stores.options });
        const base64 = (value: string): string => Buffer.from(value).toString("base64");

        await postImport(worker, "?mode=replace&tables=messages&stage=sections", [
            { doc: { format: 2, sections: ["auth", "kv", "storage"] }, table: "$lunora" },
            message("m1", "c1", "as snapshotted"),
            { doc: { key: "kept", namespace: "CACHE", value: base64("as snapshotted") }, table: "$kv" },
            { doc: { key: "deleted-since", namespace: "CACHE", value: base64("back") }, table: "$kv" },
            { doc: { bucket: "default", data: base64("as "), key: "a.txt", offset: 0 }, table: "$storage" },
        ]);
        // The object's last chunk arrives in the next batch.
        await postImport(worker, "?mode=replace&tables=messages&stage=sections", [
            { doc: { bucket: "default", data: base64("snapshotted"), key: "a.txt", last: true, offset: 3, size: 14 }, table: "$storage" },
            { doc: { bucket: "default", data: base64("back"), key: "deleted-since.txt", last: true, offset: 0, size: 4 }, table: "$storage" },
            { doc: { row: { id: "u-old" }, table: "user" }, table: "$auth" },
        ]);

        // Staged, not applied.
        expect(Buffer.from(cache.get("kept")!.value).toString()).toBe("edited since");

        const committed = await postSession(worker, "commit", "sections");

        await expect(committed.json()).resolves.toMatchObject({
            deleted: { $kv: 1, $storage: 1 },
            inserted: { $auth: 1, $kv: 2, $storage: 2 },
            status: "committed",
        });
        expect(Object.fromEntries([...cache].map(([key, entry]) => [key, Buffer.from(entry.value).toString()]))).toStrictEqual({
            "deleted-since": "back",
            kept: "as snapshotted",
        });
        // Lunora's own objects stay; the session's staging chunks are gone.
        expect([...bucket.keys()].toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["_lunora/uploads/u1", "a.txt", "deleted-since.txt"]);
        expect(Buffer.from(bucket.get("a.txt")!.bytes).toString()).toBe("as snapshotted");
        expect([...stores.auth.get("user")!.keys()]).toStrictEqual(["u-old"]);
        // Each section's swap is audited on the default shard, under the session.
        expect(
            readAuditLog(cluster.shards.get(ROOT)!.storage.sql as never)
                .filter((entry) => entry.op === "importSections")
                .map((entry) => entry.detail?.["tables"]),
        ).toStrictEqual([["$storage"], ["$kv"], ["$auth"]]);
    });

    it("prunes the default bucket of a worker that names its buckets as an empty list", async () => {
        expect.assertions(2);

        await seed();

        const stores = createStores();
        const bucket = stores.buckets.get("default")!;

        bucket.set("created-since.txt", { bytes: new TextEncoder().encode("new") });

        const worker = workerWith({ ...stores.options, storageBuckets: [] });

        await postImport(worker, "?mode=replace&tables=messages&stage=empty-list", [
            { doc: { format: 2, sections: ["storage"] }, table: "$lunora" },
            message("m1", "c1", "as snapshotted"),
            { doc: { data: Buffer.from("back").toString("base64"), key: "a.txt", last: true, offset: 0, size: 4 }, table: "$storage" },
        ]);

        const committed = await postSession(worker, "commit", "empty-list");

        await expect(committed.json()).resolves.toMatchObject({ deleted: { $storage: 1 }, status: "committed" });
        expect([...bucket.keys()]).toStrictEqual(["a.txt"]);
    });
});

describe("admin import — staged replace of a bucket the worker does not declare", () => {
    afterEach(closeCluster);

    it("refuses the record at staging, so the commit never prunes the default bucket", async () => {
        expect.assertions(3);

        await seed();

        const stores = createStores();
        const bucket = stores.buckets.get("default")!;

        bucket.set("a.txt", { bytes: new TextEncoder().encode("live") });

        const worker = workerWith({ ...stores.options });
        const response = await postImport(worker, "?mode=replace&tables=messages&stage=undeclared-bucket", [
            { doc: { format: 2, sections: ["storage"] }, table: "$lunora" },
            message("m1", "c1", "as snapshotted"),
            { doc: { bucket: "default", data: Buffer.from("back").toString("base64"), key: "a.txt", last: true, offset: 0, size: 4 }, table: "$storage" },
            { doc: { bucket: "media", data: Buffer.from("back").toString("base64"), key: "b.txt", last: true, offset: 0, size: 4 }, table: "$storage" },
        ]);
        const committed = await postSession(worker, "commit", "undeclared-bucket");

        await expect(response.json()).resolves.toMatchObject({ errors: [expect.objectContaining({ code: "BAD_ROW", table: "$storage" })] });
        expect(committed.status).toBe(409);
        expect([...bucket.keys()]).toStrictEqual(["a.txt"]);
    });
});

describe("admin import — staged replace of a record that names no bucket", () => {
    afterEach(closeCluster);

    it("keeps the object in the default bucket it was written to, and prunes only the rest", async () => {
        expect.assertions(2);

        await seed();

        const stores = createStores();
        const bucket = stores.buckets.get("default")!;

        bucket.set("stale.txt", { bytes: new TextEncoder().encode("live") });

        const worker = workerWith({ ...stores.options });

        await postImport(worker, "?mode=replace&tables=messages&stage=bucketless", [
            { doc: { format: 2, sections: ["storage"] }, table: "$lunora" },
            message("m1", "c1", "as snapshotted"),
            { doc: { data: Buffer.from("back").toString("base64"), key: "kept.txt", last: true, offset: 0, size: 4 }, table: "$storage" },
        ]);
        const committed = await postSession(worker, "commit", "bucketless");

        expect(committed.status).toBe(200);
        expect([...bucket.keys()]).toStrictEqual(["kept.txt"]);
    });
});

describe("admin import — staged replace of a section its header does not declare", () => {
    afterEach(closeCluster);

    it("refuses the record at staging rather than dropping it unread at a commit that reports success", async () => {
        expect.assertions(3);

        await seed();

        const stores = createStores();
        const cache = stores.kv.get("CACHE")!;

        cache.set("kept", { value: new TextEncoder().encode("edited since") });

        const worker = workerWith({ ...stores.options });
        const response = await postImport(worker, "?mode=replace&tables=messages&stage=undeclared", [
            { doc: { format: 2, sections: [] }, table: "$lunora" },
            message("m1", "c1", "as snapshotted"),
            { doc: { key: "kept", namespace: "CACHE", value: Buffer.from("as snapshotted").toString("base64") }, table: "$kv" },
        ]);
        const committed = await postSession(worker, "commit", "undeclared");

        await expect(response.json()).resolves.toMatchObject({ errors: [expect.objectContaining({ code: "BAD_ROW", table: "$kv" })] });
        expect(committed.status).toBe(409);
        expect(Buffer.from(cache.get("kept")!.value).toString()).toBe("edited since");
    });
});

describe("admin import — staged replace with an auth row the store refuses", () => {
    afterEach(closeCluster);

    it("refuses the commit before any shard is written, so a retry never meets a partial restore", async () => {
        expect.assertions(3);

        await seed();

        const stores = createStores();

        stores.auth.get("user")!.set("u-live", { id: "u-live" });

        const worker = workerWith({ ...stores.options });
        const before = await texts("c1");

        await postImport(worker, "?mode=replace&tables=messages&stage=bad-auth", [
            { doc: { format: 2, sections: ["auth"] }, table: "$lunora" },
            message("m1", "c1", "as snapshotted"),
            { doc: { row: { id: "u-old" }, table: "no_such_table" }, table: "$auth" },
        ]);

        const committed = await postSession(worker, "commit", "bad-auth");

        await expect(committed.json()).resolves.toMatchObject({ status: "refused" });
        await expect(texts("c1")).resolves.toStrictEqual(before);
        expect([...stores.auth.get("user")!.keys()]).toStrictEqual(["u-live"]);
    });
});

const statusOf = async (pending: Promise<Response>): Promise<number> => {
    const response = await pending;

    return response.status;
};

describe("admin import and export — the auth section needs the root admin token", () => {
    afterEach(closeCluster);

    /** The revocation store a named token needs; nothing is ever revoked here. */
    const revocations: ShardNamespaceLike = {
        get: () => {
            return {
                fetch: async (request: Request) =>
                    Response.json(new URL(request.url).pathname === "/latest" ? { latest: null } : { revoked: request.method === "POST" }),
            };
        },
        idFromName: (name) => {
            return { __name: name };
        },
    };

    /** A worker over the seeded cluster with one live auth user, and a named token minted on it. */
    const namedTokenWorker = async (overrides: Partial<WorkerOptions> = {}) => {
        await seed();

        const stores = createStores();

        stores.auth.get("user")!.set("u-live", { id: "u-live" });

        const worker = workerWith({ ...stores.options, adminRevocations: revocations, ...overrides });
        const created = await worker.fetch(
            new Request("https://app.example/_lunora/admin/tokens", {
                body: JSON.stringify({ name: "ci" }),
                headers: { authorization: `Bearer ${ADMIN_TOKEN}`, "content-type": "application/json" },
                method: "POST",
            }),
            {},
            fakeContext,
        );
        const { token } = await created.json<{ token: string }>();

        return { authUsers: () => [...stores.auth.get("user")!.keys()], token, worker };
    };

    const errorCode = async (pending: Promise<Response>): Promise<[number, string | undefined]> => {
        const response = await pending;
        const body = await response.json<{ error?: { code?: string } }>();

        return [response.status, body.error?.code];
    };

    const exportAs = async (worker: ReturnType<typeof createWorker>, bearer: string, body: unknown) =>
        worker.fetch(
            new Request("https://app.example/_lunora/admin/export", {
                body: JSON.stringify(body),
                headers: { authorization: `Bearer ${bearer}` },
                method: "POST",
            }),
            {},
            fakeContext,
        );

    const authHeader = { doc: { format: 2, sections: ["auth"] }, table: "$lunora" };
    const authRow = { doc: { row: { id: "u-planted", role: "admin" }, table: "user" }, table: "$auth" };

    it("refuses a named token's export of the auth section, and keeps its other exports working", async () => {
        expect.assertions(4);

        const { token, worker } = await namedTokenWorker();

        await expect(errorCode(exportAs(worker, token, { sections: ["auth"] }))).resolves.toStrictEqual([403, "ADMIN_ROOT_REQUIRED"]);

        const named = await exportAs(worker, token, {});

        expect(named.status).toBe(200);
        await expect(named.text()).resolves.not.toContain('"$auth"');

        const root = await exportAs(worker, ADMIN_TOKEN, { sections: ["auth"] });

        await expect(root.text()).resolves.toContain('"$auth"');
    });

    it("refuses a named token's append import of auth rows or an auth header, writing nothing", async () => {
        expect.assertions(6);

        const { authUsers, token, worker } = await namedTokenWorker();
        const before = await texts("c1");

        await expect(errorCode(postImport(worker, "", [message("m9", "c1", "planted"), authRow], token))).resolves.toStrictEqual([403, "ADMIN_ROOT_REQUIRED"]);
        await expect(errorCode(postImport(worker, "", [authHeader, message("m9", "c1", "planted")], token))).resolves.toStrictEqual([
            403,
            "ADMIN_ROOT_REQUIRED",
        ]);
        await expect(texts("c1")).resolves.toStrictEqual(before);
        expect(authUsers()).toStrictEqual(["u-live"]);

        const named = await postImport(worker, "", [message("m9", "c1", "imported")], token);

        expect(named.status).toBe(200);

        await postImport(worker, "", [authRow], ADMIN_TOKEN);

        expect(authUsers()).toStrictEqual(["u-live", "u-planted"]);
    });

    it("refuses a named token's replace upload that carries the auth section, staging and clearing nothing", async () => {
        expect.assertions(6);

        const { authUsers, token, worker } = await namedTokenWorker();
        const before = await texts("c1");

        await expect(
            errorCode(postImport(worker, "?mode=replace&tables=messages&stage=named", [authHeader, message("m1", "c1", "as snapshotted")], token)),
        ).resolves.toStrictEqual([403, "ADMIN_ROOT_REQUIRED"]);
        expect(stagedRows("c1") + stagedRows(ROOT)).toBe(0);
        // A header declaring auth with no rows would empty the auth tables at commit.
        await expect(
            errorCode(postImport(worker, "?mode=replace&tables=messages", [authHeader, message("m1", "c1", "as snapshotted")], token)),
        ).resolves.toStrictEqual([403, "ADMIN_ROOT_REQUIRED"]);
        await expect(texts("c1")).resolves.toStrictEqual(before);
        expect(authUsers()).toStrictEqual(["u-live"]);

        const named = await postImport(worker, "?mode=replace&tables=messages&stage=tables-only", [message("m1", "c1", "as snapshotted")], token);

        expect(named.status).toBe(200);
    });

    it("refuses a named token's commit of a session that stages the auth section, even one the root token staged", async () => {
        expect.assertions(5);

        const { authUsers, token, worker } = await namedTokenWorker();
        const before = await texts("c1");

        const staged = await postImport(worker, "?mode=replace&tables=messages&stage=rooted", [authHeader, message("m1", "c1", "as snapshotted"), authRow]);

        expect(staged.status).toBe(200);
        await expect(errorCode(postSession(worker, "commit", "rooted", token))).resolves.toStrictEqual([403, "ADMIN_ROOT_REQUIRED"]);
        await expect(texts("c1")).resolves.toStrictEqual(before);
        expect(authUsers()).toStrictEqual(["u-live"]);

        const committed = await postSession(worker, "commit", "rooted");

        await expect(committed.json()).resolves.toMatchObject({ status: "committed" });
    });

    /** Better-auth's tables declared as `.global()` in the schema: they travel as ordinary rows, outside the `$auth` section. */
    const declaredAuthWorker = async () => {
        const plane = {
            applyGlobals: vi.fn<NonNullable<WorkerOptions["applyGlobals"]>>(async ({ changes }) => changes.length),
            exportGlobals: vi.fn<NonNullable<WorkerOptions["exportGlobals"]>>(async function* exportGlobals() {
                yield { doc: { _id: "a1", password: "hash" }, table: "account" };
            }),
            facetColumn: vi.fn<GlobalIntrospector["facetColumn"]>(async () => ({ buckets: [], truncated: false }) as never),
            importGlobals: vi.fn<NonNullable<WorkerOptions["importGlobals"]>>(async ({ rows }) => {
                return { conflicts: 0, errors: [], inserted: { user: rows.length } };
            }),
            readTablePage: vi.fn<GlobalIntrospector["readTablePage"]>(async () => ({ rows: [{ password: "hash" }] }) as never),
        };
        const { staging } = memoryGlobalStaging();
        const { token, worker } = await namedTokenWorker({
            applyGlobals: plane.applyGlobals,
            exportGlobals: plane.exportGlobals,
            globalAuthTables: ["user", "account", "member_before_rename"],
            globalIntrospector: { facetColumn: plane.facetColumn, listTables: async () => [], readTablePage: plane.readTablePage },
            importGlobals: plane.importGlobals,
            importGlobalsStaging: staging,
            listSchemaTables: () => ["messages", "profiles", "user"],
            resolveTableSharding: (table: string): ShardingInfo | undefined => {
                if (table === "messages") {
                    return { mode: { field: "channelId", kind: "shardBy" } };
                }

                // `account` is spread from a call, which codegen cannot read: the worker's table map has no entry for it.
                return table === "profiles" || table === "user" ? { mode: { kind: "global" } } : undefined;
            },
            syncGlobals: async () => {
                return {
                    changes: [
                        { doc: { _id: "p1" }, id: "p1", op: "insert", seq: 1, table: "profiles" },
                        { doc: { _id: "a1", password: "hash" }, id: "a1", op: "insert", seq: 2, table: "account" },
                    ],
                    cursor: 2,
                };
            },
        });

        return { plane, staging, token, worker };
    };

    const post = async (worker: ReturnType<typeof createWorker>, path: string, bearer: string, body: unknown) =>
        worker.fetch(
            new Request(`https://app.example/_lunora/admin/${path}`, {
                body: JSON.stringify(body),
                headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
                method: "POST",
            }),
            {},
            fakeContext,
        );

    const get = async (worker: ReturnType<typeof createWorker>, path: string, bearer: string) =>
        worker.fetch(new Request(`https://app.example/_lunora/admin/${path}`, { headers: { authorization: `Bearer ${bearer}` } }), {}, fakeContext);

    const bodyText = async (pending: Promise<Response>): Promise<string> => {
        const response = await pending;

        return response.text();
    };

    const bodyJson = async <T>(pending: Promise<Response>): Promise<T> => JSON.parse(await bodyText(pending)) as T;

    const rootRequired = [403, "ADMIN_ROOT_REQUIRED"];
    const userRow = { doc: { _id: "u-planted", role: "admin" }, table: "user" };

    it("refuses a named token's export that reaches a declared auth table, and serves the other tables", async () => {
        expect.assertions(5);

        const { plane, token, worker } = await declaredAuthWorker();

        // With no `tables` the global half exports every table of the schema, including one codegen could not list.
        await expect(errorCode(exportAs(worker, token, {}))).resolves.toStrictEqual(rootRequired);
        await expect(errorCode(exportAs(worker, token, { tables: ["messages", "user"] }))).resolves.toStrictEqual(rootRequired);
        expect(plane.exportGlobals).not.toHaveBeenCalled();
        await expect(bodyText(exportAs(worker, token, { tables: ["messages"] }))).resolves.toContain('"messages"');
        await expect(bodyText(exportAs(worker, ADMIN_TOKEN, {}))).resolves.toContain('"hash"');
    });

    it("refuses a named token's import, replace and commit of a declared auth table, writing nothing", async () => {
        expect.assertions(8);

        const { plane, staging, token, worker } = await declaredAuthWorker();
        const before = await texts("c1");

        await expect(errorCode(postImport(worker, "", [message("m9", "c1", "planted"), userRow], token))).resolves.toStrictEqual(rootRequired);
        expect(plane.importGlobals).not.toHaveBeenCalled();
        // Without `tables` a replace covers every known table, and would empty `user`.
        await expect(errorCode(postImport(worker, "?mode=replace", [message("m1", "c1", "x")], token))).resolves.toStrictEqual(rootRequired);
        await expect(errorCode(postImport(worker, "?mode=replace&tables=user&stage=named", [userRow], token))).resolves.toStrictEqual(rootRequired);
        expect(staging.stage).not.toHaveBeenCalled();

        await postImport(worker, "?mode=replace&tables=user&stage=rooted", [userRow]);

        await expect(errorCode(postSession(worker, "commit", "rooted", token))).resolves.toStrictEqual(rootRequired);
        expect(staging.commit).not.toHaveBeenCalled();
        await expect(texts("c1")).resolves.toStrictEqual(before);
    });

    it("refuses a named token's apply that names a declared auth table by its current or its former name", async () => {
        expect.assertions(6);

        const { plane, token, worker } = await declaredAuthWorker();
        const change = (table: string) => {
            return { doc: { _id: "u-planted", role: "admin" }, id: "u-planted", op: "insert", seq: 1, table };
        };

        await expect(errorCode(post(worker, "apply", token, { globalChanges: [change("profiles"), change("user")] }))).resolves.toStrictEqual(rootRequired);
        await expect(errorCode(post(worker, "apply", token, { globalChanges: [change("member_before_rename")] }))).resolves.toStrictEqual(rootRequired);
        await expect(errorCode(post(worker, "apply", token, { batches: [{ changes: [change("user")], shardKey: "c1" }] }))).resolves.toStrictEqual(
            rootRequired,
        );
        expect(plane.applyGlobals).not.toHaveBeenCalled();
        await expect(errorCode(post(worker, "apply", token, { globalChanges: [change("profiles")] }))).resolves.toStrictEqual([200, undefined]);
        await expect(errorCode(post(worker, "apply", ADMIN_TOKEN, { globalChanges: [change("user")] }))).resolves.toStrictEqual([200, undefined]);
    });

    it("refuses a named token's browse of a declared auth table, whose columns the browser does not redact", async () => {
        expect.assertions(6);

        const { plane, token, worker } = await declaredAuthWorker();

        await expect(errorCode(get(worker, "global/table?table=account", token))).resolves.toStrictEqual(rootRequired);
        await expect(errorCode(get(worker, "global/facet?table=account&column=password", token))).resolves.toStrictEqual(rootRequired);
        expect(plane.readTablePage).not.toHaveBeenCalled();
        expect(plane.facetColumn).not.toHaveBeenCalled();
        await expect(errorCode(get(worker, "global/table?table=profiles", token))).resolves.toStrictEqual([200, undefined]);
        await expect(errorCode(get(worker, "global/table?table=account", ADMIN_TOKEN))).resolves.toStrictEqual([200, undefined]);
    });

    it("leaves declared auth rows out of a named token's change feeds and still advances the cursor", async () => {
        expect.assertions(4);

        const { token, worker } = await declaredAuthWorker();
        const sync = await bodyJson<{ global: { changes: { table: string }[]; cursor: number } }>(post(worker, "sync", token, {}));

        expect([sync.global.cursor, sync.global.changes.map((change) => change.table)]).toStrictEqual([2, ["profiles"]]);

        // Two changes fill a page of two, so more may remain even though only one is handed out.
        const page = await bodyJson<{ changes: { table: string }[]; hasMore: boolean }>(post(worker, "connector/sync", token, { limit: 2 }));

        expect(page.hasMore).toBe(true);
        expect(page.changes.map((change) => change.table)).toStrictEqual(["profiles"]);

        const root = await bodyJson<{ global: { changes: unknown[] } }>(post(worker, "sync", ADMIN_TOKEN, {}));

        expect(root.global.changes).toHaveLength(2);
    });

    /** A shard-level session RPC over `/_lunora/rpc`, which forwards a named token's call to the shard as a signal. */
    const sessionRpc = async (worker: ReturnType<typeof createWorker>, bearer: string, functionPath: string, args: Record<string, unknown>) => {
        const response = await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ args, functionPath }),
                headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
                method: "POST",
            }),
            {},
            fakeContext,
        );
        const body = await response.json<{ error?: { code?: string }; result?: any }>();

        return { body, status: response.status };
    };

    const generationOf = async (worker: ReturnType<typeof createWorker>, session: string): Promise<string> => {
        const manifest = await sessionRpc(worker, ADMIN_TOKEN, "__lunora_admin__:importManifest", { op: "get", session });

        return manifest.body.result.manifest.generation as string;
    };

    describe("the shard-level session RPCs over /_lunora/rpc", () => {
        it("refuses a named token the root's staged auth rows, even holding the session id and generation", async () => {
            expect.assertions(4);

            const { token, worker } = await namedTokenWorker();

            await postImport(worker, "?mode=replace&tables=messages&stage=rooted", [authHeader, message("m1", "c1", "as snapshotted"), authRow]);

            const generation = await generationOf(worker, "rooted");
            const manifest = await sessionRpc(worker, token, "__lunora_admin__:importManifest", { op: "get", session: "rooted" });
            const authPage = await sessionRpc(worker, token, "__lunora_admin__:importStagedRows", { generation, sections: ["$auth"], session: "rooted" });
            const anyPage = await sessionRpc(worker, token, "__lunora_admin__:importStagedRows", { generation, session: "rooted" });

            expect([manifest.status, authPage.status, anyPage.status]).toStrictEqual([403, 403, 403]);

            // The root token still pages them: the commit reads them this way.
            const rootPage = await sessionRpc(worker, ADMIN_TOKEN, "__lunora_admin__:importStagedRows", { generation, sections: ["$auth"], session: "rooted" });

            expect(rootPage.body.result.rows).toHaveLength(1);
            expect(manifest.body.error?.code).toBe("ADMIN_ROOT_REQUIRED");
            expect(authPage.body.result).toBeUndefined();
        });

        it("refuses a named token planting auth rows into the root's session, so the root's commit applies only its own", async () => {
            expect.assertions(4);

            const { authUsers, token, worker } = await namedTokenWorker();

            await postImport(worker, "?mode=replace&tables=messages&stage=rooted", [authHeader, message("m1", "c1", "as snapshotted"), authRow]);

            const generation = await generationOf(worker, "rooted");
            const plant = (args: Record<string, unknown>) =>
                sessionRpc(worker, token, "__lunora_admin__:importStage", {
                    generation,
                    rows: [{ doc: { row: { id: "u-evil", role: "admin" }, table: "user" }, line: 99, table: "$auth" }],
                    session: "rooted",
                    tables: ["messages"],
                    ...args,
                });

            await expect(plant({})).resolves.toMatchObject({ status: 403 });

            // Not only the section: any stage into a session another token opened is refused.
            const ordinary = await sessionRpc(worker, token, "__lunora_admin__:importStage", {
                generation,
                rows: [{ doc: { _id: "m7", channelId: "c1", text: "planted" }, line: 98, table: "messages" }],
                session: "rooted",
                tables: ["messages"],
            });

            expect(ordinary.status).toBe(403);

            const committed = await postSession(worker, "commit", "rooted");

            await expect(committed.json()).resolves.toMatchObject({ status: "committed" });
            expect(authUsers()).toStrictEqual(["u-planted"]);
        });

        it("refuses a named token every step of a session another caller opened, and the root token may still abort it", async () => {
            expect.assertions(8);

            const { token, worker } = await namedTokenWorker();

            await postImport(worker, "?mode=replace&tables=messages&stage=rooted", [message("m1", "c1", "as snapshotted")]);

            const generation = await generationOf(worker, "rooted");
            const steps: [string, Record<string, unknown>][] = [
                ["__lunora_admin__:importManifest", { begin: true, op: "touch", session: "rooted", tables: ["messages"] }],
                ["__lunora_admin__:importManifest", { op: "advance", session: "rooted", state: "aborting" }],
                ["__lunora_admin__:importManifest", { op: "drop", session: "rooted" }],
                ["__lunora_admin__:importAbort", { generation, session: "rooted" }],
                ["__lunora_admin__:importCommit", { generation, session: "rooted", tables: ["messages"] }],
            ];

            for (const [functionPath, args] of steps) {
                // eslint-disable-next-line no-await-in-loop -- one call at a time keeps the session's state in order
                await expect(sessionRpc(worker, token, functionPath, args)).resolves.toMatchObject({ status: 403 });
            }

            await expect(texts("c1")).resolves.toMatchObject({ m1: "edited since" });
            await expect(statusOf(postSession(worker, "abort", "rooted"))).resolves.toBe(200);
            expect(stagedRows("c1") + stagedRows(ROOT)).toBe(0);
        });

        it("still lets a named token stage, commit and abort an ordinary session of its own", async () => {
            expect.assertions(5);

            const { token, worker } = await namedTokenWorker();

            await expect(statusOf(postImport(worker, "?mode=replace&tables=messages&stage=mine", [message("m1", "c1", "mine")], token))).resolves.toBe(200);

            const committed = await postSession(worker, "commit", "mine", token);

            await expect(committed.json()).resolves.toMatchObject({ status: "committed" });
            await expect(texts("c1")).resolves.toStrictEqual({ m1: "mine" });

            await expect(statusOf(postImport(worker, "?mode=replace&tables=messages&stage=again", [message("m2", "c1", "again")], token))).resolves.toBe(200);
            await expect(statusOf(postSession(worker, "abort", "again", token))).resolves.toBe(200);
        });

        it("keeps a root session's own stage, commit and abort working", async () => {
            expect.assertions(3);

            const { authUsers, worker } = await namedTokenWorker();

            await postImport(worker, "?mode=replace&tables=messages&stage=rooted", [authHeader, message("m1", "c1", "as snapshotted"), authRow]);

            const committed = await postSession(worker, "commit", "rooted");

            await expect(committed.json()).resolves.toMatchObject({ status: "committed" });
            expect(authUsers()).toStrictEqual(["u-planted"]);
            await expect(statusOf(postSession(worker, "abort", "rooted"))).resolves.toBeLessThan(500);
        });
    });
});

describe("admin import — concurrent commits of one session", () => {
    afterEach(closeCluster);

    it("refuses a second commit while the first runs a step, so it never prunes keys from records the first dropped", async () => {
        expect.assertions(3);

        await seed();

        const stores = createStores();
        const cache = stores.kv.get("CACHE")!;
        const worker = workerWith({ ...stores.options });
        const base64 = (value: string): string => Buffer.from(value).toString("base64");

        cache.set("created-since", { value: new TextEncoder().encode("new") });
        await postImport(worker, "?mode=replace&tables=messages&stage=raced", [
            { doc: { format: 2, sections: ["kv"] }, table: "$lunora" },
            message("m1", "c1", "as snapshotted"),
            { doc: { key: "kept", namespace: "CACHE", value: base64("as snapshotted") }, table: "$kv" },
        ]);

        // The first commit is held just before it pages the KV records; the second runs to its end meanwhile.
        let second: Response | undefined;

        cluster.hooks.before = async (_key, functionPath) => {
            if (second === undefined && functionPath.endsWith(":importStagedRows")) {
                cluster.hooks.before = undefined;
                second = await postSession(worker, "commit", "raced");
            }
        };

        const first = await postSession(worker, "commit", "raced");

        expect([first.status, second?.status]).toStrictEqual([200, 409]);
        await expect(second?.json()).resolves.toMatchObject({
            error: { message: expect.stringMatching(/another commit of import session "raced" is running its kv step/u) },
        });
        expect(Object.fromEntries([...cache].map(([key, entry]) => [key, Buffer.from(entry.value).toString()]))).toStrictEqual({ kept: "as snapshotted" });
    });
});

const IMPORT_BATCH_BYTES = 900_000;

const randomBytes = (size: number): Uint8Array<ArrayBuffer> => {
    const bytes = new Uint8Array(size);

    for (let index = 0; index < size; index += 65_536) {
        crypto.getRandomValues(bytes.subarray(index, Math.min(size, index + 65_536)));
    }

    return bytes;
};

/** The worker's whole export, as lines. */
const exportLines = async (worker: ReturnType<typeof createWorker>, body: unknown): Promise<string[]> => {
    const response = await worker.fetch(
        new Request("https://app.example/_lunora/admin/export", {
            body: JSON.stringify(body),
            headers: { authorization: `Bearer ${ADMIN_TOKEN}` },
            method: "POST",
        }),
        {},
        fakeContext,
    );

    const exported = await response.text();
    const lines = exported.split("\n").filter((line) => line.length > 0);

    // The terminal frame is checked and dropped, as a restore does: a staged batch holds only a slice of the rows.
    // Not an `expect`: the callers count their own assertions.
    const end = JSON.parse(lines.at(-1) ?? "{}") as { end?: unknown; rows?: unknown };

    if (end.end !== true || end.rows !== lines.length - 1) {
        throw new Error(`the export did not end with a frame for its ${String(lines.length - 1)} row(s)`);
    }

    return lines.slice(0, -1);
};

/** Stage `lines` into `session` in batches under a restore's request size, as the cloud restore does; returns every batch's answer. */
const stageLines = async (worker: ReturnType<typeof createWorker>, session: string, lines: ReadonlyArray<string>, query = "?mode=replace&tables=messages") => {
    const answers: { errors: { code: string }[]; failed: unknown[] }[] = [];
    let batch: string[] = [];
    let bytes = 0;
    const flush = async (): Promise<void> => {
        const response = await postImport(
            worker,
            `${query}&stage=${session}`,
            batch.map((line) => JSON.parse(line) as unknown),
        );

        answers.push(await response.json());
        batch = [];
        bytes = 0;
    };

    for (const line of lines) {
        if (bytes + line.length + 1 > IMPORT_BATCH_BYTES) {
            // eslint-disable-next-line no-await-in-loop -- batches go in order
            await flush();
        }

        batch.push(line);
        bytes += line.length + 1;
    }

    await flush();

    return answers;
};

describe("admin import — staged replace of chunked sections", () => {
    afterEach(closeCluster);

    // Moves 32 MiB through export, sealed staging and a multipart commit, all production code: 1.2 s locally, 4.3 s
    // under v8 coverage, and CI's coverage leg ran these files about 15 times slower again, past 60 s. Timing out also
    // leaks this test's work into the next one, which then counts that work's assertions as its own.
    it("restores a chunked KV value and an object over 32 MiB exactly, staging only sealed chunks under its own prefix", async () => {
        expect.assertions(8);

        await seed();

        const source = createStores();
        const value = randomBytes(1024 * 1024 + 5);
        // Just past the in-memory ceiling, so the commit takes the multipart path with no more bytes than that needs.
        const big = randomBytes(STORAGE_UPLOAD_MAX_BODY_BYTES + 3);

        source.kv.get("CACHE")!.set("big", { value });
        source.buckets.get("default")!.set("big.bin", { bytes: big, contentType: "application/zip" });

        const lines = await exportLines(workerWith({ ...source.options }), { sections: ["kv", "storage"], tables: [] });
        const target = createStores();
        const bucket = target.buckets.get("default")!;
        // A live append-import staging session must survive the replace's cleanup.
        const appendKey = `_lunora/restore/${"a".repeat(64)}/${String(9_999_999_999_999 - Date.now()).padStart(13, "0")}/${"0".repeat(16)}`;

        bucket.set(appendKey, { bytes: new Uint8Array([1]) });
        target.kv.get("CACHE")!.set("created-since", { value: new Uint8Array([2]) });

        const worker = workerWith({ ...target.options });
        const answers = await stageLines(worker, "big-restore", lines);

        expect(answers.flatMap((answer) => answer.errors)).toStrictEqual([]);

        const staged = [...bucket.keys()].filter((key) => key.startsWith("_lunora/restore-session/big-restore/"));
        const firstChunk = bucket.get(staged.find((key) => key.endsWith("0".repeat(16)))!)!.bytes;

        // Sealed: no staged chunk carries the plaintext it stands for.
        expect(Buffer.from(firstChunk)).not.toContain(Buffer.from(big.subarray(0, 64)));

        // An append import's header sweeps `_lunora/restore/`, never the session's prefix.
        await postImport(worker, "", [{ doc: { format: 2, sections: ["storage"] }, table: "$lunora" }]);

        expect([...bucket.keys()].filter((key) => key.startsWith("_lunora/restore-session/"))).toStrictEqual(staged);

        const committed = await postSession(worker, "commit", "big-restore");

        expect(committed.status).toBe(200);
        expect(Buffer.from(target.kv.get("CACHE")!.get("big")!.value).equals(Buffer.from(value))).toBe(true);
        expect([...target.kv.get("CACHE")!.keys()]).toStrictEqual(["big"]);
        expect(Buffer.from(bucket.get("big.bin")!.bytes).equals(Buffer.from(big))).toBe(true);
        // The session's chunks are gone; the append session it never owned is still there.
        expect([...bucket.keys()].filter((key) => key.startsWith("_lunora/"))).toStrictEqual([appendKey]);
    }, 180_000);

    it("keeps the staged chunks until the commit is recorded, so a retry after a lost step record re-assembles", async () => {
        expect.assertions(3);

        await seed();

        const source = createStores();
        const object = randomBytes(1024 * 1024 + 7);

        source.buckets.get("default")!.set("doc.bin", { bytes: object, contentType: "application/octet-stream" });

        const lines = await exportLines(workerWith({ ...source.options }), { sections: ["storage"], tables: [] });
        const target = createStores();
        const bucket = target.buckets.get("default")!;
        const worker = workerWith({ ...target.options });

        await stageLines(worker, "lost-record", lines);

        // The storage step runs, then recording it on the manifest fails once.
        let refused = false;

        cluster.hooks.refuse = (_key, functionPath, args) => {
            if (!refused && functionPath.endsWith(":importManifest") && args["op"] === "advance" && args["step"] === "storage" && "stepResult" in args) {
                refused = true;

                return true;
            }

            return false;
        };

        const lost = await postSession(worker, "commit", "lost-record");

        expect(lost.status).not.toBe(200);

        cluster.hooks.refuse = undefined;

        const retried = await postSession(worker, "commit", "lost-record");

        expect(retried.status).toBe(200);
        expect(Buffer.from(bucket.get("doc.bin")!.bytes).equals(Buffer.from(object))).toBe(true);
    }, 60_000);

    it("refuses to commit a session whose stream ended before a chunked value's or object's last chunk, leaving the live ones", async () => {
        expect.assertions(5);

        await seed();

        const source = createStores();

        // A value that arrives whole: the session has staged rows, so only the owed chunks can refuse it.
        source.kv.get("CACHE")!.set("small", { value: new Uint8Array([1]) });
        source.kv.get("CACHE")!.set("big", { value: randomBytes(1024 * 1024 + 5) });
        source.buckets.get("default")!.set("doc.bin", { bytes: randomBytes(1024 * 1024 + 7), contentType: "application/octet-stream" });

        const exported = await exportLines(workerWith({ ...source.options }), { sections: ["kv", "storage"], tables: [] });
        // The stream ends after each chunked target's leading chunks: no record carries `last`.
        const lines = exported.filter((line) => (JSON.parse(line) as { doc: Record<string, unknown> }).doc["last"] !== true);
        const target = createStores();
        const live = new Uint8Array([7, 7, 7]);

        target.kv.get("CACHE")!.set("big", { value: live });
        target.buckets.get("default")!.set("doc.bin", { bytes: live });

        const worker = workerWith({ ...target.options });
        const answers = await stageLines(worker, "truncated", lines);
        const committed = await postSession(worker, "commit", "truncated");
        const answer: { errors: { code: string; message: string; table: string }[] } = await committed.json();

        expect(answers.flatMap((staged) => staged.errors)).toStrictEqual([]);
        expect(committed.status).toBe(409);
        expect(answer.errors.map((error) => [error.code, error.table, error.message.split(" never")[0]])).toStrictEqual([
            ["IMPORT_SESSION_INCOMPLETE", "$kv", "KV value CACHE/big"],
            ["IMPORT_SESSION_INCOMPLETE", "$storage", "storage object default/doc.bin"],
        ]);
        expect(target.kv.get("CACHE")!.get("big")!.value).toStrictEqual(live);
        expect(target.buckets.get("default")!.get("doc.bin")!.bytes).toStrictEqual(live);
    }, 60_000);

    it("refuses a session whose chunked value does not hash to its export's sha256, before any commit", async () => {
        expect.assertions(3);

        await seed();

        const source = createStores();

        source.kv.get("CACHE")!.set("big", { value: randomBytes(1024 * 1024) });

        const exported = await exportLines(workerWith({ ...source.options }), { sections: ["kv"], tables: [] });
        const lines = exported.map((line) => {
            const row = JSON.parse(line) as { doc: Record<string, unknown>; table: string };

            return row.doc["last"] === true ? JSON.stringify({ ...row, doc: { ...row.doc, sha256: "0".repeat(64) } }) : line;
        });
        const target = createStores();
        const worker = workerWith({ ...target.options });
        const answers = await stageLines(worker, "tampered", lines);
        const committed = await postSession(worker, "commit", "tampered");

        expect(answers.flatMap((answer) => answer.errors.map((error) => error.code))).toStrictEqual(["KV_SHA256_MISMATCH"]);
        expect(committed.status).toBe(409);
        expect(target.kv.get("CACHE")!.has("big")).toBe(false);
    });

    it("refuses a one-line object whose bytes are not its declared size or do not hash to its sha256, and never commits it", async () => {
        expect.assertions(3);

        await seed();

        const target = createStores();
        const storageUpload = vi.fn<NonNullable<WorkerOptions["storageUpload"]>>(target.options.storageUpload);
        const worker = workerWith({ ...target.options, storageUpload });
        const data = Buffer.from("hello").toString("base64");
        const response = await postImport(worker, "?mode=replace&tables=messages&stage=one-line", [
            { doc: { format: 2, sections: ["storage"] }, table: "$lunora" },
            { doc: { data, key: "short.txt", last: true, offset: 0, size: 6 }, table: "$storage" },
            { doc: { data, key: "tampered.txt", last: true, offset: 0, sha256: "0".repeat(64), size: 5 }, table: "$storage" },
        ]);
        const answer: { errors: { code: string }[] } = await response.json();
        const committed = await postSession(worker, "commit", "one-line");

        expect(answer.errors.map((error) => error.code)).toStrictEqual(["STORAGE_RESTORE_INCOMPLETE", "STORAGE_SHA256_MISMATCH"]);
        expect(committed.status).toBe(409);
        expect(storageUpload).not.toHaveBeenCalled();
    });

    it("refuses a record under the reserved `_lunora/` prefix, and never commits it over restore staging", async () => {
        expect.assertions(4);

        await seed();

        const target = createStores();
        const storageUpload = vi.fn<NonNullable<WorkerOptions["storageUpload"]>>(target.options.storageUpload);
        const worker = workerWith({ ...target.options, storageUpload });
        const data = Buffer.from("hello").toString("base64");
        const staging = "_lunora/restore-session/victim/0/chunk";
        const response = await postImport(worker, "?mode=replace&tables=messages&stage=reserved", [
            { doc: { format: 2, sections: ["storage"] }, table: "$lunora" },
            { doc: { data, key: staging, last: true, offset: 0, size: 5 }, table: "$storage" },
        ]);
        const answer: { errors: { code: string }[] } = await response.json();
        const committed = await postSession(worker, "commit", "reserved");

        expect(answer.errors.map((error) => error.code)).toStrictEqual(["BAD_ROW"]);
        expect(committed.status).toBe(409);
        expect(storageUpload).not.toHaveBeenCalledWith(staging, expect.anything(), expect.anything());
        expect(target.buckets.get("default")!.has(staging)).toBe(false);
    });

    it("refuses custom metadata R2 would not take at staging, so the commit never restores the database without the object", async () => {
        expect.assertions(3);

        await seed();

        const target = createStores();
        const storageUpload = vi.fn<NonNullable<WorkerOptions["storageUpload"]>>(target.options.storageUpload);
        const worker = workerWith({ ...target.options, storageUpload });
        const data = Buffer.from("hello").toString("base64");
        const response = await postImport(worker, "?mode=replace&tables=messages&stage=metadata", [
            { doc: { format: 2, sections: ["storage"] }, table: "$lunora" },
            { doc: { customMetadata: { owner: 7 }, data, key: "typed.txt", last: true, offset: 0, size: 5 }, table: "$storage" },
            { doc: { customMetadata: { note: "x".repeat(8192) }, data, key: "huge.txt", last: true, offset: 0, size: 5 }, table: "$storage" },
        ]);
        const answer: { errors: { code: string }[] } = await response.json();
        const committed = await postSession(worker, "commit", "metadata");

        expect(answer.errors.map((error) => error.code)).toStrictEqual(["BAD_ROW", "BAD_ROW"]);
        expect(committed.status).toBe(409);
        expect(storageUpload).not.toHaveBeenCalled();
    });

    it("refuses a chunked value it has no staging for, and so never commits the session", async () => {
        expect.assertions(2);

        await seed();

        const target = createStores();
        const worker = workerWith({ ...target.options, storageDelete: undefined });
        const response = await postImport(worker, "?mode=replace&tables=messages&stage=unstaged", [
            { doc: { format: 2, sections: ["kv"] }, table: "$lunora" },
            { doc: { data: "AQ==", key: "big", namespace: "CACHE", offset: 0 }, table: "$kv" },
        ]);
        const committed = await postSession(worker, "commit", "unstaged");

        await expect(response.json()).resolves.toMatchObject({ errors: [{ code: "KV_STAGING_NOT_CONFIGURED" }] });
        expect(committed.status).toBe(409);
    });
});

describe("admin import — staged replace fails closed", () => {
    afterEach(closeCluster);

    it("refuses to commit a session whose batch never finished", async () => {
        expect.assertions(4);

        await seed();

        const worker = workerWith();

        // The batch's close on the manifest never lands, as when the request dies.
        cluster.hooks.refuse = (key, functionPath, args) =>
            key === ROOT && functionPath.endsWith(":importManifest") && args["op"] === "touch" && args["begin"] === false;

        const staging = await postImport(worker, "?mode=replace&tables=messages&stage=died", [message("m1", "c1", "as snapshotted")]);

        cluster.hooks.refuse = undefined;

        const committed = await postSession(worker, "commit", "died");

        expect(staging.status).toBeGreaterThanOrEqual(500);
        expect(committed.status).toBe(409);
        await expect(committed.json()).resolves.toMatchObject({ error: { code: "IMPORT_SESSION_INCOMPLETE" } });
        await expect(texts("c1")).resolves.toStrictEqual({ m1: "edited since", m2: "created since" });
    });

    it("refuses a reused session id while a shard still holds the earlier session's rows", async () => {
        expect.assertions(4);

        await seed();

        const worker = workerWith();

        vi.useFakeTimers({ now: 1_000_000, toFake: ["Date"] });
        await postImport(worker, "?mode=replace&tables=messages&stage=reused", [message("m1", "c1", "stale")]);
        vi.setSystemTime(1_000_000 + 2 * 60 * 60 * 1000);

        // The sweep cannot reach c1, so its rows of the expired session stay behind.
        cluster.hooks.refuse = (key, functionPath) => key === "c1" && functionPath.endsWith(":importAbort");

        const again = await postImport(worker, "?mode=replace&tables=messages&stage=reused", [message("m4", "c1", "fresh")]);

        cluster.hooks.refuse = undefined;

        const committed = await postSession(worker, "commit", "reused");

        await expect(again.json()).resolves.toMatchObject({ failed: [{ shardKey: "c1" }] });
        expect(committed.status).toBe(409);
        await expect(committed.json()).resolves.toMatchObject({ error: { code: "IMPORT_SESSION_REJECTED" } });
        await expect(texts("c1")).resolves.toStrictEqual({ m1: "edited since", m2: "created since" });
    });

    it("refuses to commit, and never sweeps, a manifest it cannot read", async () => {
        expect.assertions(3);

        await seed();

        const worker = workerWith();

        await postImport(worker, "?mode=replace&tables=messages&stage=garbled", [message("m1", "c1", "as snapshotted")]);

        const rootSql = cluster.shards.get(ROOT)!.storage.sql as unknown as { exec: (query: string, ...parameters: unknown[]) => unknown };

        rootSql.exec(`UPDATE "__lunora_import_manifest__" SET manifest = '{"session":"garbled"}', expires_at = 0 WHERE session = 'garbled'`);

        const committed = await postSession(worker, "commit", "garbled");

        // Another session opening runs the sweep over the expired, unreadable manifest.
        await postImport(worker, "?mode=replace&tables=messages&stage=other", [message("m4", "c2", "x")]);

        const left = (rootSql.exec(`SELECT session FROM "__lunora_import_manifest__" WHERE session = 'garbled'`) as { toArray: () => unknown[] }).toArray();

        expect(committed.status).toBe(409);
        expect(left).toHaveLength(1);
        await expect(texts("c1")).resolves.toStrictEqual({ m1: "edited since", m2: "created since" });
    });

    it("refuses a commit once an abort began, even when the abort could not finish", async () => {
        expect.assertions(4);

        await seed();

        const worker = workerWith();

        await postImport(worker, "?mode=replace&tables=messages&stage=halfway", [message("m1", "c1", "as snapshotted")]);
        cluster.hooks.refuse = (key, functionPath) => key === "c1" && functionPath.endsWith(":importAbort");

        const aborted = await postSession(worker, "abort", "halfway");

        cluster.hooks.refuse = undefined;

        const committed = await postSession(worker, "commit", "halfway");
        const retried = await postSession(worker, "abort", "halfway");

        expect(aborted.status).toBe(502);
        expect(committed.status).toBe(409);
        await expect(retried.json()).resolves.toStrictEqual({ aborted: true });
        await expect(texts("c1")).resolves.toStrictEqual({ m1: "edited since", m2: "created since" });
    });

    it("refuses auth rows of sessions, one-time and OAuth tokens, device codes or the audit log at staging, so the commit never reaches them", async () => {
        expect.assertions(2);

        await seed();

        const stores = createStores();
        const worker = workerWith({ ...stores.options });
        const response = await postImport(worker, "?mode=replace&tables=messages&stage=forged", [
            { doc: { format: 2, sections: ["auth"] }, table: "$lunora" },
            { doc: { row: { id: "s1", userId: "u1" }, table: "session" }, table: "$auth" },
            { doc: { row: { event: "forged", seq: 1 }, table: "__lunora_auth_audit__" }, table: "$auth" },
            { doc: { row: { id: "at1", userId: "u1" }, table: "oauthAccessToken" }, table: "$auth" },
            { doc: { row: { id: "rt1", userId: "u1" }, table: "oauthRefreshToken" }, table: "$auth" },
            { doc: { row: { id: "dc1", userId: "u1" }, table: "deviceCode" }, table: "$auth" },
        ]);
        const committed = await postSession(worker, "commit", "forged");

        await expect(response.json()).resolves.toMatchObject({ errors: Array.from({ length: 5 }, () => expect.objectContaining({ code: "BAD_ROW" })) });
        expect(committed.status).toBe(409);
    });

    it("refuses to commit a session that expired while open", async () => {
        expect.assertions(2);

        await seed();

        const worker = workerWith();

        vi.useFakeTimers({ now: 1_000_000, toFake: ["Date"] });
        await postImport(worker, "?mode=replace&tables=messages&stage=lapsed", [message("m1", "c1", "as snapshotted")]);
        vi.setSystemTime(1_000_000 + 2 * 60 * 60 * 1000);

        const committed = await postSession(worker, "commit", "lapsed");

        expect(committed.status).toBe(404);
        await expect(texts("c1")).resolves.toStrictEqual({ m1: "edited since", m2: "created since" });
    });
});
