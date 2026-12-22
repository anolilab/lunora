import { AsyncLocalStorage } from "node:async_hooks";

import { resolveTraceAnchor } from "@lunora/observability";
import type { CdcChange, DatabaseWriterLike, ExportRow, RemoteWriteOwnerView, ServerDefaultContextLike } from "@lunora/shard-engine";
import { ADMIN_FUNCTIONS } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ADMIN_SIGNAL_HEADER, mintAdminSignal } from "../../../shared/admin-token";
import { REMOTE_DATA_ENVIRONMENT_VAR, REMOTE_DATA_KEY_VAR, REMOTE_DATA_PROXY_VAR, REMOTE_DATA_WRITES_VAR } from "../../../shared/remote-data-env";
import type { RunShardApplyCdcArgs, RunShardApplyCdcResult, RunShardCdcSyncArgs, RunShardExportArgs } from "../src/admin-rpc-args";
import type { ShardDOState, TransactionCaller } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import createSqliteExec from "./_helpers/node-sqlite";
import runBehindOpenTransaction from "./_helpers/open-transaction";

/**
 * `lunora dev --remote-data <env> --allow-remote-writes` (plan 798 phase 2), both shard halves wired together: a
 * mirror runs a mutation against its copy, rolls it back, ships the logical writes through a fetch double that plays
 * the `lunora dev` proxy, and the "deployed" shard validates them against its changelog and replays them through
 * its writer. The deployed changelog and writer are scripted through the seams the generated subclass overrides.
 */

const ADMIN_TOKEN = "deployed-admin";
const SESSION_KEY = "session-key";
const PROXY = "http://127.0.0.1:4100/frame";

const message = (seq: number, id: string, table = "messages"): CdcChange => {
    return { doc: { _id: id, text: `m${String(seq)}` }, id, op: "insert", seq, table, ts: seq };
};

class DeployedShard extends ShardDO {
    public changes: CdcChange[] = [];
    public failInsert = false;
    public readonly replayed: { auth: ServerDefaultContextLike["auth"] | undefined; call: unknown[] }[] = [];

    // eslint-disable-next-line class-methods-use-this -- the deployed side serves admin ops only here
    public override async handleRpc(): Promise<unknown> {
        throw new Error("the deployed shard runs no function in these tests");
    }

    /** The deployed writer: every insert lands in the scripted changelog, as a real one would. */
    protected override adminWriter(_headroom?: unknown, auth?: ServerDefaultContextLike["auth"]): never {
        const insert = async (
            table: string,
            document: Record<string, unknown>,
            options?: { allowExplicitId?: boolean; clientId?: string },
        ): Promise<string> => {
            if (this.failInsert) {
                throw new Error("the deployed validator refused the row");
            }

            const id = options?.clientId ?? String(document["_id"]);

            this.replayed.push({ auth, call: ["insert", table, document, options] });
            this.changes.push({ ...message(this.cursor() + 1, id, table), doc: { ...document, _id: id } });

            return id;
        };

        const replace = async (table: string, id: string, document: Record<string, unknown>, options?: Record<string, unknown>): Promise<void> => {
            this.replayed.push({ auth, call: ["replace", table, id, document, options] });
        };

        const remove = async (table: string, id: string, options?: Record<string, unknown>): Promise<void> => {
            this.replayed.push({ auth, call: ["delete", table, id, options] });
        };

        return { delete: remove, insert, replace } as never;
    }

    protected override currentCdcCursor(): number {
        return this.cursor();
    }

    // eslint-disable-next-line class-methods-use-this -- a fixed epoch: these tests never reset the deployed shard
    protected override currentCdcEpoch(): string {
        return "epoch-1";
    }

    protected override remoteWriteOwnerView(): RemoteWriteOwnerView {
        return {
            cursor: () => this.cursor(),
            epoch: () => "epoch-1",
            keyFloor: () => this.changes[0]?.seq,
            touches: (sinceSeq, tables) => this.changes.some((entry) => entry.seq > sinceSeq && tables.has(entry.table)),
        };
    }

    protected override runShardCdcSync(args: RunShardCdcSyncArgs): { changes: CdcChange[]; cursor: number; epoch?: string } {
        const page = this.changes.filter((entry) => entry.seq > (args.sinceSeq ?? 0)).slice(0, args.limit ?? this.changes.length);

        return { changes: page, cursor: page.at(-1)?.seq ?? args.sinceSeq ?? 0, epoch: "epoch-1" };
    }

    protected override async runShardExport(_args: RunShardExportArgs): Promise<ExportRow[]> {
        return this.changes.map((entry) => {
            return { doc: entry.doc ?? {}, table: entry.table };
        });
    }

    private cursor(): number {
        return this.changes.at(-1)?.seq ?? 0;
    }
}

/** Mutations that make one write and answer a constant. */
const ONE_WRITE_MUTATIONS: Readonly<Record<string, (database: Pick<DatabaseWriterLike, "delete" | "patch">) => Promise<string>>> = {
    "messages:patchTriggered": async (database) => {
        await database.patch("messages", "triggered", { text: "new" });

        return "patched";
    },
    "messages:softDelete": async (database) => {
        await database.delete("messages", "m1");

        return "deleted";
    },
};

class MirrorShard extends ShardDO {
    /** How many times the mutation handler ran: a conflict runs it again. */
    public handlerRuns = 0;
    /** How many times the generated span's `onRetry` ran: once per abandoned run. */
    public retries = 0;
    public readonly rows = new Map<string, Record<string, unknown>>();
    public system = false;
    /** An `after` trigger on `messages` that changes the stored row once the generated broadcast reported it. */
    public afterTrigger = false;
    /** The writes the local run made against the mirror's own writer, which the rollback discards. */
    public readonly localWrites: unknown[][] = [];
    /** The mirror's own changelog cursor, which a keyed mutation's reply names as its `commitCursor`. */
    public cdcCursor: number | undefined;
    /** An `after` trigger on `messages` that throws once the row is stored. */
    public afterTriggerThrows = false;
    /** An `after` trigger on `messages` that updates a `.memory()` row, past the handler-facing `ctx.db`. */
    public afterTriggerTouchesPresence = false;

    /** The text `messages:send` inserts, so a retry's re-run can capture a larger set than its first run. */
    public sendText = "hi";

    /** While set, `messages:send` holds its handler open until it settles, so a second mutation overlaps it. */
    public hold: Promise<void> | undefined;
    /** Settled once `messages:send`'s handler is running. */
    public readonly started: (() => void)[] = [];

    /** The caller an action's `ctx.runMutation` resolved when its ctx was built, for `messages:composed`. */
    public composedCaller: TransactionCaller | undefined;

    /** The rows `afterTrigger` left, as the mirror's `get` reads them back. */
    private readonly stored = new Map<string, Record<string, unknown>>();

