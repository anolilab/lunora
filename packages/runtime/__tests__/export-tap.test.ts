import { createHmac } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import type { ExportBatch, ExportCursorStore } from "../src/export-tap";
import {
    createKvCursorStore,
    createMemoryCursorStore,
    defineExportSink,
    r2Sink,
    runExportTap,
    sanitizeChange,
    verifyWebhookDelivery,
    verifyWebhookSignature,
    webhookExportSink,
} from "../src/export-tap";
import type { QueryCoordinator } from "../src/query-coordinator";
import type { ShardNamespaceLike } from "../src/resolve-shard";

const noopShardDO: ShardNamespaceLike = {
    get: () => {
        return { fetch: async () => new Response("ok") };
    },
    idFromName: (name) => {
        return { __name: name };
    },
};

/** Build a fake coordinator whose `orchestrateCdcSync` returns scripted per-shard pages, recording the requests it was called with. */
const fakeCoordinator = (
    pages: (
        cursors: Record<string, number>,
        epochs: Record<string, string>,
    ) => {
        failed: number;
        ok: number;
        shards: ReadonlyArray<{
            changes?: ReadonlyArray<Record<string, unknown>>;
            cursor: number;
            epoch?: string;
            error?: { message: string; timedOut: boolean };
            shardKey: string;
        }>;
    },
) => {
    const calls: Record<string, number>[] = [];
    const requests: { defaultShardKey: string | null; epochs?: Record<string, string>; limit?: number }[] = [];
    const coordinator = {
        orchestrateCdcSync: async (
            _namespace: ShardNamespaceLike,
            request: { cursors?: Record<string, number>; defaultShardKey: string | null; epochs?: Record<string, string>; limit?: number },
        ) => {
            calls.push({ ...request.cursors });
            requests.push({ defaultShardKey: request.defaultShardKey, epochs: request.epochs, limit: request.limit });

            return pages(request.cursors ?? {}, request.epochs ?? {});
        },
    } as unknown as QueryCoordinator;

    return { calls, coordinator, requests };
};

const change = (table: string, id: string, seq: number): Record<string, unknown> => {
    return { doc: { _id: id, v: seq }, id, op: "insert", seq, table, ts: seq };
};

