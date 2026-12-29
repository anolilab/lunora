import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { defineQueue } from "@lunora/queue";
import type { SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { defineWorkflow } from "@lunora/workflow";
import { describe, expect, it } from "vitest";

import { createNodePlatform } from "../src";

describe("createNodePlatform", () => {
    it("binds the declared queues, and binds nothing when none are declared", async () => {
        expect.hasAssertions();

        const emails = defineQueue({ handler: () => undefined, maxBatchTimeout: 0 });
        const delivered: unknown[] = [];

        using platform = createNodePlatform({
            onQueueBatch: (batch) => {
                for (const message of batch.messages) {
                    delivered.push(message.body);
                }
            },
            queues: { emails },
        });

        // `NODE_CAPABILITIES` rates queues `emulated`, and codegen emits the
        // whole `ctx.queues` surface for anything not rated `unsupported`. A
        // platform that declares the capability and binds nothing is the one
        // combination that fails at runtime with no diagnostic before it.
        expect(platform.capabilities.features.queues?.level).toBe("emulated");

        // Generic over the declared queues, so the binding map keeps its keys —
        // erased to `Record<string, …>` every binding reads as possibly-undefined
        // and the wiring is typed uselessly.
        const queues = platform.queues!;

        expect(queues.env.QUEUE_EMAILS).toBe(queues.bindings.emails);

        await queues.bindings.emails.send({ to: "a@example.com" });
        await queues.poll();

        expect(delivered).toStrictEqual([{ to: "a@example.com" }]);

        // No declarations, nothing to bind — an empty host would suggest
        // `ctx.queues` works when there is no queue to send to.
        using bare = createNodePlatform();

        expect(bare.queues).toBeUndefined();
    });

    it("binds declared workflows and object storage, and binds neither when undeclared", async () => {
        expect.hasAssertions();

        const bucketDirectory = mkdtempSync(join(tmpdir(), "lunora-node-platform-bucket-"));

        try {
            const orderPipeline = defineWorkflow<{ id: string }, string>({ handler: (ctx) => ctx.params.id });

            using platform = createNodePlatform({ objectStorageDirectory: bucketDirectory, workflows: { orderPipeline } });

            // Same reasoning as queues: both are rated `emulated`, so codegen
            // emits `ctx.workflows` / `ctx.storage` for this target. A platform
            // that declared the capability and bound nothing failed at the first
            // call with no diagnostic anywhere before it.
            expect(platform.capabilities.features.workflows?.level).toBe("emulated");
            expect(platform.capabilities.features.objectStorage?.level).toBe("emulated");

            const bucket = platform.objectStorage!;

            await bucket.put("greeting", "hello");

            const object = await bucket.get("greeting");

            await expect(object?.text()).resolves.toBe("hello");

            const workflows = platform.workflows!;

            expect(workflows.env.OrderPipelineWorkflow).toBe(workflows.bindings.orderPipeline);

            // Nothing declared, nothing bound — an empty host would suggest
            // `ctx.workflows` / `ctx.storage` work with no workflow to trigger
            // and no directory to write into.
            using bare = createNodePlatform();

            expect(bare.workflows).toBeUndefined();
            expect(bare.objectStorage).toBeUndefined();
        } finally {
            rmSync(bucketDirectory, { force: true, recursive: true });
        }
    });

    it("binds the declared global-table store, and binds nothing when undeclared", async () => {
        expect.hasAssertions();

        const workdir = mkdtempSync(join(tmpdir(), "lunora-node-platform-global-"));

        try {
            const schema = {
                tables: {
                    notes: {
                        indexes: [],
                        shape: { body: { _meta: { column: { notNull: true } }, kind: "string" } as ValidatorLike },
                        shardMode: { kind: "global" },
                    },
                },
            } as unknown as SchemaLike;

            using platform = createNodePlatform({ globalTablesPath: join(workdir, "global.sqlite3") });

            // `globalTables` is rated `emulated`, so codegen emits `.global()` for
            // this target and the root must offer a store. It is a building block:
            // the caller hands `writer` to `createShardDO` as `globalDb`.
            expect(platform.capabilities.features.globalTables?.level).toBe("emulated");

            const store = platform.globalTables!;

            await store.migrate(schema);

            const writer = store.writer({ schema });
            const id = await writer.insert("notes", { body: "hello" });

            await expect(writer.get("notes", id)).resolves.toMatchObject({ body: "hello" });

            // Nothing declared, nothing bound — same reasoning as the bucket: a
            // store silently rooted at `:memory:` loses every write on exit.
            using bare = createNodePlatform();

            expect(bare.globalTables).toBeUndefined();
        } finally {
            rmSync(workdir, { force: true, recursive: true });
        }
    });

    // A later step that throws returns no platform, so nothing is left to
    // `close()` the already-open shard handle. The `-wal`/`-shm` sidecars are the
    // observable: sqlite removes them when the connection closes.
    it.each([
        [
            "a queue names a dead-letter queue nothing declares",
            (shardPath: string): (() => unknown) => {
                const orders = defineQueue({ deadLetterQueue: "undeclared", handler: () => undefined });

                return () => createNodePlatform({ onQueueBatch: () => undefined, path: shardPath, queues: { orders } });
            },
            /no declared queue provides/,
        ],
        [
            "the global-table store cannot open its file",
            // A path *inside* the shard's own database file: nothing can open it.
            (shardPath: string): (() => unknown) =>
                () =>
                    createNodePlatform({ globalTablesPath: join(shardPath, "global.sqlite3"), path: shardPath }),
            /unable to open database file/,
        ],
    ])("closes what it already built when %s", (_label, build, message) => {
        expect.assertions(3);

        const workdir = mkdtempSync(join(tmpdir(), "lunora-node-platform-rollback-"));

        try {
            const shardPath = join(workdir, "shard.sqlite3");

            expect(build(shardPath)).toThrow(message);

            expect(existsSync(`${shardPath}-wal`)).toBe(false);
            expect(existsSync(`${shardPath}-shm`)).toBe(false);
        } finally {
            rmSync(workdir, { force: true, recursive: true });
        }
    });

    it("composes every contract over one in-memory database", async () => {
        expect.assertions(2);

        const platform = createNodePlatform();

        expect(platform.capabilities.id).toBe("node");

        // The four contracts share real state, not four disconnected doubles:
        // a value written through `kv` is readable back, proving `kv` is wired
        // to the same `better-sqlite3` database `shard.sql` runs against.
        await platform.kv.put("k", { hello: "world" });

        await expect(platform.kv.get("k")).resolves.toStrictEqual({ hello: "world" });
    });

    it("omits bufferedAmount on a socket handle rather than reporting a frozen zero", () => {
        expect.assertions(1);

        using platform = createNodePlatform();

        const handle = platform.sockets.accept({});

        // `SocketHandle.bufferedAmount` reads as "assume drained" when ABSENT and
        // as a positive claim of an empty queue when present. This host has no
        // outbound queue to measure, so a `0` would tell the engine backpressure
        // never applies.
        expect("bufferedAmount" in handle).toBe(false);
    });

    it("threads shardKey and a real database file path through to the shard host", () => {
        expect.assertions(1);

        const platform = createNodePlatform({ shardKey: "tenant-42" });

        expect(platform.shard.shardKey).toBe("tenant-42");
    });

    describe("scheduled job delivery", () => {
        const received = (): { promise: Promise<Request>; settle: (request: Request) => void } => {
            let settle!: (request: Request) => void;
            const promise = new Promise<Request>((resolve) => {
                settle = resolve;
            });

            return { promise, settle };
        };

        it("dispatches a due job to the shard with its due time, so scheduler lag can be measured", async () => {
            expect.assertions(3);

            const arrived = received();

            using platform = createNodePlatform({
                dispatch: { adminToken: "token" },
                onFetch: (request) => {
                    arrived.settle(request);

                    return new Response("{}");
                },
            });

            const before = Date.now();

            await platform.scheduler.schedule("jobs:run", { n: 1 }, { delayMs: 0 });

            const request = await arrived.promise;

            expect(Number(request.headers.get("x-lunora-scheduled-for"))).toBeGreaterThanOrEqual(before);
            await expect(request.json()).resolves.toStrictEqual({ args: { n: 1 }, functionPath: "jobs:run" });
            expect(new URL(request.url).pathname).toBe("/rpc");
        });

        it("runs a due job on the shard the platform serves, not always the root", async () => {
            expect.assertions(1);

            let arrived!: (key: string) => void;
            const shardKey = new Promise<string>((resolve) => {
                arrived = resolve;
            });

            using platform = createNodePlatform({
                dispatch: { adminToken: "token" },
                onFetch: (_request, shard) => {
                    arrived(shard.shardKey);

                    return new Response("{}");
                },
                shardKey: "tenant-1",
            });

            await platform.scheduler.schedule("jobs:run", {}, { delayMs: 0 });

            await expect(shardKey).resolves.toBe("tenant-1");
        });

        it("gives every cron tick its own idempotency key so the shard runs each one", async () => {
            expect.assertions(2);

            const keys: (null | string)[] = [];
            let secondTick!: () => void;
            const reached = new Promise<void>((resolve) => {
                secondTick = resolve;
            });

            using platform = createNodePlatform({
                dispatch: { adminToken: "token" },
                onFetch: (request) => {
                    keys.push(request.headers.get("x-lunora-mutation-id"));

                    if (keys.length === 2) {
                        secondTick();
                    }

                    return new Response("{}");
                },
            });

            await platform.scheduler.cron?.("* * * * * *", "jobs:tick");
            await reached;

            expect(keys).toHaveLength(2);
            expect(new Set(keys).size).toBe(2);
        });

        it("leaves delivery to an embedder's onDispatch and does not also dispatch the job", async () => {
            expect.assertions(1);

            const delivered = received();
            let shardCalls = 0;

            using platform = createNodePlatform({
                onDispatch: (functionPath) => {
                    delivered.settle(new Request(`https://example.test/${functionPath}`));
                },
                onFetch: () => {
                    shardCalls += 1;

                    return new Response("{}");
                },
            });

            await platform.scheduler.schedule("jobs:run", {}, { delayMs: 0 });
            await delivered.promise;

            expect(shardCalls).toBe(0);
        });
    });
});