    public override async handleRpc(functionPath: string): Promise<unknown> {
        const databaseFor = (kind: string) =>
            this.handlerDb(
                this.instrumentDb(
                    {
                        // A soft delete whose `onDelete` cascade soft-deleted a reply first, reported as the writer reports
                        // both: the cascade's as derived, the row's own with the marker and the update hook it stamped.
                        delete: async (table: string, id: string) => {
                            this.recordRemoteWriteDelta(
                                { key: "r1", op: "update", row: { _id: "r1", deletedAt: 5 }, table: "replies" },
                                { previous: { _id: "r1" }, derived: true, written: ["deletedAt"] },
                            );
                            this.recordRemoteWriteDelta(
                                { key: id, op: "update", row: { _commitSeq: 3, _id: id, deletedAt: 5, text: "old", updatedAt: 5 }, table },
                                { previous: { _commitSeq: 2, _id: id, text: "old", updatedAt: 1 }, derived: false, written: ["deletedAt", "updatedAt"] },
                            );
                        },
                        get: async (_table: string, id: string) => this.stored.get(id) ?? null,
                        insert: async (table: string, document: Record<string, unknown>) => {
                            this.localWrites.push([table, document]);
                            // A real local write, so the rollback has something to discard.
                            (this.sql as { exec: (query: string) => unknown }).exec("INSERT INTO local_scratch (v) VALUES (1)");

                            const id = `n${String(this.handlerRuns)}`;

                            if (this.afterTriggerThrows) {
                                throw new Error("the after trigger failed");
                            }

                            if (this.afterTriggerTouchesPresence) {
                                this.recordRemoteWriteDelta(
                                    { key: "u1", op: "update", row: { _id: "u1" }, table: "presence" },
                                    { previous: { _id: "u1" }, derived: true },
                                );
                            }

                            if (this.afterTrigger) {
                                const row = { _creationTime: 1, _id: id, ...document };

                                this.recordRemoteWriteDelta({ key: id, op: "insert", row, table }, { derived: false });
                                this.stored.set(id, { ...row, views: 1 });
                            }

                            return id;
                        },
                        // The first chunk lands on the mirror, then the second throws, as `insertManyUnsafe` can.
                        insertManyUnsafe: async (table: string, documents: Record<string, unknown>[]) => {
                            this.localWrites.push([table, documents[0]]);
                            (this.sql as { exec: (query: string) => unknown }).exec("INSERT INTO local_scratch (v) VALUES (1)");

                            throw new Error("the second chunk failed");
                        },
                        // `.dropStalePatches()` drops the patch of a row named "stale", reporting it as the writer does and
                        // storing nothing. Any other row is stored and reported; a row named "triggered" is then updated
                        // again by an `after` trigger.
                        patch: async (table: string, id: string, patch: Record<string, unknown>) => {
                            if (id === "stale") {
                                this.recordStalePatchDropped({ fields: ["text"], id, table });

                                return;
                            }

                            const previous = { _commitSeq: 2, _creationTime: 1, _id: id, text: "old", views: 0 };
                            const row = { ...previous, _commitSeq: 3, ...patch };

                            this.recordRemoteWriteDelta({ key: id, op: "update", row, table }, { previous, derived: false, written: Object.keys(patch) });

                            if (id === "triggered") {
                                this.recordRemoteWriteDelta(
                                    { key: id, op: "update", row: { ...row, views: 1 }, table },
                                    { previous: row, derived: true, written: ["views"] },
                                );
                            }
                        },
                    },
                    functionPath,
                    resolveTraceAnchor(undefined),
                ),
                functionPath,
                kind,
            );
        const database = databaseFor(this.isMutationFunction(functionPath) ? "mutation" : "action");

        if (functionPath === "messages:send") {
            return this.runInTransaction(
                async () => {
                    this.handlerRuns += 1;
                    this.started.shift()?.();
                    await this.hold;

                    return database.insert("messages", { text: this.sendText });
                },
                {
                    independent: true,
                    onRetry: () => {
                        this.retries += 1;
                    },
                },
            );
        }

        // An action's direct write landing while a mutation's capture is open, as a resumed action can on a host
        // without an input gate.
        if (functionPath === "messages:sendBesideAction") {
            const actionDatabase = databaseFor("action");

            return this.runInTransaction(async () => {
                await database.insert("messages", { text: "hi" });

                return actionDatabase.insert("messages", { text: "from an action" });
            });
        }

        // Refuses once the mirror holds the row a first run committed, as an insert-if-missing handler would.
        if (functionPath === "messages:sendOnce") {
            return this.runInTransaction(
                async () => {
                    this.handlerRuns += 1;

                    if (this.rows.has("n1")) {
                        throw new Error("already sent");
                    }

                    return database.insert("messages", { text: "hi" });
                },
                {
                    independent: true,
                    onRetry: () => {
                        this.retries += 1;
                    },
                },
            );
        }

        // An insert whose foreign-key check looks up a "customers" parent, as the generated ctx-db reports it.
        if (functionPath === "messages:sendChild") {
            return this.runInTransaction(async () => {
                this.ctxDbTuning().onForeignKeyRead("customers");

                return database.insert("messages", { text: "hi" });
            });
        }

        // Writes nothing once the mirror holds the row a first run committed.
        if (functionPath === "messages:sendIfMissing") {
            return this.runInTransaction(async () => {
                this.handlerRuns += 1;

                return this.rows.has("n1") ? "already there" : database.insert("messages", { text: "hi" });
            });
        }

        // Returns the id of the audit row an after trigger inserted, which the deployed replay mints anew.
        if (functionPath === "messages:returnTriggered") {
            return this.runInTransaction(async () => {
                const id = await database.insert("messages", { text: "hi" });

                this.recordRemoteWriteDelta({ key: "t1", op: "insert", row: { _id: "t1" }, table: "audit" }, { derived: true });

                return { auditId: "t1", id };
            });
        }

        if (functionPath === "messages:presence") {
            return this.runInTransaction(async () => database.insert("presence", { user: "u1" }));
        }

        // Catches an insert whose after trigger threw once the row was stored, and returns as if nothing happened.
        if (functionPath === "messages:insertCaught") {
            return this.runInTransaction(async () => {
                await database.insert("messages", { text: "a" }).catch(() => undefined);

                return "done";
            });
        }

        // Catches a bulk insert that failed after its first chunk landed, and returns as if nothing happened.
        if (functionPath === "messages:bulkCaught") {
            return this.runInTransaction(async () => {
                await database.insertManyUnsafe?.("messages", [{ text: "a" }, { text: "b" }]).catch(() => undefined);

                return "done";
            });
        }

        if (functionPath === "messages:patchStale") {
            return this.runInTransaction(async () => {
                this.handlerRuns += 1;
                await database.patch("messages", "stale", { text: "old" });

                return database.insert("messages", { text: "hi" });
            });
        }

        const oneWrite = ONE_WRITE_MUTATIONS[functionPath];

        if (oneWrite !== undefined) {
            return this.runInTransaction(async () => oneWrite(database));
        }

        // An action's `ctx.runMutation`: the span runs for the caller its ctx resolved, not the request fields.
        if (functionPath === "messages:composed") {
            const mutationDatabase = databaseFor("mutation");

            return this.runInTransaction(
                async () => {
                    this.handlerRuns += 1;

                    return mutationDatabase.insert("messages", { text: "composed" });
                },
                { caller: this.composedCaller, independent: true },
            );
        }

        if (functionPath === "messages:schedule") {
            return this.runInTransaction(() => {
                this.scheduleOutbox().record({} as never, {} as never);
            });
        }

        if (functionPath === "messages:list") {
            return [...this.rows.keys()];
        }

        // An action writing `ctx.db` directly: no mutation span, so nothing to ship the write in.
        return database.insert("messages", { text: "from an action" });
    }

    /** The generated `buildCtx` guards each handler ctx through this. */
    public guard(ctx: Record<string, unknown>, kind: string): Record<string, unknown> {
        this.guardRemoteSideEffects(ctx, kind);

        return ctx;
    }

    /** The generated `buildCtx` hands its `.global()` writer through this. */
    public globalWriter<T extends object>(database: T): T {
        return this.handlerGlobalDb(database);
    }

    // eslint-disable-next-line class-methods-use-this -- a signed-in caller, so a mutation id has a dedup namespace
    protected override idempotencyNamespace(): string {
        return "user-1";
    }

    // eslint-disable-next-line class-methods-use-this -- stands in for the generated LUNORA_FUNCTIONS lookup
    protected override isQueryFunction(functionPath: string): boolean {
        return functionPath === "messages:list";
    }

    protected override isSystemDispatch(): boolean {
        return this.system;
    }

    protected override currentCdcCursor(): number | undefined {
        return this.cdcCursor ?? super.currentCdcCursor();
    }

    // eslint-disable-next-line class-methods-use-this -- stands in for the generated schema's `.memory()` tables
    protected override memoryTables(): ReadonlySet<string> {
        return new Set(["presence"]);
    }

    // eslint-disable-next-line class-methods-use-this -- stands in for the generated LUNORA_FUNCTIONS lookup
    protected override isMutationFunction(functionPath: string): boolean {
        return [
            "messages:bulkCaught",
            "messages:insertCaught",
            "messages:patchStale",
            "messages:patchTriggered",
            "messages:presence",
            "messages:returnTriggered",
            "messages:schedule",
            "messages:send",
            "messages:sendBesideAction",
            "messages:sendChild",
            "messages:sendIfMissing",
            "messages:sendOnce",
            "messages:softDelete",
        ].includes(functionPath);
    }

    protected override async runShardApplyCdc(args: RunShardApplyCdcArgs): Promise<RunShardApplyCdcResult> {
        for (const entry of args.changes as CdcChange[]) {
            this.rows.set(entry.id, entry.doc ?? {});
        }

        return { applied: args.changes.length };
    }