describe("export-tap — continuous CDC drain", () => {
    it("delivers an ordered per-shard change event at-least-once and advances a resumable cursor", async () => {
        expect.assertions(6);

        const store = createMemoryCursorStore();
        const delivered: ExportBatch[] = [];
        const sink = defineExportSink({
            deliver: async (batch) => {
                delivered.push(batch);
            },
            name: "warehouse",
        });

        const { calls, coordinator } = fakeCoordinator(() => {
            return {
                failed: 0,
                ok: 2,
                shards: [
                    { changes: [change("messages", "m1", 1), change("messages", "m2", 2)], cursor: 2, shardKey: "tenant-a" },
                    { changes: [change("messages", "m3", 5)], cursor: 5, shardKey: "tenant-b" },
                ],
            };
        });

        const result = await runExportTap({ coordinator, cursorStore: store, defaultShardKey: null, shardDO: noopShardDO, sink, tables: ["messages"] });

        expect(result.delivered).toBe(3);
        expect(result.failures).toEqual([]);
        // Per-shard ordering preserved (seq 1 then 2 for tenant-a).
        expect(delivered.find((b) => b.shardKey === "tenant-a")?.changes.map((c) => c.seq)).toEqual([1, 2]);
        // Cursor persisted durably per shard.
        expect(store.snapshot()["warehouse"]).toEqual({ "tenant-a": { cursor: 2 }, "tenant-b": { cursor: 5 } });

        // A second pass resumes from the persisted cursor (no re-scan from zero).
        await runExportTap({ coordinator, cursorStore: store, defaultShardKey: null, shardDO: noopShardDO, sink, tables: ["messages"] });

        expect(calls[0]).toEqual({});
        expect(calls[1]).toEqual({ "tenant-a": 2, "tenant-b": 5 });
    });

    it("applies backpressure on sink failure without advancing the failed shard's cursor or stalling others", async () => {
        expect.assertions(5);

        const store = createMemoryCursorStore();

        // Sink rejects only for tenant-a; tenant-b always succeeds.
        const sink = defineExportSink({
            deliver: async (batch) => {
                if (batch.shardKey === "tenant-a") {
                    throw new Error("sink 503");
                }
            },
            name: "flaky",
        });

        const { coordinator } = fakeCoordinator(() => {
            return {
                failed: 0,
                ok: 2,
                shards: [
                    { changes: [change("t", "a1", 1)], cursor: 1, shardKey: "tenant-a" },
                    { changes: [change("t", "b1", 3)], cursor: 3, shardKey: "tenant-b" },
                ],
            };
        });

        const result = await runExportTap({
            coordinator,
            cursorStore: store,
            defaultShardKey: null,
            initialBackoffMs: 0,
            maxRetries: 2,
            shardDO: noopShardDO,
            sink,
            sleep: async () => undefined,
            tables: ["t"],
        });

        // tenant-b drained; tenant-a left for retry (backpressure), not fatal.
        expect(result.delivered).toBe(1);
        expect(result.failures.map((f) => f.shardKey)).toEqual(["tenant-a"]);
        expect(result.hasMore).toBe(true);
        // Only the healthy shard's cursor advanced; the failed shard stays at 0.
        expect(store.snapshot()["flaky"]).toEqual({ "tenant-b": { cursor: 3 } });
        expect(store.snapshot()["flaky"]?.["tenant-a"]).toBeUndefined();
    });

    it("retries with backoff then re-delivers on the next pass (at-least-once replay)", async () => {
        expect.assertions(3);

        const store = createMemoryCursorStore();
        const sleep = vi.fn<(ms: number) => Promise<void>>(async () => undefined);
        let failFirstTwo = 2;
        const deliver = vi.fn<() => Promise<void>>(async () => {
            if (failFirstTwo > 0) {
                failFirstTwo -= 1;

                throw new Error("transient");
            }
        });
        const sink = defineExportSink({ deliver, name: "retry" });

        const { coordinator } = fakeCoordinator((cursors) => {
            return {
                failed: 0,
                ok: 1,
                // Same change re-offered while the cursor has not advanced past it.
                shards: [{ changes: cursors["s"] === undefined ? [change("t", "x1", 1)] : [], cursor: 1, shardKey: "s" }],
            };
        });

        await runExportTap({
            coordinator,
            cursorStore: store,
            defaultShardKey: null,
            initialBackoffMs: 10,
            maxRetries: 3,
            shardDO: noopShardDO,
            sink,
            sleep,
            tables: ["t"],
        });

        // 2 failures + 1 success = 3 deliver calls, 2 backoff sleeps.
        expect(deliver).toHaveBeenCalledTimes(3);
        expect(sleep).toHaveBeenCalledTimes(2);
        expect(store.snapshot()["retry"]).toEqual({ s: { cursor: 1 } });
    });

    it("webhookExportSink posts NDJSON and rejects on a non-2xx (driving retry)", async () => {
        expect.assertions(3);

        const seen: { body: string; headers: Record<string, string> }[] = [];
        const fetchImpl = vi.fn<(url: string, init: { body: string; headers: Record<string, string> }) => Promise<{ ok: boolean; status: number }>>(
            async (_url, init) => {
                seen.push({ body: init.body, headers: init.headers });

                return { ok: false, status: 502 };
            },
        );
        const sink = webhookExportSink({ fetchImpl, name: "hook", url: "https://sink.example/ingest" });

        await expect(sink.deliver({ changes: [sanitizeChange(change("t", "1", 1))], cursor: 1, shardKey: "s", sink: "hook" })).rejects.toThrow(/502/u);

        expect(seen[0]?.headers["x-lunora-shard"]).toBe("s");
        expect(seen[0]?.body.trim()).toBe(JSON.stringify(sanitizeChange(change("t", "1", 1))));
    });

    it("r2Sink writes an NDJSON object keyed by shard + cursor", async () => {
        expect.assertions(2);

        const puts: { key: string; value: string }[] = [];
        const bucket = {
            put: async (key: string, value: string) => {
                puts.push({ key, value });
            },
        };
        const sink = r2Sink({ bucket, name: "r2", prefix: "cdc" });

        await sink.deliver({ changes: [sanitizeChange(change("t", "1", 7))], cursor: 7, shardKey: "tenant-a", sink: "r2" });

        expect(puts[0]?.key).toBe("cdc/tenant-a/7.ndjson");
        expect(puts[0]?.value.trim()).toBe(JSON.stringify(sanitizeChange(change("t", "1", 7))));
    });

    it("decodes wire-tagged bigint and bytes docs before a sink sees them", async () => {
        expect.assertions(4);

        // The raw CDC record arrives wire-form from the shard admin RPC; both
        // built-in sinks NDJSON-encode it straight to a third party, so the tags
        // must be values by the time `sanitizeChange` hands the batch over.
        const wireChange = {
            doc: { _id: "r1", blob: ["$lunora.wire$", "bytes", "AQID"], count: ["$lunora.wire$", "bigint", "42"] },
            id: "r1",
            op: "insert",
            seq: 1,
            table: "rows",
            ts: 5,
        };
        const batch: ExportBatch = { changes: [sanitizeChange(wireChange)], cursor: 1, shardKey: "s", sink: "hook" };

        expect(batch.changes[0]?.doc).toEqual({ _id: "r1", blob: "AQID", count: "42" });

        const seen: string[] = [];
        const fetchImpl = vi.fn<(url: string, init: { body: string }) => Promise<{ ok: boolean; status: number }>>(async (_url, init) => {
            seen.push(init.body);

            return { ok: true, status: 200 };
        });

        await webhookExportSink({ fetchImpl, name: "hook", url: "https://sink.example/ingest" }).deliver(batch);

        expect(seen[0]).toContain('"count":"42"');
        expect(seen[0]).not.toContain("$lunora.wire$");

        const puts: string[] = [];

        await r2Sink({
            bucket: {
                put: async (_key: string, value: string) => {
                    puts.push(value);
                },
            },
            name: "r2",
        }).deliver({ ...batch, sink: "r2" });

        expect(puts[0]).not.toContain("$lunora.wire$");
    });
});

describe("export-tap — empty shard discovery and page-size accounting", () => {
    it("forwards `defaultShardKey` so a root-DO app is drained instead of fanning out to nothing", async () => {
        expect.assertions(2);

        // A registry only knows the keys an app registers for its `.shardBy(...)`
        // tables, so a plain root-DO app discovers `[]`. Without this the tap fans
        // out to no shards and returns `{ delivered: 0, hasMore: false }` against a
        // full change feed — success reported over zero shards.
        const { coordinator, requests } = fakeCoordinator(() => {
            return { failed: 0, ok: 1, shards: [{ changes: [change("t", "r1", 1)], cursor: 1, shardKey: "__root__" }] };
        });

        const result = await runExportTap({
            coordinator,
            cursorStore: createMemoryCursorStore(),
            defaultShardKey: "__root__",
            shardDO: noopShardDO,
            sink: defineExportSink({ deliver: async () => undefined, name: "warehouse" }),
            tables: ["t"],
        });

        expect(requests[0]?.defaultShardKey).toBe("__root__");
        expect(result.delivered).toBe(1);
    });

    // Regression: `defaultShardKey` was optional here and forwarded as
    // `undefined`, so a tap that simply never mentioned it drained zero shards
    // and reported success. `null` is now the only way to ask for that, and it
    // has to be written down.
    it("forwards an explicit `null` unchanged (an empty fan-out stays empty)", async () => {
        expect.assertions(1);

        const { coordinator, requests } = fakeCoordinator(() => {
            return { failed: 0, ok: 0, shards: [] };
        });

        await runExportTap({
            coordinator,
            cursorStore: createMemoryCursorStore(),
            defaultShardKey: null,
            shardDO: noopShardDO,
            sink: defineExportSink({ deliver: async () => undefined, name: "warehouse" }),
            tables: ["t"],
        });

        expect(requests[0]?.defaultShardKey).toBeNull();
    });

    it("reports `hasMore` on a full page even when the caller passed no `limit`", async () => {
        expect.assertions(2);

        // `limit` is optional and the shard clamps an absent one to 1000, so
        // comparing the page length against `undefined` reported "caught up" while
        // a full page was still pending — a cron drained 1000 rows per tick out of
        // an arbitrarily large backlog and called itself done.
        const full = Array.from({ length: 1000 }, (_value, index) => change("t", `r${String(index)}`, index + 1));
        const { coordinator } = fakeCoordinator(() => {
            return { failed: 0, ok: 1, shards: [{ changes: full, cursor: 1000, shardKey: "__root__" }] };
        });

        const result = await runExportTap({
            coordinator,
            cursorStore: createMemoryCursorStore(),
            defaultShardKey: "__root__",
            shardDO: noopShardDO,
            sink: defineExportSink({ deliver: async () => undefined, name: "warehouse" }),
            tables: ["t"],
        });

        expect(result.delivered).toBe(1000);
        expect(result.hasMore).toBe(true);
    });

    it("reports `hasMore: false` on a short page with no `limit`", async () => {
        expect.assertions(1);

        const { coordinator } = fakeCoordinator(() => {
            return { failed: 0, ok: 1, shards: [{ changes: [change("t", "r1", 1)], cursor: 1, shardKey: "__root__" }] };
        });

        const result = await runExportTap({
            coordinator,
            cursorStore: createMemoryCursorStore(),
            defaultShardKey: "__root__",
            shardDO: noopShardDO,
            sink: defineExportSink({ deliver: async () => undefined, name: "warehouse" }),
            tables: ["t"],
        });

        expect(result.hasMore).toBe(false);
    });
});