    protected override async runShardImport(args: { rows: ExportRow[] }): Promise<never> {
        for (const row of args.rows) {
            this.rows.set(String(row.doc["_id"]), row.doc);
        }

        return { conflicts: 0, deleted: 0, errors: [], inserted: { messages: args.rows.length }, replaced: 0 } as never;
    }
}

const rpc = (functionPath: string, args: Record<string, unknown> = {}, headers: Record<string, string> = {}): Request =>
    new Request("https://shard.internal/rpc", {
        body: JSON.stringify({ args, functionPath }),
        headers: { "content-type": "application/json", ...headers },
        method: "POST",
    });

const asRoot = { authorization: `Bearer ${ADMIN_TOKEN}` };

const errorOf = async (response: Response): Promise<{ code?: string; data?: unknown; message?: string }> => {
    const body = await response.json<{ error: { code?: string; data?: unknown; message?: string } }>();

    return body.error;
};

const auditOf = async (shard: ShardDO): Promise<{ detail?: Record<string, unknown>; op: string }[]> => {
    const response = await shard.fetch(rpc(ADMIN_FUNCTIONS.getAuditLog, {}, asRoot));
    const body = await response.json<{ result: { entries: { detail?: Record<string, unknown>; op: string }[] } }>();

    return body.result.entries;
};