describe("export-tap — CDC epoch", () => {
    const drain = async (
        coordinator: QueryCoordinator,
        cursorStore: ExportCursorStore,
        deliver: (batch: ExportBatch) => Promise<void> = async () => undefined,
    ) =>
        runExportTap({
            coordinator,
            cursorStore,
            defaultShardKey: null,
            shardDO: noopShardDO,
            sink: defineExportSink({ deliver, name: "warehouse" }),
            tables: ["t"],
        });

    const memoryKv = (initial: Record<string, string>) => {
        const values = new Map(Object.entries(initial));

        return {
            get: async (key: string): Promise<unknown> => JSON.parse(values.get(key) ?? "null"),
            put: async (key: string, value: string) => {
                values.set(key, value);
            },
            values,
        };
    };

    it("stores each shard's epoch with its cursor and sends it on the next pass", async () => {
        expect.assertions(4);

        const store = createMemoryCursorStore();
        const { coordinator, requests } = fakeCoordinator(() => {
            return {
                failed: 0,
                ok: 3,
                shards: [
                    { changes: [change("t", "a1", 2)], cursor: 2, epoch: "epoch-a", shardKey: "acked" },
                    { changes: [], cursor: 7, epoch: "epoch-b", shardKey: "empty" },
                    // A shard without a changelog reports no epoch.
                    { changes: [], cursor: 0, shardKey: "pre-cdc" },
                ],
            };
        });

        const result = await drain(coordinator, store);

        expect(store.snapshot()["warehouse"]).toEqual({
            acked: { cursor: 2, epoch: "epoch-a" },
            empty: { cursor: 7, epoch: "epoch-b" },
            "pre-cdc": { cursor: 0 },
        });
        expect(result.cursors).toEqual({ acked: 2, empty: 7, "pre-cdc": 0 });

        await drain(coordinator, store);

        expect(requests[0]?.epochs).toEqual({});
        expect(requests[1]?.epochs).toEqual({ acked: "epoch-a", empty: "epoch-b" });
    });

    it("keeps the position of a KV entry stored as a bare number and adds the epoch on the next pass", async () => {
        expect.assertions(4);

        const storeKey = "__lunora_source_cursor:export:warehouse";
        const kv = memoryKv({ [storeKey]: JSON.stringify({ broken: { epoch: "e" }, s1: 12 }) });
        const store = createKvCursorStore(kv);
        const { calls, coordinator, requests } = fakeCoordinator((cursors) => {
            return { failed: 0, ok: 1, shards: [{ changes: [], cursor: cursors["s1"] ?? 0, epoch: "epoch-1", shardKey: "s1" }] };
        });

        await drain(coordinator, store);

        expect(calls[0]).toEqual({ s1: 12 });
        expect(requests[0]?.epochs).toEqual({});
        expect(JSON.parse(kv.values.get(storeKey) ?? "null")).toEqual({ s1: { cursor: 12, epoch: "epoch-1" } });
        await expect(store.read("warehouse")).resolves.toEqual({ s1: { cursor: 12, epoch: "epoch-1" } });
    });

    /** One shard's log, refusing a cursor the way `runShardCdcSync` does: by epoch, then by high-watermark. */
    const shardPage = (log: { epoch: string; seq: number }, sinceSeq: number, sinceEpoch: string | undefined) => {
        if ((sinceEpoch !== undefined && sinceEpoch !== log.epoch) || sinceSeq > log.seq) {
            return { cursor: sinceSeq, epoch: sinceEpoch, error: { code: "CDC_TIMELINE_FORKED", message: "the changelog forked", timedOut: false } };
        }

        const changes = Array.from({ length: log.seq - sinceSeq }, (_value, index) => change("t", `r${String(sinceSeq + index + 1)}`, sinceSeq + index + 1));

        return { changes, cursor: log.seq, epoch: log.epoch };
    };

    it("reports a forked shard as a failure with its entry unchanged while other shards advance", async () => {
        expect.assertions(4);

        const store = createMemoryCursorStore();

        await store.write("warehouse", { forked: { cursor: 10, epoch: "old" }, healthy: { cursor: 1, epoch: "live" } });

        const { coordinator } = fakeCoordinator((cursors, epochs) => {
            return {
                failed: 1,
                ok: 1,
                shards: [
                    { ...shardPage({ epoch: "new", seq: 20 }, cursors["forked"] ?? 0, epochs["forked"]), shardKey: "forked" },
                    { ...shardPage({ epoch: "live", seq: 3 }, cursors["healthy"] ?? 0, epochs["healthy"]), shardKey: "healthy" },
                ],
            };
        });

        const result = await drain(coordinator, store);

        expect(result.failures).toEqual([{ error: "the changelog forked", shardKey: "forked" }]);
        expect(result.delivered).toBe(2);
        expect(result.cursors).toEqual({ forked: 10, healthy: 3 });
        expect(store.snapshot()["warehouse"]).toEqual({ forked: { cursor: 10, epoch: "old" }, healthy: { cursor: 3, epoch: "live" } });
    });

    it("does not resume a rewound log that has climbed past the stored cursor", async () => {
        expect.assertions(4);

        const store = createMemoryCursorStore();
        const deliveredSeqs: (number | undefined)[] = [];
        let log = { epoch: "before-restore", seq: 10 };
        const { coordinator } = fakeCoordinator((cursors, epochs) => {
            return { failed: 0, ok: 1, shards: [{ ...shardPage(log, cursors["s1"] ?? 0, epochs["s1"]), shardKey: "s1" }] };
        });
        const deliver = async (batch: ExportBatch): Promise<void> => {
            deliveredSeqs.push(...batch.changes.map((entry) => entry.seq));
        };

        await drain(coordinator, store, deliver);

        expect(deliveredSeqs).toHaveLength(10);

        // Restored to seq 4, then written up to 15: seqs 5 to 10 now name rows the sink never received.
        log = { epoch: "after-restore", seq: 15 };

        const result = await drain(coordinator, store, deliver);

        expect(result.failures.map((failure) => failure.shardKey)).toEqual(["s1"]);
        expect(deliveredSeqs).toHaveLength(10);
        expect(store.snapshot()["warehouse"]).toEqual({ s1: { cursor: 10, epoch: "before-restore" } });
    });
});

describe("webhookExportSink — signing, replay rejection and filters", () => {
    type Sent = { body: string; headers: Record<string, string> };

    const recordingFetch = (sent: Sent[], status = 200) =>
        vi.fn<(url: string, init: Sent & { method: string }) => Promise<{ ok: boolean; status: number }>>(async (_url, init) => {
            sent.push({ body: init.body, headers: init.headers });

            return { ok: status >= 200 && status < 300, status };
        });

    const secret = "test-signing-secret";
    const nowMs = 1_800_000_000_000;
    const batchOf = (...changes: Record<string, unknown>[]): ExportBatch => {
        return { changes: changes.map((raw) => sanitizeChange(raw)), cursor: 9, shardKey: "s1", sink: "hook" };
    };

    // The headers are computed here with node:crypto, not with the signer under test. `v1` is the body-only format
    // `@lunora/notify` documents; `v2` is the export delivery format, which also covers the identity headers.
    const referenceHeader = (key: string, body: string, ts: number): string =>
        `t=${String(ts)},v1=${createHmac("sha256", key)
            .update(`${String(ts)}.${body}`)
            .digest("hex")}`;
    const referenceDeliveryHeader = (key: string, body: string, ts: number, identity: [string, string, string, null | string, string]): string =>
        `t=${String(ts)},v2=${createHmac("sha256", key)
            .update(`lunora-delivery.v2.${String(ts)}.${JSON.stringify(identity)}.${body}`)
            .digest("hex")}`;

    /** Verify a recorded request as a receiver would: from its headers, with `signature` standing in for the signature header when given. */
    const verifyRecorded = async (request: Sent, options: { now: number; toleranceSeconds?: number }, signature?: string, key = secret): Promise<boolean> =>
        verifyWebhookDelivery(key, request.body, { ...request.headers, "x-lunora-signature": signature ?? request.headers["x-lunora-signature"] }, options);

    it("signs each delivery over the body and its identity headers, and the receiver verifies it", async () => {
        expect.assertions(5);

        const sent: Sent[] = [];
        const sink = webhookExportSink({ fetchImpl: recordingFetch(sent), name: "hook", now: () => nowMs, secret, url: "https://r.example/in" });

        await sink.deliver(batchOf(change("t", "1", 1)));

        const request = sent[0] as Sent;
        const { headers } = request;

        expect(headers["x-lunora-delivery-id"]).toBe("hook:s1:9");
        expect(headers["x-lunora-signature"]).toMatch(/^t=\d+,v2=[0-9a-f]{64}$/u);
        expect(headers["x-lunora-signature"]).toBe(referenceDeliveryHeader(secret, request.body, nowMs / 1000, ["hook", "s1", "9", null, "hook:s1:9"]));
        await expect(verifyRecorded(request, { now: nowMs + 1000 })).resolves.toBe(true);
        // A receiver that hands over a `Headers` object verifies the same request.
        await expect(verifyWebhookDelivery(secret, request.body, new Headers(headers), { now: nowMs + 1000 })).resolves.toBe(true);
    });

    // The literal wire output, so a refactor of how the headers are assembled cannot change a byte a receiver reads.
    it("sends exactly these headers and body for a signed, filtered delivery with mixed-case custom headers", async () => {
        expect.assertions(2);

        const sent: Sent[] = [];

        await webhookExportSink({
            fetchImpl: recordingFetch(sent),
            filter: { tables: ["t"] },
            headers: { "Content-Type": "application/x-custom", "X-Lunora-Cursor": "forged", "X-Trace": "abc" },
            name: "hook",
            now: () => nowMs,
            secret,
            url: "https://r.example/in",
        }).deliver(batchOf(change("t", "1", 1)));

        expect(sent[0]?.body).toBe('{"op":"insert","table":"t","doc":{"_id":"1","v":1},"id":"1","seq":1,"ts":1}\n');
        expect(sent[0]?.headers).toStrictEqual({
            "content-type": "application/x-custom",
            "x-lunora-cursor": "9",
            "x-lunora-delivery-id": "hook:s1:9:tables=t;actions=",
            "x-lunora-filter": "tables=t;actions=",
            "x-lunora-shard": "s1",
            "x-lunora-signature": "t=1800000000,v2=fa918cd15d973fadb69da7822a19e43d7aa2cd7c787bd5279263412a4682ad44",
            "x-lunora-sink": "hook",
            "x-trace": "abc",
        });
    });

    it("rejects a captured delivery replayed with another cursor, delivery id, shard, sink or filter", async () => {
        expect.assertions(8);

        const sent: Sent[] = [];

        await webhookExportSink({
            fetchImpl: recordingFetch(sent),
            filter: { tables: ["t"] },
            name: "hook",
            now: () => nowMs,
            secret,
            url: "https://r.example/in",
        }).deliver(batchOf(change("t", "1", 1)));

        const request = sent[0] as Sent;
        const options = { now: nowMs };
        const replayed = async (headers: Record<string, string>, without?: string): Promise<boolean> => {
            const kept = Object.fromEntries(Object.entries(request.headers).filter(([name]) => name !== without));

            return verifyWebhookDelivery(secret, request.body, { ...kept, ...headers }, options);
        };

        await expect(replayed({})).resolves.toBe(true);
        await expect(replayed({ "x-lunora-cursor": "10" })).resolves.toBe(false);
        await expect(replayed({ "x-lunora-delivery-id": "hook:s1:10:tables=t;actions=" })).resolves.toBe(false);
        await expect(replayed({ "x-lunora-shard": "s2" })).resolves.toBe(false);
        await expect(replayed({ "x-lunora-sink": "other" })).resolves.toBe(false);
        await expect(replayed({ "x-lunora-filter": "tables=u;actions=" })).resolves.toBe(false);
        // Dropping the filter header is a different identity from the one signed, and so is dropping any identity header.
        await expect(replayed({}, "x-lunora-filter")).resolves.toBe(false);
        await expect(replayed({}, "x-lunora-delivery-id")).resolves.toBe(false);
    });

    it("keeps an absent filter distinct from an empty one, and a colon in a shard key from a field boundary", async () => {
        expect.assertions(3);

        const sent: Sent[] = [];
        const sink = webhookExportSink({ fetchImpl: recordingFetch(sent), name: "hook", now: () => nowMs, secret, url: "https://r.example/in" });

        await sink.deliver({ ...batchOf(change("t", "1", 1)), shardKey: "a:b", sink: "hook" });

        const request = sent[0] as Sent;

        await expect(verifyRecorded(request, { now: nowMs })).resolves.toBe(true);
        // `hook:a` + `b:9` spells the same delivery id text as `hook` + `a:b:9` would, and must not verify as it.
        await expect(
            verifyWebhookDelivery(secret, request.body, { ...request.headers, "x-lunora-shard": "b", "x-lunora-sink": "hook:a" }, { now: nowMs }),
        ).resolves.toBe(false);
        await expect(verifyWebhookDelivery(secret, request.body, { ...request.headers, "x-lunora-filter": "" }, { now: nowMs })).resolves.toBe(false);
    });

    it("keeps the body-only format and the delivery format apart, in both directions", async () => {
        expect.assertions(4);

        const sent: Sent[] = [];

        await webhookExportSink({ fetchImpl: recordingFetch(sent), name: "hook", now: () => nowMs, secret, url: "https://r.example/in" }).deliver(
            batchOf(change("t", "1", 1)),
        );

        const request = sent[0] as Sent;
        const bodyOnly = referenceHeader(secret, request.body, nowMs / 1000);

        // A delivery signature is not a `v1` signature, and a `ctx.notify.webhook` signature carries no identity.
        await expect(verifyWebhookSignature(secret, request.body, request.headers["x-lunora-signature"], { now: nowMs })).resolves.toBe(false);
        await expect(verifyRecorded(request, { now: nowMs }, bodyOnly)).resolves.toBe(false);

        // Relabelling the MAC does not turn one into the other either.
        const mac = (request.headers["x-lunora-signature"] as string).split("v2=")[1] as string;

        await expect(verifyWebhookSignature(secret, request.body, `t=${String(nowMs / 1000)},v1=${mac}`, { now: nowMs })).resolves.toBe(false);

        await expect(verifyRecorded(request, { now: nowMs }, `t=${String(nowMs / 1000)},v2=${bodyOnly.split("v1=")[1] as string}`)).resolves.toBe(false);
    });

    it("verifies a header signed by another sender of the same format, and a rotation header with several v1 values", async () => {
        expect.assertions(4);

        const body = '{"hello":"world"}';
        const header = referenceHeader(secret, body, nowMs / 1000);
        const stale = `v1=${"0".repeat(64)}`;

        await expect(verifyWebhookSignature(secret, body, header, { now: nowMs })).resolves.toBe(true);
        // A secret being rotated: the sender lists a signature per key and any one matching passes.
        await expect(verifyWebhookSignature(secret, body, `${header},${stale}`, { now: nowMs })).resolves.toBe(true);
        await expect(verifyWebhookSignature(secret, body, header.replace(",v1=", `,${stale},v1=`), { now: nowMs })).resolves.toBe(true);
        await expect(verifyWebhookSignature(secret, body, `t=${String(nowMs / 1000)},${stale}`, { now: nowMs })).resolves.toBe(false);
    });

    it("accepts a delivery header with several v2 values, as a secret being rotated sends", async () => {
        expect.assertions(2);

        const sent: Sent[] = [];

        await webhookExportSink({ fetchImpl: recordingFetch(sent), name: "hook", now: () => nowMs, secret, url: "https://r.example/in" }).deliver(
            batchOf(change("t", "1", 1)),
        );

        const request = sent[0] as Sent;
        const header = request.headers["x-lunora-signature"] as string;
        const stale = `v2=${"0".repeat(64)}`;

        await expect(verifyRecorded(request, { now: nowMs }, `${header},${stale}`)).resolves.toBe(true);
        await expect(verifyRecorded(request, { now: nowMs }, header.replace(",v2=", `,${stale},v2=`))).resolves.toBe(true);
    });

    it("rejects a tampered body, a wrong secret and a malformed signature", async () => {
        expect.assertions(8);

        const sent: Sent[] = [];

        await webhookExportSink({ fetchImpl: recordingFetch(sent), name: "hook", now: () => nowMs, secret, url: "https://r.example/in" }).deliver(
            batchOf(change("t", "1", 1)),
        );

        const request = sent[0] as Sent;
        const { body, headers } = request;
        const header = headers["x-lunora-signature"] as string;
        const options = { now: nowMs };

        await expect(verifyRecorded(request, options)).resolves.toBe(true);
        await expect(verifyWebhookDelivery(secret, body.replace('"v":1', '"v":2'), headers, options)).resolves.toBe(false);
        await expect(verifyRecorded(request, options, undefined, "another-secret")).resolves.toBe(false);
        await expect(verifyRecorded(request, options, `${header.split(",")[0] as string},v2=zz`)).resolves.toBe(false);
        // The timestamp is part of the signed payload: moving it forward invalidates the signature.
        await expect(verifyRecorded(request, options, header.replace(/^t=\d+/u, `t=${String(nowMs / 1000 + 1)}`))).resolves.toBe(false);
        await expect(verifyRecorded(request, options, header.replace(/^t=\d+,/u, ""))).resolves.toBe(false);
        await expect(verifyWebhookDelivery(secret, body, {}, options)).resolves.toBe(false);
        await expect(verifyWebhookDelivery("", body, headers, options)).rejects.toThrow(TypeError);
    });

    it("rejects a replay outside the tolerance window (past and future) and a non-numeric timestamp", async () => {
        expect.assertions(6);

        const sent: Sent[] = [];

        await webhookExportSink({ fetchImpl: recordingFetch(sent), name: "hook", now: () => nowMs, secret, url: "https://r.example/in" }).deliver(
            batchOf(change("t", "1", 1)),
        );

        const request = sent[0] as Sent;
        const header = request.headers["x-lunora-signature"] as string;

        await expect(verifyRecorded(request, { now: nowMs + 299_000 })).resolves.toBe(true);
        await expect(verifyRecorded(request, { now: nowMs + 301_000 })).resolves.toBe(false);
        await expect(verifyRecorded(request, { now: nowMs - 301_000 })).resolves.toBe(false);
        await expect(verifyRecorded(request, { now: nowMs + 301_000, toleranceSeconds: 600 })).resolves.toBe(true);
        await expect(verifyRecorded(request, { now: nowMs }, header.replace(/^t=\d+/u, "t=1e9"))).resolves.toBe(false);
        await expect(verifyRecorded(request, { now: nowMs, toleranceSeconds: -1 })).rejects.toThrow(TypeError);
    });

    it("takes a fresh timestamp per attempt but keeps the delivery id stable across retries", async () => {
        expect.assertions(3);

        const sent: Sent[] = [];
        let clock = nowMs;
        const sink = webhookExportSink({ fetchImpl: recordingFetch(sent), name: "hook", now: () => clock, secret, url: "https://r.example/in" });

        await sink.deliver(batchOf(change("t", "1", 1)));
        clock += 60_000;
        await sink.deliver(batchOf(change("t", "1", 1)));

        expect(sent[0]?.headers["x-lunora-delivery-id"]).toBe(sent[1]?.headers["x-lunora-delivery-id"]);
        expect(sent[0]?.headers["x-lunora-signature"]?.split(",")[0]).toBe(`t=${String(nowMs / 1000)}`);
        expect(sent[1]?.headers["x-lunora-signature"]?.split(",")[0]).toBe(`t=${String(nowMs / 1000 + 60)}`);
    });

    it("leaves the headers unchanged when no secret is set", async () => {
        expect.assertions(1);

        const sent: Sent[] = [];

        await webhookExportSink({ fetchImpl: recordingFetch(sent), name: "hook", url: "https://r.example/in" }).deliver(batchOf(change("t", "1", 1)));

        expect(Object.keys(sent[0]?.headers ?? {}).toSorted((a, b) => a.localeCompare(b))).toEqual([
            "content-type",
            "x-lunora-cursor",
            "x-lunora-shard",
            "x-lunora-sink",
        ]);
    });

    it("rejects an empty secret and fails a non-2xx delivery", async () => {
        expect.assertions(2);

        const sink = webhookExportSink({ fetchImpl: recordingFetch([], 500), name: "hook", secret, url: `https://r.example/in` });

        await expect(sink.deliver(batchOf(change("t", "1", 1)))).rejects.toThrow(/returned 500/u);
        expect(() => webhookExportSink({ name: "hook", secret: "", url: "https://r.example/in" })).toThrow(/secret/u);
    });

    it("lets no custom header replace or sit beside an identity or signing header, whatever its case", async () => {
        expect.assertions(5);

        const sent: Sent[] = [];

        await webhookExportSink({
            fetchImpl: recordingFetch(sent),
            headers: {
                "X-Lunora-Cursor": "999",
                "X-Lunora-Delivery-Id": "forged",
                "X-Lunora-Shard": "forged",
                "X-Lunora-Signature": "forged",
                "X-Lunora-Sink": "forged",
                authorization: "Bearer t",
            },
            name: "hook",
            now: () => nowMs,
            secret,
            url: "https://r.example/in",
        }).deliver(batchOf(change("t", "1", 1)));

        const request = sent[0] as Sent;
        const { headers } = request;

        expect(Object.keys(headers).filter((name) => name.toLowerCase() === "x-lunora-signature")).toEqual(["x-lunora-signature"]);
        expect(headers["x-lunora-delivery-id"]).toBe("hook:s1:9");
        expect([headers["x-lunora-cursor"], headers["x-lunora-shard"], headers["x-lunora-sink"]]).toEqual(["9", "s1", "hook"]);
        expect(headers["authorization"]).toBe("Bearer t");
        await expect(verifyRecorded(request, { now: nowMs })).resolves.toBe(true);
    });

    it("refuses a signature that carries no `v2` value or no timestamp", async () => {
        expect.assertions(4);

        const sent: Sent[] = [];

        await webhookExportSink({ fetchImpl: recordingFetch(sent), name: "hook", now: () => nowMs, secret, url: "https://r.example/in" }).deliver(
            batchOf(change("t", "1", 1)),
        );

        const request = sent[0] as Sent;
        const [timestampPart, signaturePart] = (request.headers["x-lunora-signature"] as string).split(",") as [string, string];
        const options = { now: nowMs };

        await expect(verifyRecorded(request, options, `${timestampPart},${signaturePart}`)).resolves.toBe(true);
        // A valid MAC under another version tag, or with none, is not a `v2` signature.
        await expect(verifyRecorded(request, options, `${timestampPart},v3=${signaturePart.slice("v2=".length)}`)).resolves.toBe(false);
        await expect(verifyRecorded(request, options, `${timestampPart},${signaturePart.slice("v2=".length)}`)).resolves.toBe(false);
        await expect(verifyRecorded(request, options, signaturePart)).resolves.toBe(false);
    });

    it("delivers only changes matching the table and action filters", async () => {
        expect.assertions(2);

        const sent: Sent[] = [];
        const raw = (table: string, op: string, id: string) => {
            return { id, op, seq: 1, table, ts: 1 };
        };
        const sink = webhookExportSink({
            fetchImpl: recordingFetch(sent),
            filter: { actions: ["insert", "delete"], tables: ["orders"] },
            name: "hook",
            url: "https://r.example/in",
        });

        await sink.deliver(batchOf(raw("orders", "insert", "a"), raw("orders", "update", "b"), raw("users", "insert", "c"), raw("orders", "delete", "d")));

        const ids = (sent[0]?.body ?? "")
            .trim()
            .split("\n")
            .map((line) => (JSON.parse(line) as { id: string }).id);

        expect(ids).toEqual(["a", "d"]);

        // An op the tap does not recognise is an `upsert`: it passes when insert or update is subscribed.
        await sink.deliver(batchOf(raw("orders", "merge", "e")));

        expect(sent[1]?.body).toContain('"id":"e"');
    });

    it("names the filter in the batch identity so a changed filter is not mistaken for a replay", async () => {
        expect.assertions(6);

        const sent: Sent[] = [];
        const fetchImpl = recordingFetch(sent);
        const url = "https://r.example/in";
        const batch = batchOf({ id: "a", op: "insert", seq: 1, table: "orders", ts: 1 });

        await webhookExportSink({ fetchImpl, filter: { actions: ["insert", "delete"], tables: ["orders"] }, name: "hook", secret, url }).deliver(batch);
        await webhookExportSink({ fetchImpl, filter: { actions: ["delete", "insert"], tables: ["orders"] }, name: "hook", secret, url }).deliver(batch);
        await webhookExportSink({ fetchImpl, filter: { tables: ["orders"] }, name: "hook", secret, url }).deliver(batch);
        await webhookExportSink({ fetchImpl, name: "hook", secret, url }).deliver(batch);

        const [first, reordered, narrower, unfiltered] = sent as [Sent, Sent, Sent, Sent];

        expect(first.headers["x-lunora-filter"]).toBe("tables=orders;actions=delete,insert");
        // The same subscription written in another order is the same identity.
        expect(reordered.headers["x-lunora-delivery-id"]).toBe(first.headers["x-lunora-delivery-id"]);
        expect(narrower.headers["x-lunora-delivery-id"]).not.toBe(first.headers["x-lunora-delivery-id"]);
        expect(narrower.headers["x-lunora-filter"]).toBe("tables=orders;actions=");
        // An unfiltered sink keeps the plain identity and sends no filter header.
        expect(unfiltered.headers["x-lunora-filter"]).toBeUndefined();
        expect(unfiltered.headers["x-lunora-delivery-id"]).toBe("hook:s1:9");
    });

    it("keeps subscriptions apart when a table name contains the separator", async () => {
        expect.assertions(2);

        const sent: Sent[] = [];
        const fetchImpl = recordingFetch(sent);
        const url = "https://r.example/in";
        const batch = batchOf({ id: "a", op: "insert", seq: 1, table: "orders", ts: 1 });

        await webhookExportSink({ fetchImpl, filter: { tables: ["orders", "users,widgets"] }, name: "hook", secret, url }).deliver(batch);
        await webhookExportSink({ fetchImpl, filter: { tables: ["orders", "users", "widgets"] }, name: "hook", secret, url }).deliver(batch);

        const [oneTable, twoTables] = sent as [Sent, Sent];

        expect(oneTable.headers["x-lunora-filter"]).toBe("tables=orders,users%2Cwidgets;actions=");
        expect(twoTables.headers["x-lunora-delivery-id"]).not.toBe(oneTable.headers["x-lunora-delivery-id"]);
    });

    it("lets no custom header override the filter identity, signed or not", async () => {
        expect.assertions(2);

        const sent: Sent[] = [];
        const fetchImpl = recordingFetch(sent);
        const url = "https://r.example/in";
        const batch = batchOf({ id: "a", op: "insert", seq: 1, table: "orders", ts: 1 });
        const headers = { "X-Lunora-Filter": "fixed" };

        await webhookExportSink({ fetchImpl, filter: { tables: ["orders"] }, headers, name: "hook", url }).deliver(batch);
        await webhookExportSink({ fetchImpl, filter: { tables: ["orders"] }, headers, name: "hook", secret, url }).deliver(batch);

        expect(sent[0]?.headers["x-lunora-filter"]).toBe("tables=orders;actions=");
        expect(sent[1]?.headers["x-lunora-filter"]).toBe("tables=orders;actions=");
    });

    it("rejects filters that would deliver nothing or name an unknown action", () => {
        expect.assertions(3);

        const url = "https://r.example/in";

        expect(() => webhookExportSink({ filter: { tables: [] }, name: "hook", url })).toThrow(/filter\.tables/u);
        expect(() => webhookExportSink({ filter: { actions: [] }, name: "hook", url })).toThrow(/filter\.actions/u);
        expect(() => webhookExportSink({ filter: { actions: ["upsert" as never] }, name: "hook", url })).toThrow(/unknown/u);
    });

    it("advances the shard cursor past a batch the filter drops entirely, without sending a request", async () => {
        expect.assertions(4);

        const sent: Sent[] = [];
        const fetchImpl = recordingFetch(sent);
        const store = createMemoryCursorStore();
        const { coordinator } = fakeCoordinator(() => {
            return { failed: 0, ok: 1, shards: [{ changes: [change("users", "u1", 4), change("users", "u2", 5)], cursor: 5, shardKey: "s1" }] };
        });
        const sink = webhookExportSink({ fetchImpl, filter: { tables: ["orders"] }, name: "hook", secret, url: "https://r.example/in" });

        const result = await runExportTap({ coordinator, cursorStore: store, defaultShardKey: null, shardDO: noopShardDO, sink, tables: ["users", "orders"] });

        expect(fetchImpl).not.toHaveBeenCalled();
        expect(result.failures).toEqual([]);
        expect(store.snapshot()["hook"]).toEqual({ s1: { cursor: 5 } });
        expect(result.cursors).toEqual({ s1: 5 });
    });
});