describe("shardDO --remote-data --allow-remote-writes", () => {
    let deployedDatabase: ReturnType<typeof createSqliteExec>;
    let mirrorDatabase: ReturnType<typeof createSqliteExec>;
    let deployed: DeployedShard;
    /** A deployed write that lands between the mirror's reads and each commit, once per entry. */
    let concurrent: CdcChange[];
    let commits: number;
    /** The next commit lands deployed-side, and its reply is lost on the way back. */
    let loseNextCommitReply: boolean;
    /** While set, a replica frame is answered only once it settles; `pullHeld` hears that one is waiting. */
    let pullHold: Promise<void> | undefined;
    let pullHeld: (() => void) | undefined;
    /** Called as each commit reaches the deployed shard. */
    let onCommit: (() => void) | undefined;
    /** While set, the deployed shard cannot be reached for a pull. */
    let pullsFail: boolean;
    /** While set, the deployed shard refuses every set that carries writes, as one on another protocol version would. */
    let refuseOps: boolean;

    /**
     * The workerd input gate as `runSerialized` sees it: a call from inside the gated callback runs in place, any
     * other call waits for the holder. `onWait` hears every call that has to wait.
     */
    const workerdGate = (onWait: () => void) => {
        const inside = new AsyncLocalStorage<true>();
        let tail: Promise<unknown> = Promise.resolve();
        let held = false;

        const blockConcurrencyWhile = async <R>(closure: () => Promise<R>): Promise<R> => {
            if (inside.getStore() === true) {
                return closure();
            }

            if (held) {
                onWait();
            }

            const previous = tail;
            const run = (async (): Promise<R> => {
                await previous;
                held = true;

                try {
                    return await inside.run(true, closure);
                } finally {
                    held = false;
                }
            })();

            tail = run.catch(() => undefined);

            return run;
        };

        // `idle` settles once every call made so far has left the gate; `outside` runs work the way an alarm does, in
        // a context of its own rather than the caller's.
        return { blockConcurrencyWhile, held: () => held, idle: async () => tail, outside: <R>(work: () => R): R => inside.exit(work) };
    };

    const state = (
        database: ReturnType<typeof createSqliteExec>,
        name: string,
        gated: boolean | ShardDOState["blockConcurrencyWhile"] = false,
    ): ShardDOState => {
        // `transaction` rolls back on throw, as the platform's does: the capture's rollback is what is under test.
        const transaction = async <R>(closure: () => Promise<R>): Promise<R> => {
            database.raw("SAVEPOINT tx");

            try {
                const result = await closure();

                database.raw("RELEASE tx");

                return result;
            } catch (error) {
                database.raw("ROLLBACK TO tx");
                database.raw("RELEASE tx");

                throw error;
            }
        };

        // An input gate for the one test that overlaps two mutations: a second waits behind the one holding it.
        let gate: Promise<unknown> = Promise.resolve();
        const blockConcurrencyWhile = async <R>(closure: () => Promise<R>): Promise<R> => {
            const run = gate.then(closure);

            gate = run.catch(() => undefined);

            return run;
        };

        return {
            acceptWebSocket() {},
            ...(gated === false ? {} : { blockConcurrencyWhile: gated === true ? blockConcurrencyWhile : gated }),
            getWebSockets: () => [],
            id: { name },
            storage: {
                setAlarm: async () => {},
                sql: database.sql as unknown as ShardDOState["storage"]["sql"],
                transaction,
            } as unknown as ShardDOState["storage"],
        };
    };

    // The `lunora dev` proxy: key check, then the deployed admin op with the deployed bearer, then the bare result.
    const proxy = vi.fn<typeof fetch>(async (_url, init) => {
        if (new Headers(init?.headers).get("authorization") !== `Bearer ${SESSION_KEY}`) {
            return Response.json({ error: { message: "wrong key" } }, { status: 403 });
        }

        const { frame } = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as { frame: { set?: Record<string, unknown>; type: string } };
        let request: Request;

        if (frame.type === "remote_write" && refuseOps && Array.isArray(frame.set?.["writes"]) && frame.set["writes"].length > 0) {
            return Response.json({ error: { code: "BAD_REQUEST", message: 'remote write: unknown op "update"' } }, { status: 400 });
        }

        if (frame.type === "remote_write") {
            commits += 1;
            onCommit?.();

            const raced = concurrent.shift();

            if (raced !== undefined) {
                deployed.changes.push({ ...raced, seq: (deployed.changes.at(-1)?.seq ?? 0) + 1 });
            }

            request = rpc(ADMIN_FUNCTIONS.commitRemoteWrites, frame.set ?? {}, asRoot);
        } else {
            if (pullsFail) {
                return Response.json({ error: { message: "connection reset" } }, { status: 502 });
            }

            request = rpc(ADMIN_FUNCTIONS.replicaFrame, { frame }, asRoot);
        }

        const response = await deployed.fetch(request);
        const body = await response.json<{ result: unknown }>();

        // Held after the deployed shard answered, so the page is the one the pull would have got when it was sent.
        if (frame.type !== "remote_write" && pullHold !== undefined) {
            pullHeld?.();
            await pullHold;
        }

        if (frame.type === "remote_write" && loseNextCommitReply) {
            loseNextCommitReply = false;

            return Response.json({ error: { message: "connection reset" } }, { status: 502 });
        }

        return response.ok ? Response.json(body.result) : Response.json(body, { status: response.status });
    });

    const mirror = (writes = true, env: Record<string, string> = {}, gated: boolean | ShardDOState["blockConcurrencyWhile"] = false): MirrorShard =>
        new MirrorShard(state(mirrorDatabase, "tenant-7", gated), {
            [REMOTE_DATA_ENVIRONMENT_VAR]: "staging",
            [REMOTE_DATA_KEY_VAR]: SESSION_KEY,
            [REMOTE_DATA_PROXY_VAR]: PROXY,
            ...(writes ? { [REMOTE_DATA_WRITES_VAR]: "1" } : {}),
            ...env,
        });

    beforeEach(() => {
        deployedDatabase = createSqliteExec();
        mirrorDatabase = createSqliteExec();
        mirrorDatabase.sql.exec("CREATE TABLE local_scratch (v INTEGER)");
        concurrent = [];
        commits = 0;
        loseNextCommitReply = false;
        pullHold = undefined;
        pullHeld = undefined;
        onCommit = undefined;
        pullsFail = false;
        refuseOps = false;
        proxy.mockClear();
        vi.stubGlobal("fetch", proxy);
        deployed = new DeployedShard(state(deployedDatabase, "tenant-7"), { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN });
        deployed.changes = [message(1, "a")];
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        deployedDatabase.close();
        mirrorDatabase.close();
    });

    it("commits a mutation's writes to the deployed shard and answers once the mirror holds them", async () => {
        expect.assertions(4);

        const shard = mirror();
        const response = await shard.fetch(rpc("messages:send"));

        await expect(response.json()).resolves.toStrictEqual({ result: "n1" });
        // Replayed deployed-side with the id the handler saw, as the (anonymous) caller.
        expect(deployed.replayed).toStrictEqual([
            {
                auth: { identity: null, userId: null },
                call: ["insert", "messages", { _id: "n1", text: "hi" }, { allowExplicitId: true, checkForeignKeys: true }],
            },
        ]);
        // Read-your-writes: the reply waited for the pull that brought the commit back.
        expect(shard.rows.get("n1")).toStrictEqual({ _id: "n1", text: "hi" });
        await expect(auditOf(deployed)).resolves.toContainEqual(
            expect.objectContaining({
                detail: expect.objectContaining({ baseSeq: 1, cursor: 2, ops: ["insert messages"], token: "root" }),
                op: "remoteDevWrite",
            }),
        );
    });

    it("validates the set against a foreign-key parent's table, so a parent changed deployed-side conflicts", async () => {
        expect.assertions(2);

        const shard = mirror();
        const response = await shard.fetch(rpc("messages:sendChild"));

        await expect(response.json()).resolves.toStrictEqual({ result: "n0" });

        const commit = proxy.mock.calls
            .map(([, init]) => (JSON.parse(typeof init?.body === "string" ? init.body : "{}") as { frame: { set?: { tables: string[] }; type: string } }).frame)
            .find((frame) => frame.type === "remote_write");

        expect(commit?.set?.tables).toContain("customers");
    });

    it("ships an insert as stored before its after-triggers ran, which the deployed writer runs again", async () => {
        expect.assertions(1);

        const shard = mirror();

        shard.afterTrigger = true;
        await shard.fetch(rpc("messages:send"));

        expect(deployed.replayed.map((entry) => entry.call[2])).toStrictEqual([{ _creationTime: 1, _id: "n1", text: "hi" }]);
    });

    it("pulls and runs the mutation again when the deployed shard changed under it", async () => {
        expect.assertions(4);

        concurrent = [message(0, "raced")];

        const shard = mirror();
        const response = await shard.fetch(rpc("messages:send"));

        expect(response.status).toBe(200);
        expect([shard.handlerRuns, commits]).toStrictEqual([2, 2]);
        expect(shard.rows.has("raced")).toBe(true);

        const audit = await auditOf(deployed);

        expect(audit.map((entry) => entry.op)).toStrictEqual(expect.arrayContaining(["remoteDevWriteConflict", "remoteDevWrite"]));
    });

    it("gives up with a retryable 409 once the three default retries conflicted too", async () => {
        expect.assertions(3);

        concurrent = [message(0, "r1"), message(0, "r2"), message(0, "r3"), message(0, "r4")];

        const shard = mirror();
        const response = await shard.fetch(rpc("messages:send"));

        expect(response.status).toBe(409);
        await expect(errorOf(response)).resolves.toMatchObject({ code: "REMOTE_WRITE_CONFLICT", message: expect.stringMatching(/after 4 attempts/u) });
        expect(deployed.replayed).toStrictEqual([]);
    });

    it("retries as many times as LUNORA_REMOTE_WRITE_RETRIES says", async () => {
        expect.assertions(2);

        concurrent = [message(0, "r1"), message(0, "r2")];

        const shard = mirror(true, { LUNORA_REMOTE_WRITE_RETRIES: "1" });
        const response = await shard.fetch(rpc("messages:send"));

        await expect(errorOf(response)).resolves.toMatchObject({ code: "REMOTE_WRITE_CONFLICT", message: expect.stringMatching(/after 2 attempts/u) });
        expect(shard.handlerRuns).toBe(2);
    });

    it("rolls the local run back, so the mirror moves only by what it pulls", async () => {
        expect.assertions(2);

        const shard = mirror();

        await shard.fetch(rpc("messages:send"));

        expect(shard.localWrites).toHaveLength(1);
        expect(mirrorDatabase.sql.exec("SELECT count(*) AS n FROM local_scratch").one()["n"]).toBe(0);
    });

    it("still refuses every mutation in a read-only session", async () => {
        expect.assertions(3);

        const shard = mirror(false);
        const response = await shard.fetch(rpc("messages:send"));

        expect(response.status).toBe(403);
        await expect(errorOf(response)).resolves.toMatchObject({ code: "REMOTE_DATA_READ_ONLY", message: expect.stringMatching(/--allow-remote-writes/u) });
        expect(commits).toBe(0);
    });

    it("refuses a scheduled or lifecycle mutation even with writes on", async () => {
        expect.assertions(2);

        const shard = mirror();

        shard.system = true;

        const response = await shard.fetch(rpc("messages:send"));

        await expect(errorOf(response)).resolves.toMatchObject({
            code: "REMOTE_DATA_READ_ONLY",
            message: expect.stringMatching(/scheduled, cron or lifecycle/u),
        });
        expect(commits).toBe(0);
    });

    it("refuses an action's direct ctx.db write before it reaches the mirror", async () => {
        expect.assertions(3);

        const shard = mirror();
        const response = await shard.fetch(rpc("messages:directWrite"));

        await expect(errorOf(response)).resolves.toMatchObject({
            code: "REMOTE_DATA_READ_ONLY",
            message: expect.stringMatching(/ctx\.db insert outside a mutation/u),
        });
        expect(shard.localWrites).toStrictEqual([]);
        expect(commits).toBe(0);
    });

    it("commits a retried request once and answers it with the first run's result", async () => {
        expect.assertions(4);

        const shard = mirror();
        const send = async (): Promise<Response> => shard.fetch(new Request(rpc("messages:send"), { headers: { "x-lunora-mutation-id": "m-1" } }));

        const first = await send();

        await expect(first.json()).resolves.toStrictEqual({ result: "n1" });

        // The reply was lost; the client sends the same mutation id again.
        const retried = await send();

        await expect(retried.json()).resolves.toStrictEqual({ result: "n1" });
        expect(deployed.replayed).toHaveLength(1);
        await expect(auditOf(deployed)).resolves.toContainEqual(
            expect.objectContaining({ detail: expect.objectContaining({ mutationId: "m-1" }), op: "remoteDevWriteReplayed" }),
        );
    });

    it("answers a retry whose re-run refuses with the result the first run committed", async () => {
        expect.assertions(3);

        const shard = mirror();
        const send = async (): Promise<Response> => shard.fetch(new Request(rpc("messages:sendOnce"), { headers: { "x-lunora-mutation-id": "m-1" } }));

        loseNextCommitReply = true;

        const first = await send();

        expect(first.ok).toBe(false);

        // The commit stood, and the mirror has pulled it by the time the client retries: the handler now refuses.
        shard.rows.set("n1", { _id: "n1", text: "hi" });

        const retried = await send();

        await expect(retried.json()).resolves.toStrictEqual({ result: "n1" });
        expect(deployed.replayed).toHaveLength(1);
    });

    it("drops a retried request's buffered side effects when it answers with the first run's result", async () => {
        expect.assertions(2);

        const shard = mirror();
        const send = async (): Promise<Response> => shard.fetch(new Request(rpc("messages:send"), { headers: { "x-lunora-mutation-id": "m-1" } }));

        await send();

        expect(shard.retries).toBe(0);

        // The re-run's deferred deletes would target rows the deployed shard never saw it delete.
        await send();

        expect(shard.retries).toBe(1);
    });

    it("drops the buffered side effects of a retry whose re-run refuses before answering the stored result", async () => {
        expect.assertions(2);

        const shard = mirror();
        const send = async (): Promise<Response> => shard.fetch(new Request(rpc("messages:sendOnce"), { headers: { "x-lunora-mutation-id": "m-1" } }));

        loseNextCommitReply = true;
        await send();
        shard.rows.set("n1", { _id: "n1", text: "hi" });

        const retried = await send();

        await expect(retried.json()).resolves.toStrictEqual({ result: "n1" });
        expect(shard.retries).toBe(1);
    });

    it("answers a retry the deployed shard refuses as unreadable with the result the first run committed", async () => {
        expect.assertions(3);

        const shard = mirror();
        const send = async (): Promise<Response> => shard.fetch(new Request(rpc("messages:send"), { headers: { "x-lunora-mutation-id": "m-1" } }));

        loseNextCommitReply = true;

        const first = await send();

        expect(first.ok).toBe(false);

        // The deployed shard changed versions before the retry, and refuses the re-run's ops before its key.
        refuseOps = true;

        const retried = await send();

        await expect(retried.json()).resolves.toStrictEqual({ result: "n1" });
        expect(deployed.replayed).toHaveLength(1);
    });

    it("answers a retry whose re-run is too large to send with the result the first run committed", async () => {
        expect.assertions(3);

        const shard = mirror();
        const send = async (): Promise<Response> => shard.fetch(new Request(rpc("messages:send"), { headers: { "x-lunora-mutation-id": "m-1" } }));

        loseNextCommitReply = true;

        const first = await send();

        expect(first.ok).toBe(false);

        // The re-run captures a set past the proxy's write limit, which is refused before it is sent.
        shard.sendText = "x".repeat(2 * 1024 * 1024);

        const retried = await send();

        await expect(retried.json()).resolves.toStrictEqual({ result: "n1" });
        expect(deployed.replayed).toHaveLength(1);
    });

    it("refuses a first run too large to send when its key committed nothing", async () => {
        expect.assertions(2);

        const shard = mirror();

        shard.sendText = "x".repeat(2 * 1024 * 1024);

        const response = await shard.fetch(new Request(rpc("messages:send"), { headers: { "x-lunora-mutation-id": "m-1" } }));

        await expect(errorOf(response)).resolves.toMatchObject({
            code: "REMOTE_DATA_READ_ONLY",
            message: expect.stringMatching(/nothing from this run was sent; split the mutation/u),
        });
        expect(deployed.replayed).toStrictEqual([]);
    });

    it("answers a retry whose re-run writes nothing with the result the first run committed", async () => {
        expect.assertions(2);

        const shard = mirror();
        const send = async (): Promise<Response> => shard.fetch(new Request(rpc("messages:sendIfMissing"), { headers: { "x-lunora-mutation-id": "m-1" } }));

        loseNextCommitReply = true;
        await send();
        // The mirror has pulled the commit by the time the client retries: the re-run writes nothing.
        shard.rows.set("n1", { _id: "n1", text: "hi" });

        const retried = await send();

        await expect(retried.json()).resolves.toStrictEqual({ result: "n1" });
        expect(deployed.replayed).toHaveLength(1);
    });

    it("answers a first run that writes nothing with its own result after asking once", async () => {
        expect.assertions(2);

        const shard = mirror();

        shard.rows.set("n1", { _id: "n1" });

        const response = await shard.fetch(new Request(rpc("messages:sendIfMissing"), { headers: { "x-lunora-mutation-id": "m-2" } }));

        await expect(response.json()).resolves.toStrictEqual({ result: "already there" });
        expect(commits).toBe(1);
    });

    it("ships only the patches .dropStalePatches() applied on the mirror", async () => {
        expect.assertions(2);

        const shard = mirror();
        const response = await shard.fetch(rpc("messages:patchStale"));

        expect(response.status).toBe(200);
        expect(deployed.replayed.map((entry) => entry.call[0])).toStrictEqual(["insert"]);
    });

    it("ships a patch as the columns it stored, not as the row its after trigger then left", async () => {
        expect.assertions(2);

        const shard = mirror();
        const response = await shard.fetch(rpc("messages:patchTriggered"));

        expect(response.status).toBe(200);
        // The deployed replay runs the trigger again; the mirror's `_commitSeq` is the deployed writer's to stamp.
        expect(deployed.replayed.map((entry) => entry.call)).toStrictEqual([["replace", "messages", "triggered", { text: "new" }, { asStored: {} }]]);
    });

    it("ships a soft delete as the marker and update-hook values it stored, and not the delete its cascade made", async () => {
        expect.assertions(2);

        const shard = mirror();
        const response = await shard.fetch(rpc("messages:softDelete"));

        expect(response.status).toBe(200);
        expect(deployed.replayed.map((entry) => entry.call)).toStrictEqual([
            ["delete", "messages", "m1", { asStored: { set: { deletedAt: 5, updatedAt: 5 } } }],
        ]);
    });

    it("runs an action's composed mutation for the caller its ctx resolved, not the request fields", async () => {
        expect.assertions(4);

        const shard = mirror();

        // The request fields belong to a scheduled sibling by the time the composed mutation runs.
        shard.system = true;
        shard.composedCaller = { identity: { sub: "u-9" }, replay: { mutationId: "a-1/runMutation/0", namespace: "user-1" }, system: false, userId: "u-9" };

        const first = await shard.fetch(rpc("messages:composed"));

        await expect(first.json()).resolves.toStrictEqual({ result: "n1" });
        expect(deployed.replayed[0]?.auth).toStrictEqual({ identity: { sub: "u-9" }, userId: "u-9" });

        // The derived replay key rides the set even though the request named no mutation: a retried action that
        // composes the same call again answers it from the deployed dedup row instead of committing twice.
        await shard.fetch(rpc("messages:composed"));

        expect(deployed.replayed).toHaveLength(1);

        shard.composedCaller = { system: true };

        const scheduled = await shard.fetch(rpc("messages:composed"));

        await expect(errorOf(scheduled)).resolves.toMatchObject({ message: expect.stringMatching(/scheduled, cron or lifecycle/u) });
    });

    it("refuses unbuffered I/O in a mutation's ctx and ctx.vectors writes on every ctx", () => {
        expect.assertions(5);

        const shard = mirror();
        const ctxOf = (kind: string) =>
            shard.guard(
                {
                    storage: { getUrl: () => "url", store: async () => "stored" },
                    vectors: { query: () => [], upsert: async () => "upserted" },
                },
                kind,
            ) as { storage: { getUrl: () => string; store: () => Promise<string> }; vectors: { query: () => unknown[]; upsert: () => Promise<string> } };
        const mutationCtx = ctxOf("mutation");
        const actionCtx = ctxOf("action");

        expect(() => mutationCtx.storage.store()).toThrow(
            expect.objectContaining({ code: "REMOTE_DATA_SIDE_EFFECT", message: expect.stringMatching(/ctx\.storage\.store/u) }),
        );
        expect(mutationCtx.storage.getUrl()).toBe("url");
        // An action is not run again on a conflict: its own I/O is the `--remote` hazard the docs state.
        expect(actionCtx.storage.store()).toBeInstanceOf(Promise);
        expect(() => actionCtx.vectors.upsert()).toThrow(
            expect.objectContaining({ code: "REMOTE_DATA_SIDE_EFFECT", message: expect.stringMatching(/Vectorize/u) }),
        );
        expect(actionCtx.vectors.query()).toStrictEqual([]);
    });

    it("refuses payments and the action-only surfaces an action's ctx lends its composed mutation", () => {
        expect.assertions(5);

        const shard = mirror();
        const providerCalls: string[] = [];
        // An action's ctx: `payments` is a getter built on first read, as the generated ctx literal has it.
        const actionCtx: Record<string, unknown> = Object.defineProperties(
            {},
            {
                auth: { configurable: true, enumerable: true, value: { getIdentity: async () => null } },
                flags: { configurable: true, enumerable: true, value: { get: () => true } },
                payments: {
                    configurable: true,
                    enumerable: true,
                    get: () => {
                        return { createCheckout: async () => providerCalls.push("checkout") };
                    },
                },
                x402: { configurable: true, enumerable: true, value: { fetch: async () => providerCalls.push("x402") } },
            },
        );
        // `ctx.runMutation` from that action copies its descriptors, as the generated `buildCtx` does.
        const composed = shard.guard(Object.defineProperties({}, Object.getOwnPropertyDescriptors(actionCtx)), "mutation") as {
            auth: { getIdentity: () => Promise<null> };
            flags: { get: () => boolean };
            payments: { createCheckout: () => Promise<number> };
            x402: { fetch: () => Promise<number> };
        };

        expect(() => composed.payments.createCheckout()).toThrow(
            expect.objectContaining({ code: "REMOTE_DATA_SIDE_EFFECT", message: expect.stringMatching(/ctx\.payments\.createCheckout/u) }),
        );
        expect(() => composed.x402.fetch()).toThrow(expect.objectContaining({ code: "REMOTE_DATA_SIDE_EFFECT" }));
        expect(providerCalls).toStrictEqual([]);
        expect(composed.flags.get()).toBe(true);
        expect(composed.auth.getIdentity()).toBeInstanceOf(Promise);
    });

    it("leaves a handler ctx alone off a mirror", () => {
        expect.assertions(1);

        const plain = new MirrorShard(state(mirrorDatabase, "tenant-7"), {});
        const vectors = { upsert: async () => "upserted" };

        expect(plain.guard({ vectors }, "mutation")["vectors"]).toBe(vectors);
    });

    it("names the mutation in the deployed audit entry", async () => {
        expect.assertions(1);

        await mirror().fetch(rpc("messages:send"));

        await expect(auditOf(deployed)).resolves.toContainEqual(
            expect.objectContaining({ detail: expect.objectContaining({ functionPath: "messages:send" }), op: "remoteDevWrite" }),
        );
    });

    it("drops the abandoned run's buffered side effects before running a conflicted mutation again", async () => {
        expect.assertions(1);

        concurrent = [message(0, "raced")];

        const shard = mirror();

        await shard.fetch(rpc("messages:send"));

        expect([shard.handlerRuns, shard.retries]).toStrictEqual([2, 1]);
    });

    it("queues a mutation that overlaps another's capture instead of failing it as nested", async () => {
        expect.assertions(2);

        const shard = mirror(true, {}, true);
        let release: () => void = () => undefined;

        shard.hold = new Promise<void>((resolve) => {
            release = resolve;
        });

        const firstStarted = new Promise<void>((resolve) => {
            shard.started.push(resolve);
        });
        const first = shard.fetch(rpc("messages:send"));

        await firstStarted;

        // The second reaches the writer gate (and queues there) or fails at once; either way the hold can go.
        const { runner } = shard as unknown as { runner: { runInTransaction: (...args: unknown[]) => Promise<unknown> } };
        const gate = runner.runInTransaction.bind(runner);

        runner.runInTransaction = async (...args) => {
            release();

            return gate(...args);
        };

        const second = shard.fetch(rpc("messages:send"));

        await second.finally(release).catch(() => undefined);

        const responses = await Promise.all([first, second]);

        expect(responses.map((response) => response.status)).toStrictEqual([200, 200]);
        expect(shard.handlerRuns).toBeGreaterThanOrEqual(2);
    });

    it("lets a catch-up a keyed mutation's pull joined finish, and holds no gate across the commit", async () => {
        expect.assertions(4);

        let queuedBehindHolder = (): void => undefined;
        const queued = new Promise<"queued">((resolve) => {
            queuedBehindHolder = () => {
                resolve("queued");
            };
        });
        const gate = workerdGate(() => {
            queuedBehindHolder();
        });
        const shard = mirror(true, {}, gate.blockConcurrencyWhile);
        const { replica } = (shard as unknown as { remoteData: { replica: { ensureFresh: (minSeq?: number) => Promise<string> } } }).remoteData;

        // The constructor's own gated probe goes first, so every wait after it is one this test set up.
        await gate.idle();
        await replica.ensureFresh();
        // A deployed write the mutation does not touch, so the alarm's catch-up has a page to apply.
        deployed.changes.push(message(2, "b", "other"));

        let releasePull: () => void = () => undefined;
        let catchUp: Promise<string> = Promise.resolve("not started");
        const gateHeldAtCommit: boolean[] = [];

        onCommit = () => {
            gateHeldAtCommit.push(gate.held());
            // The follow alarm fires while the commit is on its way. It runs in its own context, outside any gate, and
            // its pull is held until the mutation's pull of its commit has joined it.
            pullHold = new Promise<void>((resolve) => {
                releasePull = resolve;
            });
            catchUp = gate.outside(async () => replica.ensureFresh(2));
        };

        const ensureFresh = replica.ensureFresh.bind(replica);
        const joined = new Promise<void>((resolve) => {
            replica.ensureFresh = async (minSeq) => {
                const readiness = ensureFresh(minSeq);

                // Seq 3 is the mutation's commit.
                if (minSeq === 3) {
                    pullHold = undefined;
                    releasePull();
                    resolve();
                }

                return readiness;
            };
        });

        const response = shard.fetch(rpc("messages:send", {}, { "x-lunora-mutation-id": "m-1" }));

        await joined;

        // The catch-up applies its page through the writer gate. Queued behind a mutation that is waiting for this very
        // catch-up, neither ever finishes, and workerd resets the object after 30 seconds.
        await expect(Promise.race([catchUp, queued])).resolves.toBe("fresh");

        const answered = await response;

        expect(answered.status).toBe(200);
        expect(deployed.replayed).toHaveLength(1);
        // The round trip to the deployed shard runs outside the gate, so a slow one cannot hold it.
        expect(gateHeldAtCommit).toStrictEqual([false]);
    });

    /**
     * A catch-up for a weaker requirement than the mirror's next one, held on its pull: it will end at changelog seq 2.
     * The first `ensureFresh(waitFor)` joins it and lets it go.
     */
    const holdWeakerCatchUp = async (shard: MirrorShard, waitFor: number): Promise<void> => {
        const { replica } = (shard as unknown as { remoteData: { replica: { ensureFresh: (minSeq?: number) => Promise<string> } } }).remoteData;

        await replica.ensureFresh();
        deployed.changes.push(message(2, "b", "other"));

        let releasePull: () => void = () => undefined;

        pullHold = new Promise<void>((resolve) => {
            releasePull = resolve;
        });

        const pulling = new Promise<void>((resolve) => {
            pullHeld = resolve;
        });

        // Left to run: whoever joins it awaits its outcome.
        replica.ensureFresh(2).catch(() => undefined);
        await pulling;

        const ensureFresh = replica.ensureFresh.bind(replica);

        replica.ensureFresh = async (minSeq) => {
            const readiness = ensureFresh(minSeq);

            if (minSeq === waitFor && pullHold !== undefined) {
                pullHold = undefined;
                releasePull();
            }

            return readiness;
        };
    };

    it("pulls again when the catch-up a conflict retry joined ends below the conflict cursor", async () => {
        expect.assertions(2);

        const shard = mirror();

        await holdWeakerCatchUp(shard, 3);
        // Lands as seq 3 when the first commit arrives, so the conflict names cursor 3.
        concurrent = [message(0, "raced")];

        const response = await shard.fetch(rpc("messages:send"));

        expect(response.status).toBe(200);
        expect([shard.handlerRuns, commits]).toStrictEqual([2, 2]);
    });

    it("pulls again when the catch-up a commit's pull joined ends below the commit", async () => {
        expect.assertions(2);

        const shard = mirror();

        await holdWeakerCatchUp(shard, 3);

        const response = await shard.fetch(rpc("messages:send"));

        expect(response.status).toBe(200);
        // Read-your-writes: the commit at seq 3 is on the mirror when the reply goes out.
        expect(shard.rows.get("n1")).toStrictEqual({ _id: "n1", text: "hi" });
    });

    it("refuses a read that cannot reach a commit whose pull failed, until a pull reaches it", async () => {
        expect.assertions(4);

        const shard = mirror();

        // The commit lands; the pull that follows it cannot reach the deployed shard.
        onCommit = () => {
            pullsFail = true;
        };

        const committed = await shard.fetch(rpc("messages:send"));

        // Committed, so answered as committed: a caller told otherwise would send the write again.
        expect(committed.status).toBe(200);

        // Inside the staleness window the mirror would answer from rows without the commit.
        const refused = await shard.fetch(rpc("messages:list"));

        await expect(errorOf(refused)).resolves.toMatchObject({ code: "REMOTE_DATA_UNAVAILABLE" });

        pullsFail = false;

        const read = await shard.fetch(rpc("messages:list"));

        expect(read.status).toBe(200);
        await expect(read.json()).resolves.toStrictEqual({ result: ["a", "n1"] });
    });

    it("answers a commit as committed when the pull after it throws, and holds reads until one reaches it", async () => {
        expect.assertions(3);

        const shard = mirror();
        const { replica } = (shard as unknown as { remoteData: { replica: { ensureFresh: (minSeq?: number) => Promise<string> } } }).remoteData;
        const ensureFresh = replica.ensureFresh.bind(replica);

        // Settles the mirror first, so the read below would sit inside the staleness window.
        await shard.fetch(rpc("messages:list"));

        // The commit lands; the pull that follows it throws (a SQLite error reading the replica's state, say).
        onCommit = () => {
            replica.ensureFresh = async () => {
                throw new Error("SQLITE_BUSY");
            };
        };

        const committed = await shard.fetch(rpc("messages:send"));

        expect(committed.status).toBe(200);

        replica.ensureFresh = ensureFresh;
        pullsFail = true;

        const refused = await shard.fetch(rpc("messages:list"));

        await expect(errorOf(refused)).resolves.toMatchObject({ code: "REMOTE_DATA_UNAVAILABLE" });

        pullsFail = false;

        const read = await shard.fetch(rpc("messages:list"));

        await expect(read.json()).resolves.toStrictEqual({ result: ["a", "n1"] });
    });

    it("answers a keyed commit without a cursor while the mirror has not pulled it", async () => {
        expect.assertions(2);

        const shard = mirror();
        const send = async (id: string): Promise<Response> => shard.fetch(new Request(rpc("messages:send"), { headers: { "x-lunora-mutation-id": id } }));

        shard.cdcCursor = 5;

        const pulled = await send("m-1");

        await expect(pulled.json()).resolves.toStrictEqual({ commitCursor: 5, result: "n1" });

        onCommit = () => {
            pullsFail = true;
        };

        // The mirror's cursor predates the commit: naming it would let a client drop the optimistic layer too soon.
        const missed = await send("m-2");

        await expect(missed.json()).resolves.toStrictEqual({ result: "n2" });
    });

    it("still refuses a read after a restart when the pull after a commit failed", async () => {
        expect.assertions(3);

        const shard = mirror();

        await shard.fetch(rpc("messages:list"));

        onCommit = () => {
            pullsFail = true;
        };

        const committed = await shard.fetch(rpc("messages:send"));

        expect(committed.status).toBe(200);

        // A fresh instance over the same storage: the in-memory floor is gone, the replica's saved position is not.
        const restarted = mirror();
        const refused = await restarted.fetch(rpc("messages:list"));

        await expect(errorOf(refused)).resolves.toMatchObject({ code: "REMOTE_DATA_UNAVAILABLE" });

        pullsFail = false;

        const read = await restarted.fetch(rpc("messages:list"));

        // The double keeps its rows in memory, so the restarted instance lists only what it pulled.
        await expect(read.json()).resolves.toStrictEqual({ result: ["n1"] });
    });

    it("refuses an action's direct write even while a mutation's capture is open", async () => {
        expect.assertions(3);

        const shard = mirror();
        const response = await shard.fetch(rpc("messages:sendBesideAction"));

        await expect(errorOf(response)).resolves.toMatchObject({ code: "REMOTE_DATA_READ_ONLY", message: expect.stringMatching(/outside a mutation/u) });
        expect(shard.localWrites).toHaveLength(1);
        expect(commits).toBe(0);
    });

    it("refuses every .global() write, a derived one included, before it reaches the deployed D1", async () => {
        expect.assertions(3);

        const deleted: string[] = [];
        const globalWriter = mirror().globalWriter({
            delete: async (_table: string, id: string) => {
                deleted.push(id);
            },
            get: async () => undefined,
        });

        await expect(globalWriter.delete("orgs", "o1")).rejects.toMatchObject({
            code: "REMOTE_DATA_READ_ONLY",
            message: expect.stringMatching(/\.global\(\) delete on "orgs"/u),
        });
        await expect(globalWriter.get()).resolves.toBeUndefined();
        expect(deleted).toStrictEqual([]);
    });

    it("refuses to commit a mutation that caught a partly applied bulk write", async () => {
        expect.assertions(2);

        const shard = mirror();
        const response = await shard.fetch(rpc("messages:bulkCaught"));

        await expect(errorOf(response)).resolves.toMatchObject({
            code: "REMOTE_DATA_READ_ONLY",
            message: expect.stringMatching(/insertManyUnsafe on "messages" failed part-way/u),
        });
        expect(commits).toBe(0);
    });

    it("refuses to commit a mutation that caught a single write which failed after storing its row", async () => {
        expect.assertions(2);

        const shard = mirror();

        shard.afterTriggerThrows = true;

        const response = await shard.fetch(rpc("messages:insertCaught"));

        await expect(errorOf(response)).resolves.toMatchObject({
            code: "REMOTE_DATA_READ_ONLY",
            message: expect.stringMatching(/insert on "messages" failed after it had written/u),
        });
        expect(commits).toBe(0);
    });

    it("refuses to commit a mutation that returns the id of a row a trigger inserted", async () => {
        expect.assertions(2);

        const shard = mirror();
        const response = await shard.fetch(rpc("messages:returnTriggered"));

        await expect(errorOf(response)).resolves.toMatchObject({
            code: "REMOTE_DATA_READ_ONLY",
            message: expect.stringMatching(/"audit" row "t1", which a trigger inserted/u),
        });
        expect(commits).toBe(0);
    });

    it("refuses a .memory() table write, whose deployed commit would never come back to the mirror", async () => {
        expect.assertions(3);

        const shard = mirror();
        const response = await shard.fetch(rpc("messages:presence"));

        await expect(errorOf(response)).resolves.toMatchObject({
            code: "REMOTE_DATA_READ_ONLY",
            message: expect.stringMatching(/"presence" is a \.memory\(\) table/u),
        });
        expect(shard.localWrites).toStrictEqual([]);
        expect(commits).toBe(0);
    });

    it("refuses a .memory() table write a trigger made, which the handler-facing ctx.db never saw", async () => {
        expect.assertions(2);

        const shard = mirror();

        shard.afterTriggerTouchesPresence = true;

        const response = await shard.fetch(rpc("messages:send"));

        await expect(errorOf(response)).resolves.toMatchObject({
            code: "REMOTE_DATA_READ_ONLY",
            message: expect.stringMatching(/trigger or cascade wrote the \.memory\(\) table "presence"/u),
        });
        expect(commits).toBe(0);
    });

    it("refuses ctx.scheduler inside a mutation, which the deployed replay would drop", async () => {
        expect.assertions(2);

        const shard = mirror();
        const response = await shard.fetch(rpc("messages:schedule"));

        await expect(errorOf(response)).resolves.toMatchObject({ code: "REMOTE_DATA_READ_ONLY", message: expect.stringMatching(/ctx\.scheduler/u) });
        expect(commits).toBe(0);
    });
});

describe("shardDO __lunora_admin__:commitRemoteWrites (deployed side)", () => {
    let database: ReturnType<typeof createSqliteExec>;
    let shard: DeployedShard;

    const set = { baseSeq: 1, epoch: "epoch-1", tables: ["messages"], writes: [{ doc: { text: "hi" }, id: "n1", op: "insert", table: "messages" }] };

    beforeEach(() => {
        database = createSqliteExec();
        shard = new DeployedShard(
            { acceptWebSocket() {}, getWebSockets: () => [], id: { name: "tenant-7" }, storage: { sql: database.sql } } as unknown as ShardDOState,
            { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN },
        );
        shard.changes = [message(1, "a")];
    });

    afterEach(() => {
        database.close();
    });

    it("refuses a named token without the remote-dev:write scope, and audits the one with it", async () => {
        expect.assertions(4);

        const unscoped = await shard.fetch(rpc(ADMIN_FUNCTIONS.commitRemoteWrites, set, { [ADMIN_SIGNAL_HEADER]: await mintAdminSignal(ADMIN_TOKEN, "ci") }));

        expect(unscoped.status).toBe(403);
        await expect(errorOf(unscoped)).resolves.toMatchObject({ code: "ADMIN_SCOPE_REQUIRED", message: expect.stringMatching(/--scope remote-dev:write/u) });

        const scoped = await shard.fetch(
            rpc(ADMIN_FUNCTIONS.commitRemoteWrites, set, {
                [ADMIN_SIGNAL_HEADER]: await mintAdminSignal(ADMIN_TOKEN, "dev-laptop", Date.now(), Number.POSITIVE_INFINITY, ["remote-dev:write"]),
            }),
        );

        expect(scoped.status).toBe(200);

        const audit = await auditOf(shard);

        expect(audit.find((entry) => entry.op === "remoteDevWrite")?.detail).toMatchObject({ adminToken: "dev-laptop", token: "dev-laptop" });
    });

    it.each(["remoteDevWrite", "remoteDevWriteReplayed"])("answers a committed set as committed when its %s audit fails", async (op) => {
        expect.assertions(3);

        const recordAudit = (shard as unknown as { recordAudit: (call: unknown, op: string) => void }).recordAudit.bind(shard);
        const error = vi.spyOn(console, "error").mockImplementation(() => undefined);

        vi.spyOn(shard as unknown as { recordAudit: (call: unknown, op: string) => void }, "recordAudit").mockImplementation((call, entryOp) => {
            if (entryOp === op) {
                throw new Error("audit insert failed");
            }

            recordAudit(call, entryOp);
        });

        const keyed = { ...set, replay: { mutationId: "m-1", namespace: "user-1", result: "n1" } };

        const first = await shard.fetch(rpc(ADMIN_FUNCTIONS.commitRemoteWrites, keyed, asRoot));
        // A second delivery of the same key is answered from the replay row, and audited as `remoteDevWriteReplayed`.
        const second = await shard.fetch(rpc(ADMIN_FUNCTIONS.commitRemoteWrites, keyed, asRoot));

        expect([first.status, second.status]).toStrictEqual([200, 200]);
        await expect(second.json()).resolves.toMatchObject({ result: { cursor: expect.any(Number), replayed: true } });
        expect(error).toHaveBeenCalledWith(expect.stringContaining(`${op} audit write failed`), expect.any(Error));

        error.mockRestore();
    });

    it.each([
        ["a write set", set, { cursor: 2 }],
        ["a replay probe", { ...set, replay: { mutationId: "m-1", namespace: "user-1", result: "n1" }, tables: [], writes: [] }, { cursor: 1 }],
    ])("queues %s behind a mutation that is mid-transaction instead of failing it", async (_label, args, result) => {
        expect.assertions(1);

        let gate: Promise<unknown> = Promise.resolve();
        const gated = new DeployedShard(
            {
                acceptWebSocket() {},
                blockConcurrencyWhile: async <T>(task: () => Promise<T>): Promise<T> => {
                    const run = gate.then(task);

                    gate = run.catch(() => undefined);

                    return run;
                },
                getWebSockets: () => [],
                id: { name: "tenant-7" },
                storage: { sql: database.sql },
            } as unknown as ShardDOState,
            { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN },
        );

        gated.changes = [message(1, "a")];

        const response = await runBehindOpenTransaction(gated, async () => gated.fetch(rpc(ADMIN_FUNCTIONS.commitRemoteWrites, args, asRoot)));

        await expect(response.json()).resolves.toEqual({ result });
    });

    it("answers a probe with the stored result when its audit fails", async () => {
        expect.assertions(2);

        const keyed = { ...set, replay: { mutationId: "m-1", namespace: "user-1", result: "n1" } };

        await shard.fetch(rpc(ADMIN_FUNCTIONS.commitRemoteWrites, keyed, asRoot));

        const error = vi.spyOn(console, "error").mockImplementation(() => undefined);

        vi.spyOn(shard as unknown as { recordAudit: () => void }, "recordAudit").mockImplementation(() => {
            throw new Error("audit insert failed");
        });

        const probe = await shard.fetch(rpc(ADMIN_FUNCTIONS.commitRemoteWrites, { ...keyed, tables: [], writes: [] }, asRoot));

        await expect(probe.json()).resolves.toMatchObject({ result: { replayed: true, result: "n1" } });
        expect(error).toHaveBeenCalledWith(expect.stringContaining("remoteDevWriteReplayed audit write failed"), expect.any(Error));

        error.mockRestore();
    });

    it("answers a keyed set whose ops it cannot read with the result the key already committed", async () => {
        expect.assertions(3);

        const keyed = { ...set, replay: { mutationId: "m-1", namespace: "user-1", result: "n1" } };

        await shard.fetch(rpc(ADMIN_FUNCTIONS.commitRemoteWrites, keyed, asRoot));

        // A mirror on another protocol version retries the same key with an op this shard does not know.
        const retried = await shard.fetch(
            rpc(ADMIN_FUNCTIONS.commitRemoteWrites, { ...keyed, writes: [{ id: "n1", op: "patch", table: "messages", value: { text: "hi" } }] }, asRoot),
        );

        expect(retried.status).toBe(200);
        await expect(retried.json()).resolves.toMatchObject({ result: { replayed: true, result: "n1" } });

        const unknownKey = await shard.fetch(
            rpc(
                ADMIN_FUNCTIONS.commitRemoteWrites,
                { ...keyed, replay: { mutationId: "m-2", namespace: "user-1", result: "n2" }, writes: [{ id: "n1", op: "patch", table: "messages" }] },
                asRoot,
            ),
        );

        expect(unknownKey.status).toBe(400);
    });

    it("sweeps replay keys past the retention window when it stores one", async () => {
        expect.assertions(1);

        const keyed = (mutationId: string) => {
            return { ...set, replay: { mutationId, namespace: "user-1", result: "n1" } };
        };

        await shard.fetch(rpc(ADMIN_FUNCTIONS.commitRemoteWrites, keyed("m-old"), asRoot));
        // Two days old: past the one-day window.
        database.sql.exec("UPDATE __idempotency SET ts = ts - 172800000");
        // A later deploy of the shard: a fresh instance, whose sweep is due.
        shard = new DeployedShard(
            { acceptWebSocket() {}, getWebSockets: () => [], id: { name: "tenant-7" }, storage: { sql: database.sql } } as unknown as ShardDOState,
            { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN },
        );
        shard.changes = [message(1, "a")];
        await shard.fetch(rpc(ADMIN_FUNCTIONS.commitRemoteWrites, keyed("m-new"), asRoot));

        expect(
            database.sql
                .exec("SELECT mutation_id FROM __idempotency ORDER BY mutation_id")
                .toArray()
                .map((row) => row["mutation_id"]),
        ).toStrictEqual(["m-new"]);
    });

    it("refuses a set below the changelog floor, naming the deployed cursor", async () => {
        expect.assertions(2);

        shard.changes = [message(5, "e"), message(6, "f")];

        const response = await shard.fetch(rpc(ADMIN_FUNCTIONS.commitRemoteWrites, set, asRoot));

        expect(response.status).toBe(409);
        await expect(errorOf(response)).resolves.toMatchObject({ code: "REMOTE_WRITE_CONFLICT", data: { conflict: "below-floor", cursor: 6 } });
    });

    it("audits a set the deployed writer refused", async () => {
        expect.assertions(2);

        shard.failInsert = true;

        const response = await shard.fetch(rpc(ADMIN_FUNCTIONS.commitRemoteWrites, { ...set, functionPath: "messages:send" }, asRoot));

        expect(response.status).toBe(500);
        await expect(auditOf(shard)).resolves.toContainEqual(
            expect.objectContaining({ detail: expect.objectContaining({ functionPath: "messages:send" }), op: "remoteDevWriteFailed" }),
        );
    });

    it("answers a malformed set as a bad request, writes nothing and audits the attempt", async () => {
        expect.assertions(3);

        const response = await shard.fetch(
            rpc(ADMIN_FUNCTIONS.commitRemoteWrites, { ...set, functionPath: "messages:send", writes: [{ op: "wipeShard", table: "messages" }] }, asRoot),
        );

        expect(response.status).toBe(400);
        expect(shard.replayed).toStrictEqual([]);
        await expect(auditOf(shard)).resolves.toContainEqual(
            expect.objectContaining({
                detail: expect.objectContaining({ baseSeq: 1, error: "BAD_REQUEST", functionPath: "messages:send", token: "root" }),
                op: "remoteDevWriteFailed",
            }),
        );
    });

    it("validates against the epoch current under the writer gate, not the one the call arrived at", () => {
        expect.assertions(1);

        let epoch = "epoch-1";
        const view = new (class extends ShardDO {
            // eslint-disable-next-line class-methods-use-this -- the deployed side serves admin ops only here
            public override async handleRpc(): Promise<unknown> {
                throw new Error("unused");
            }

            public ownerView(): RemoteWriteOwnerView | undefined {
                return this.remoteWriteOwnerView();
            }

            // eslint-disable-next-line class-methods-use-this -- a scripted epoch that a restore moves
            protected override currentCdcEpoch(): string {
                return epoch;
            }
        })(
            { acceptWebSocket() {}, getWebSockets: () => [], id: { name: "tenant-7" }, storage: { sql: database.sql } } as unknown as ShardDOState,
            {},
        ).ownerView();

        // A restore while the set waited for the gate.
        epoch = "epoch-2";

        expect(view?.epoch()).toBe("epoch-2");
    });
});
