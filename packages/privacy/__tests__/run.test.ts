import { decodeWire } from "@lunora/wire";
import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";

import { defineDataset } from "../src/dataset";
import { definePrivacy } from "../src/define";
import type { DataPort, PrivacyPorts } from "../src/ports";
import type { TombstonePort } from "../src/tombstones";
import { tombstoneKeyOf } from "../src/tombstones";
import { dispatchPort, remotePorts } from "../src/workflow";
import type { MemoryFiles } from "./harness";
import {
    codeOf,
    DAY_MS,
    durableStep,
    exportFileOf,
    memoryFiles,
    memoryRequests,
    memoryTombstones,
    NOW,
    SECRET,
    setup,
    SUBJECT,
    tasksDataset as harnessTasks,
} from "./harness";

const tasks = defineDataset("tasks", {
    legalBasis: "contract",
    origin: "provided",
    purpose: "Tasks the user schedules",
    tables: { goals: {}, tasks: { omit: ["activeCycle"] } },
});
const quiesced = defineDataset("scheduler", {
    legalBasis: "contract",
    origin: "derived",
    phase: "quiesce",
    purpose: "Scheduled work",
    tables: { jobs: {} },
});

/** Records every call, so a test can check order and content. */
const memoryData = (initial: Record<string, number>, options: { failCollect?: boolean } = {}) => {
    const rows: Record<string, number> = { ...initial };
    const calls: string[] = [];
    const port: DataPort = {
        collect: async (dataset) => {
            calls.push(`collect:${dataset.id}`);

            if (options.failCollect === true) {
                throw new Error("disk full");
            }

            return Object.fromEntries(dataset.tableNames.map((table) => [table, [{ id: `${table}-1` }]]));
        },
        eraseBatch: async (dataset) => {
            calls.push(`erase:${dataset.id}`);
            let hasMore = false;

            for (const table of dataset.tableNames) {
                rows[table] = Math.max(0, (rows[table] ?? 0) - 100);
                hasMore = hasMore || rows[table] > 0;
            }

            return { hasMore };
        },
        remaining: async (dataset) => Object.fromEntries(dataset.tableNames.map((table) => [table, rows[table] ?? 0])),
    };

    return { calls, port };
};

const NO_GRACE = { graceDays: 0 };

/** A `newId` that returns the given ids in order, so a test names its requests and runs. */
const idsInOrder = (...ids: string[]): (() => string) => {
    const queue = [...ids];

    return () => queue.shift() ?? "";
};

describe("runExport", () => {
    it("exports a bigint and a bytes column, writing each as the wire codec's tagged leaf", async () => {
        const row = { blob: new Uint8Array([0, 1, 254, 255]).buffer, id: 12_345_678_901_234_567_890n };
        const data: DataPort = {
            ...memoryData({}).port,
            collect: async () => {
                return { goals: [], tasks: [row] };
            },
        };
        const { files, privacy } = setup({ data });
        const opened = await privacy.requestExport();

        await expect(privacy.runExport(opened.id)).resolves.toMatchObject({ status: "ready" });

        const text = new TextDecoder().decode(unzipSync(files.files.get(exportFileOf(files, "r1", "export.zip")) as Uint8Array)["data/tasks/tasks.json"]);

        expect(text).toContain('"12345678901234567890"');
        expect(text).toContain('"AAH+/w=="');
        expect(decodeWire(JSON.parse(text))).toStrictEqual([row]);
    });

    it("collects every dataset and stores the archive and the summary", async () => {
        const { files, privacy } = setup({ data: memoryData({}).port });
        const opened = await privacy.requestExport();
        const outcome = await privacy.runExport(opened.id);

        expect(outcome).toMatchObject({ archiveKey: exportFileOf(files, "r1", "export.zip"), status: "ready" });
        expect([...files.files.keys()]).toStrictEqual(
            expect.arrayContaining([exportFileOf(files, "r1", "export.zip"), exportFileOf(files, "r1", "summary.pdf")]),
        );
    });

    it("writes the table rows and a manifest that tags each dataset's articles", async () => {
        const { files, privacy } = setup({ data: memoryData({}).port });
        const opened = await privacy.requestExport();

        await privacy.runExport(opened.id);

        const extracted = unzipSync(files.files.get(exportFileOf(files, "r1", "export.zip")) as Uint8Array);
        const manifest = JSON.parse(new TextDecoder().decode(extracted["manifest.json"])) as { datasets: { articles: string[]; id: string }[] };

        expect(Object.keys(extracted).toSorted((a, b) => a.localeCompare(b))).toStrictEqual([
            "data/tasks/goals.json",
            "data/tasks/tasks.json",
            "manifest.json",
        ]);
        expect(manifest.datasets[0]).toMatchObject({ articles: ["15", "20"], id: "tasks" });
    });

    it("marks the request failed, and says why, when collection throws", async () => {
        const { files, privacy, store } = setup({ data: memoryData({}, { failCollect: true }).port });
        const opened = await privacy.requestExport();
        const outcome = await privacy.runExport(opened.id);

        expect(outcome.status).toBe("failed");
        expect(store.events).toContain("r1:failed");
        expect(files.files.size).toBe(0);
    });

    it("records the error's code on the failed event, never its message", async () => {
        const store = memoryRequests();
        const details: string[] = [];
        const recording = {
            ...store,
            addEvent: async (requestId: string, at: Date, kind: string, detail?: string) => {
                details.push(detail ?? "");
                await store.addEvent(requestId, at, kind, detail);
            },
        };
        const { privacy } = setup({ data: memoryData({}, { failCollect: true }).port, store: recording });
        const opened = await privacy.requestExport();

        await privacy.runExport(opened.id);

        expect(details.join("|")).toContain("INTERNAL");
        expect(details.join("|")).not.toContain("disk full");
    });

    it("reads the tombstone store by key, and never lists every tombstone", async () => {
        const tombstones = memoryTombstones();
        let listed = 0;
        const port: TombstonePort = {
            add: tombstones.add,
            erasedAt: tombstones.erasedAt,
            list: async () => {
                listed += 1;

                throw new Error("an export must not list every tombstone");
            },
        };
        const { privacy, runExportWorkflow, store } = setup({ data: memoryData({}).port, tombstones: port });
        const opened = await privacy.requestExport();

        await runExportWorkflow(opened.id);

        expect(store.rows.get(opened.id)?.status).toBe("ready");
        expect(listed).toBe(0);
    });

    it("checks the tombstone store a fixed number of times per export run, not once per step", async () => {
        const tombstones = memoryTombstones();
        let checks = 0;
        const port: TombstonePort = {
            add: tombstones.add,
            erasedAt: async (key) => {
                checks += 1;

                return tombstones.erasedAt(key);
            },
            list: tombstones.list,
        };
        const { privacy, runExportWorkflow, store } = setup({ data: memoryData({}).port, tombstones: port });
        const opened = await privacy.requestExport();

        await runExportWorkflow(opened.id);

        expect(store.rows.get(opened.id)?.status).toBe("ready");
        expect(checks).toBe(2);
    });

    it("records UNPROCESSABLE, not INTERNAL, when a tombstone holds the key of the export's rekeyed subject", async () => {
        const tombstones = memoryTombstones();
        const key = tombstoneKeyOf(SUBJECT.subjectId, SECRET);
        const store = memoryRequests();
        const details: string[] = [];
        const recording = {
            ...store,
            addEvent: async (requestId: string, at: Date, kind: string, detail?: string) => {
                details.push(detail ?? "");
                await store.addEvent(requestId, at, kind, detail);
            },
        };
        const { privacy, runExportWorkflow } = setup({ data: memoryData({}).port, store: recording, tombstones });
        const opened = await privacy.requestExport();

        // An erasure re-keyed this failed export and is still open under the raw id: the tombstone is the only record of it.
        await tombstones.add(key, NOW);
        store.rows.set(opened.id, { ...opened, status: "failed", subjectId: key });
        await runExportWorkflow(opened.id);

        expect(store.rows.get(opened.id)?.status).toBe("failed");
        expect(details.join("|")).toContain("UNPROCESSABLE: the subject's erasure has begun or completed");
        expect(details.join("|")).not.toContain("INTERNAL");
    });

    it("refuses a raw-id export received before its subject's erasure when no erasure request is on record", async () => {
        const tombstones = memoryTombstones();
        const { privacy, runExportWorkflow, store } = setup({ data: memoryData({}).port, tombstones });
        const opened = await privacy.requestExport();

        // A restore from before the erasure rolls the erasure request back. The tombstone survives it, under the HMAC of the raw id,
        // and it is later than the export's receipt, so the restored rows the export would collect are erased data.
        await tombstones.add(tombstoneKeyOf(SUBJECT.subjectId, SECRET), new Date(NOW.getTime() + 60_000));
        await runExportWorkflow(opened.id);

        expect(store.rows.get(opened.id)?.status).toBe("failed");
    });

    it("refuses a raw-id export received at the same instant as its subject's tombstone", async () => {
        const tombstones = memoryTombstones();
        const { privacy, runExportWorkflow, store } = setup({ data: memoryData({}).port, tombstones });
        const opened = await privacy.requestExport();

        await tombstones.add(tombstoneKeyOf(SUBJECT.subjectId, SECRET), NOW);
        await runExportWorkflow(opened.id);

        expect(store.rows.get(opened.id)?.status).toBe("failed");
    });

    it("exports a raw-id subject whose tombstone is older than the request", async () => {
        const tombstones = memoryTombstones();
        const { privacy, runExportWorkflow, store } = setup({ data: memoryData({}).port, tombstones });

        await tombstones.add(tombstoneKeyOf(SUBJECT.subjectId, SECRET), new Date(NOW.getTime() - DAY_MS));

        const opened = await privacy.requestExport();

        await runExportWorkflow(opened.id);

        expect(store.rows.get(opened.id)?.status).toBe("ready");
    });

    it("completes an inline export when the tombstone store is unreachable, as from a mutation", async () => {
        const unreachable: TombstonePort = {
            add: async () => {
                throw new Error("tombstone store unreachable");
            },
            erasedAt: async () => {
                throw new Error("tombstone store unreachable");
            },
            list: async () => {
                throw new Error("tombstone store unreachable");
            },
        };
        const { privacy } = setup({ data: memoryData({}).port, tombstones: unreachable });
        const opened = await privacy.requestExport();

        await expect(privacy.runExport(opened.id)).resolves.toMatchObject({ status: "ready" });
    });

    it("refuses an inline run of a failed export, which admin.retry sends to the workflow", async () => {
        const store = memoryRequests();
        const files = memoryFiles();
        const { privacy } = setup({ data: memoryData({}, { failCollect: true }).port, files, store });
        const opened = await privacy.requestExport();

        await expect(privacy.runExport(opened.id)).resolves.toStrictEqual({ status: "failed" });

        await expect(codeOf(privacy.runExport(opened.id))).resolves.toBe("UNPROCESSABLE");
        expect(store.rows.get(opened.id)?.status).toBe("failed");
    });

    it("does not start a request a cancel reached between the start read and the claim", async () => {
        const store = memoryRequests();
        let reads: number | undefined;
        const racing = {
            ...store,
            get: async (id: string) => {
                const row = await store.get(id);

                if (reads === undefined) {
                    return row;
                }

                reads += 1;

                // The run reads the load step first and the start second; a cancel lands after the start's read.
                if (reads === 2 && row !== undefined) {
                    store.rows.set(id, { ...row, status: "cancelled" });
                }

                return row;
            },
        };
        const { files, privacy } = setup({ data: memoryData({}).port, store: racing });
        const opened = await privacy.requestExport();

        reads = 0;

        await expect(privacy.runExport(opened.id)).resolves.toStrictEqual({ status: "cancelled" });
        expect(store.rows.get(opened.id)?.status).toBe("cancelled");
        expect(files.files.size).toBe(0);
    });

    it("stops at the next step when the request leaves processing during the run, instead of writing over it", async () => {
        const second = defineDataset("notes", { legalBasis: "contract", origin: "provided", purpose: "Notes", tables: { notes: {} } });
        const { port } = memoryData({});
        let cancel: () => void = () => undefined;
        const interrupting: DataPort = {
            ...port,
            collect: async (dataset, subjectId) => {
                cancel();

                return port.collect(dataset, subjectId);
            },
        };
        const { files, privacy, store } = setup({ data: interrupting, datasets: [tasks, second] });
        const opened = await privacy.requestExport();

        cancel = () => {
            store.rows.set(opened.id, { ...store.rows.get(opened.id)!, status: "cancelled" });
        };

        await expect(privacy.runExport(opened.id)).resolves.toStrictEqual({ status: "cancelled" });
        expect(store.rows.get(opened.id)?.status).toBe("cancelled");
        expect([...files.files.keys()].some((key) => key.endsWith("/parts/notes.json"))).toBe(false);
    });

    it("fails rather than finishing under the tombstone key when an erasure completes between two collect steps", async () => {
        const second = defineDataset("notes", { legalBasis: "contract", origin: "provided", purpose: "Notes", tables: { notes: {} } });
        const { port } = memoryData({});
        const collectedFor: string[] = [];
        let erase: () => Promise<unknown> = async () => undefined;
        const interrupting: DataPort = {
            ...port,
            collect: async (dataset, subjectId) => {
                collectedFor.push(subjectId);
                await erase();
                erase = async () => undefined;

                return port.collect(dataset, subjectId);
            },
        };
        const { files, privacy, store } = setup({ data: interrupting, datasets: [tasks, second], erasure: NO_GRACE });
        const exported = await privacy.requestExport();
        const erasure = await privacy.requestErasure();

        erase = async () => privacy.runErasure(erasure.id);

        await expect(privacy.runExport(exported.id)).resolves.toStrictEqual({ status: "failed" });
        expect(store.rows.get(erasure.id)?.status).toBe("completed");
        expect(store.rows.get(exported.id)?.status).toBe("failed");
        expect(collectedFor).toStrictEqual(["u1"]);
        expect([...files.files.keys()].filter((key) => key.startsWith(`${exported.id}/`))).toStrictEqual([]);
    });

    it("refuses an operator retry of an export an erasure failed, and leaves it failed", async () => {
        const { port } = memoryData({});
        let erase: () => Promise<unknown> = async () => undefined;
        const interrupting: DataPort = {
            ...port,
            collect: async (dataset, subjectId) => {
                await erase();
                erase = async () => undefined;

                return port.collect(dataset, subjectId);
            },
        };
        const { files, operator, privacy, store } = setup({ data: interrupting, erasure: NO_GRACE });
        const exported = await privacy.requestExport();
        const erasure = await privacy.requestErasure();

        erase = async () => privacy.runErasure(erasure.id);

        await expect(privacy.runExport(exported.id)).resolves.toStrictEqual({ status: "failed" });
        await expect(codeOf(operator.admin.retry(exported.id))).resolves.toBe("UNPROCESSABLE");
        expect(store.rows.get(exported.id)?.status).toBe("failed");
        expect([...files.files.keys()].filter((key) => key.startsWith(`${exported.id}/`))).toStrictEqual([]);
    });

    it("refuses an export whose run starts after an erasure stopped partway, and publishes nothing", async () => {
        const { port } = memoryData({ goals: 250, tasks: 250 });
        let batches = 0;
        const stopping: DataPort = {
            ...port,
            eraseBatch: async (dataset, subjectId, now, disposition) => {
                batches += 1;

                // The first batch deletes rows and the second fails, so the erasure stops with its requests still under the raw id.
                if (batches > 1) {
                    throw new Error("connection lost");
                }

                return port.eraseBatch(dataset, subjectId, now, disposition);
            },
        };
        const { files, operator, privacy, store } = setup({ data: stopping, erasure: NO_GRACE });
        const exported = await privacy.requestExport();
        const erasure = await privacy.requestErasure();

        await expect(privacy.runErasure(erasure.id)).resolves.toStrictEqual({ leftover: [], status: "failed" });
        expect(batches).toBe(2);

        await expect(privacy.runExport(exported.id)).resolves.toStrictEqual({ status: "failed" });
        expect(store.rows.get(exported.id)?.status).toBe("failed");
        expect([...files.files.keys()].filter((key) => key.startsWith(`${exported.id}/`))).toStrictEqual([]);
        await expect(codeOf(operator.admin.retry(exported.id))).resolves.toBe("UNPROCESSABLE");
    });

    it("fails a queued export when the subject's erasure completes first, and the export's run publishes nothing", async () => {
        const { calls, port } = memoryData({});
        const { files, privacy, runErasureWorkflow, runExportWorkflow, store } = setup({ data: port, erasure: NO_GRACE });
        const exported = await privacy.requestExport();
        const erasure = await privacy.requestErasure();

        await runErasureWorkflow(erasure.id);

        expect(store.rows.get(exported.id)?.status).toBe("failed");
        expect(store.events).toContain(`${exported.id}:failed`);

        await runExportWorkflow(exported.id);

        expect(store.rows.get(exported.id)?.status).toBe("failed");
        expect(calls.filter((call) => call.startsWith("collect:"))).toStrictEqual([]);
        expect([...files.files.keys()].filter((key) => key.startsWith(`${exported.id}/`))).toStrictEqual([]);
    });

    it("expires an export whose ready claim lands after the erasure's recheck read it as processing", async () => {
        const { port } = memoryData({});
        const store = memoryRequests();
        let exportId = "";
        let reads = 0;
        // The second read of the export is the erasure's recheck. Its stale copy is a run that is still processing, while the store
        // already holds that run's ready claim, so the recheck's fail loses to it. The archive is ready, so it must still expire.
        const racing = {
            ...store,
            get: async (id: string) => {
                const row = store.rows.get(id);

                if (id === exportId && row !== undefined) {
                    reads += 1;

                    if (reads === 2) {
                        store.rows.set(id, {
                            ...row,
                            expiresAt: new Date(NOW.getTime() + 7 * 24 * 60 * 60 * 1000),
                            status: "ready",
                            storageKey: `${id}/run/export.zip`,
                        });

                        return { ...row, status: "processing" as const };
                    }
                }

                return store.get(id);
            },
        };
        const { privacy, runErasureWorkflow } = setup({ data: port, erasure: NO_GRACE, store: racing });
        const exported = await privacy.requestExport();

        exportId = exported.id;

        const erasure = await privacy.requestErasure();

        await runErasureWorkflow(erasure.id);

        expect(store.rows.get(exported.id)?.status).toBe("expired");
    });

    it("keeps a ready export and its archive when the erasure fails at its tombstone, before any row goes", async () => {
        const { port } = memoryData({});
        // The tombstone store refuses the write, so nothing is erased and the subject's export must stay available.
        const refusing: TombstonePort = {
            add: async () => {
                throw new Error("tombstone store unavailable");
            },
            erasedAt: async () => undefined,
            list: async () => new Map(),
        };
        const { files, privacy, runErasureWorkflow, runExportWorkflow, store } = setup({
            data: port,
            datasets: [tasks],
            erasure: NO_GRACE,
            tombstones: refusing,
        });
        const exported = await privacy.requestExport();

        await runExportWorkflow(exported.id);

        const erasure = await privacy.requestErasure();

        await runErasureWorkflow(erasure.id);

        expect(store.rows.get(erasure.id)).toMatchObject({ nothingErased: true, status: "failed" });
        expect(store.rows.get(exported.id)?.status).toBe("ready");
        expect([...files.files.keys()].some((key) => key.startsWith(`${exported.id}/`))).toBe(true);
    });

    it("lets an export proceed when the subject's erasure failed before its tombstone, because it erased nothing", async () => {
        const { port } = memoryData({});
        // The tombstone store refuses the write, which is the first step: nothing is erased before it.
        const refusing: TombstonePort = {
            add: async () => {
                throw new Error("tombstone store unavailable");
            },
            erasedAt: async () => undefined,
            list: async () => new Map(),
        };
        const { privacy, runErasureWorkflow, runExportWorkflow, store } = setup({ data: port, erasure: NO_GRACE, tombstones: refusing });
        const erasure = await privacy.requestErasure();

        await runErasureWorkflow(erasure.id);

        expect(store.rows.get(erasure.id)).toMatchObject({ nothingErased: true, status: "failed" });

        const exported = await privacy.requestExport();

        await runExportWorkflow(exported.id);

        expect(store.rows.get(exported.id)?.status).toBe("ready");
    });

    it("expires an export that a racing erasure starts over while its ready claim is in flight", async () => {
        const store = memoryRequests();
        let exportId = "";
        let erasureId = "";
        // Simulates an erasure whose start claim lands between the export's erased check and its ready claim.
        const racing = {
            ...store,
            claim: async (id: string, from: Parameters<typeof store.claim>[1], patch: Parameters<typeof store.claim>[2]) => {
                const landed = await store.claim(id, from, patch);

                if (landed && id === exportId && patch.status === "ready" && erasureId !== "") {
                    store.rows.set(erasureId, { ...store.rows.get(erasureId)!, status: "processing" });
                }

                return landed;
            },
        };
        const { privacy } = setup({ data: memoryData({}).port, datasets: [tasks], erasure: NO_GRACE, store: racing });
        const exported = await privacy.requestExport();
        const erasure = await privacy.requestErasure();

        exportId = exported.id;
        erasureId = erasure.id;
        store.rows.set(erasure.id, { ...store.rows.get(erasure.id)!, status: "received" });

        await expect(privacy.runExport(exported.id)).resolves.toStrictEqual({ status: "expired" });
        expect(store.rows.get(exported.id)?.status).toBe("expired");
    });

    it("leaves another erasure request of the subject open when an erasure completes", async () => {
        const { port } = memoryData({});
        const { privacy, store } = setup({ data: port, erasure: NO_GRACE });
        const first = await privacy.requestErasure();
        // The service refuses a second open erasure, so the store holds one a duplicate or an older run left behind.
        const stranded = [
            { ...first, id: "stranded-received", status: "received" as const },
            { ...first, id: "stranded-grace", status: "grace" as const },
            { ...first, id: "stranded-processing", status: "processing" as const },
        ];

        for (const row of stranded) {
            store.rows.set(row.id, row);
        }

        await privacy.runErasure(first.id);

        expect(store.rows.get(first.id)?.status).toBe("completed");

        for (const row of stranded) {
            expect(store.rows.get(row.id)?.status).toBe(row.status);
            expect(store.events).not.toContain(`${row.id}:failed`);
        }
    });

    it("stops a queued export's run when the erasure already completed, even though the export is still received", async () => {
        const { port } = memoryData({});
        const { privacy, store } = setup({ data: port, erasure: NO_GRACE });
        const exported = await privacy.requestExport();
        const erasure = await privacy.requestErasure();

        await privacy.runErasure(erasure.id);
        // The state a queued export is in if the erasure's claim missed it: still received, under the tombstone key.
        store.rows.set(exported.id, { ...exported, status: "received", subjectId: store.rows.get(erasure.id)?.subjectId ?? "" });

        await expect(privacy.runExport(exported.id)).resolves.toStrictEqual({ status: "failed" });
        expect(store.rows.get(exported.id)?.status).toBe("failed");
    });

    it("fails an export that starts between the erasure's read of it and its claim", async () => {
        const store = memoryRequests();
        let started = false;
        const racing = {
            ...store,
            claim: async (id: string, from: Parameters<typeof store.claim>[1], patch: Parameters<typeof store.claim>[2]) => {
                const row = store.rows.get(id);

                // The export's run claims `processing` just before the erasure's claim from `received` lands.
                if (!started && row?.type === "export" && patch.status === "failed") {
                    started = true;
                    store.rows.set(id, { ...row, status: "processing" });
                }

                return store.claim(id, from, patch);
            },
        };
        const { privacy } = setup({ data: memoryData({}).port, erasure: NO_GRACE, store: racing });
        const exported = await privacy.requestExport();
        const erasure = await privacy.requestErasure();

        await expect(privacy.runErasure(erasure.id)).resolves.toMatchObject({ status: "completed" });
        expect(started).toBe(true);
        expect(store.rows.get(exported.id)?.status).toBe("failed");
    });

    it("stops a failed export that a retry claims after an erasure re-keyed it, so no archive is published", async () => {
        const store = memoryRequests();
        let raced = false;
        let erase: (() => Promise<unknown>) | undefined;
        const racing = {
            ...store,
            claim: async (id: string, from: Parameters<typeof store.claim>[1], patch: Parameters<typeof store.claim>[2]) => {
                const row = store.rows.get(id);

                // The retry's erased check read the subject before the erasure, and its claim lands after the erasure completed.
                if (!raced && erase !== undefined && row?.type === "export" && row.status === "failed" && patch.status === "processing") {
                    raced = true;
                    await erase();
                }

                return store.claim(id, from, patch);
            },
        };
        const { privacy, runExportWorkflow } = setup({ data: memoryData({}).port, datasets: [tasks], erasure: NO_GRACE, store: racing });
        const exported = await privacy.requestExport();
        const erasure = await privacy.requestErasure();

        store.rows.set(exported.id, { ...exported, status: "failed" });
        erase = async () => privacy.runErasure(erasure.id);

        await runExportWorkflow(exported.id);

        expect(raced).toBe(true);
        expect(store.rows.get(exported.id)?.status).toBe("failed");
    });

    it("fails an export a run claimed while the erasure was re-keying it", async () => {
        const store = memoryRequests();
        let claimedDuringRekey = false;
        const racing = {
            ...store,
            update: async (id: string, patch: Parameters<typeof store.update>[1]) => {
                const row = store.rows.get(id);

                // A run claims `processing` after the erasure read the export as failed, just before the re-key lands.
                if (!claimedDuringRekey && row?.type === "export" && row.status === "failed" && patch.subjectId !== undefined) {
                    claimedDuringRekey = true;
                    store.rows.set(id, { ...row, status: "processing" });
                }

                await store.update(id, patch);
            },
        };
        const { privacy } = setup({ data: memoryData({}).port, erasure: NO_GRACE, store: racing });
        const exported = await privacy.requestExport();
        const erasure = await privacy.requestErasure();

        store.rows.set(exported.id, { ...exported, status: "failed" });

        await expect(privacy.runErasure(erasure.id)).resolves.toMatchObject({ status: "completed" });
        expect(claimedDuringRekey).toBe(true);
        expect(store.rows.get(exported.id)?.status).toBe("failed");
    });

    it("stays failed, with no archive, when an erasure completes between the ready step's read and its write", async () => {
        const store = memoryRequests();
        let erase: (() => Promise<unknown>) | undefined;
        const beforeReady = async (patch: { readonly status?: string }): Promise<void> => {
            const run = erase;

            if (patch.status === "ready" && run !== undefined) {
                erase = undefined;
                await run();
            }
        };
        const racing = {
            ...store,
            claim: async (id: string, from: Parameters<typeof store.claim>[1], patch: Parameters<typeof store.claim>[2]) => {
                await beforeReady(patch);

                return store.claim(id, from, patch);
            },
            update: async (id: string, patch: Parameters<typeof store.update>[1]) => {
                await beforeReady(patch);
                await store.update(id, patch);
            },
        };
        const { files, privacy } = setup({ data: memoryData({}).port, datasets: [tasks], erasure: NO_GRACE, store: racing });
        const exported = await privacy.requestExport();
        const erasure = await privacy.requestErasure();

        erase = async () => privacy.runErasure(erasure.id);

        await expect(privacy.runExport(exported.id)).resolves.toStrictEqual({ status: "failed" });
        expect(store.rows.get(erasure.id)?.status).toBe("completed");
        expect(store.rows.get(exported.id)?.status).toBe("failed");
        expect(store.rows.get(exported.id)?.storageKey).toBeUndefined();
        expect([...files.files.keys()].filter((key) => key.startsWith(`${exported.id}/`))).toStrictEqual([]);
    });

    it("deletes the archive when the export was failed between the ready step's read and its claim", async () => {
        const store = memoryRequests();
        let failFirst = true;
        const racing = {
            ...store,
            claim: async (id: string, from: Parameters<typeof store.claim>[1], patch: Parameters<typeof store.claim>[2]) => {
                const row = store.rows.get(id);

                if (patch.status === "ready" && failFirst && row !== undefined) {
                    failFirst = false;
                    store.rows.set(id, { ...row, status: "failed" });
                }

                return store.claim(id, from, patch);
            },
        };
        const { files, privacy } = setup({ data: memoryData({}).port, store: racing });
        const opened = await privacy.requestExport();

        await expect(privacy.runExport(opened.id)).resolves.toStrictEqual({ status: "failed" });
        expect([...files.files.keys()].filter((key) => key.startsWith(`${opened.id}/`))).toStrictEqual([]);
    });

    it("keeps the winner's archive when a second run of the same export loses the ready claim", async () => {
        const store = memoryRequests();
        let runWinner: (() => Promise<unknown>) | undefined;
        const racing = {
            ...store,
            claim: async (id: string, from: Parameters<typeof store.claim>[1], patch: Parameters<typeof store.claim>[2]) => {
                const run = runWinner;

                // The first ready claim is the loser's: the other run finishes and claims ready before it lands.
                if (patch.status === "ready" && run !== undefined) {
                    runWinner = undefined;
                    await run();
                }

                return store.claim(id, from, patch);
            },
        };
        const { files, privacy } = setup({ data: memoryData({}).port, store: racing });
        const opened = await privacy.requestExport();

        runWinner = async () => privacy.runExport(opened.id);

        const loser = await privacy.runExport(opened.id);
        const winnerKey = store.rows.get(opened.id)?.storageKey;

        expect(store.rows.get(opened.id)?.status).toBe("ready");
        expect(loser).toStrictEqual({ archiveKey: winnerKey, status: "ready" });
        expect(winnerKey === undefined ? false : files.files.has(winnerKey)).toBe(true);
        expect([...files.files.keys()].filter((key) => key.endsWith("/export.zip"))).toStrictEqual([winnerKey]);
    });

    it("deletes its files when another run made the export ready before this run's ready step", async () => {
        const store = memoryRequests();
        const files = memoryFiles();
        let runWinner: (() => Promise<unknown>) | undefined;
        const writing: MemoryFiles = {
            ...files,
            put: async (requestId, file) => {
                const key = await files.put(requestId, file);
                const run = runWinner;

                // The other run finishes while this one is still assembling, so the ready step never runs its callback.
                if (file.name.endsWith("/export.zip") && run !== undefined) {
                    runWinner = undefined;
                    await run();
                }

                return key;
            },
        };
        const { privacy } = setup({ data: memoryData({}).port, files: writing, store });
        const opened = await privacy.requestExport();

        runWinner = async () => privacy.runExport(opened.id);

        const loser = await privacy.runExport(opened.id);
        const winnerKey = store.rows.get(opened.id)?.storageKey;

        expect(loser).toStrictEqual({ archiveKey: winnerKey, status: "ready" });
        expect([...new Set([...files.files.keys()].map((key) => key.split("/")[1]))]).toStrictEqual([winnerKey?.split("/")[1]]);
    });

    it("deletes the part it wrote when another run made the export ready between two collect steps", async () => {
        const second = defineDataset("notes", { legalBasis: "contract", origin: "provided", purpose: "Notes", tables: { notes: {} } });
        const store = memoryRequests();
        const files = memoryFiles();
        let runWinner: (() => Promise<unknown>) | undefined;
        const writing: MemoryFiles = {
            ...files,
            put: async (requestId, file) => {
                const key = await files.put(requestId, file);
                const run = runWinner;

                if (file.name.endsWith("/parts/tasks.json") && run !== undefined) {
                    runWinner = undefined;
                    await run();
                }

                return key;
            },
        };
        const { privacy } = setup({ data: memoryData({}).port, datasets: [tasks, second], files: writing, store });
        const opened = await privacy.requestExport();

        runWinner = async () => privacy.runExport(opened.id);

        await expect(privacy.runExport(opened.id)).resolves.toMatchObject({ status: "ready" });

        const winnerKey = store.rows.get(opened.id)?.storageKey;

        expect([...new Set([...files.files.keys()].map((key) => key.split("/")[1]))]).toStrictEqual([winnerKey?.split("/")[1]]);
    });

    it("deletes the part it wrote when a later collect step finds the request no longer processing", async () => {
        const second = defineDataset("notes", { legalBasis: "contract", origin: "provided", purpose: "Notes", tables: { notes: {} } });
        const store = memoryRequests();
        const files = memoryFiles();
        const writing: MemoryFiles = {
            ...files,
            put: async (requestId, file) => {
                const key = await files.put(requestId, file);
                const row = store.rows.get(requestId);

                // Another run fails the request right after this run wrote its first part.
                if (file.name.endsWith("/parts/tasks.json") && row !== undefined) {
                    store.rows.set(requestId, { ...row, status: "failed" });
                }

                return key;
            },
        };
        const { privacy } = setup({ data: memoryData({}).port, datasets: [tasks, second], files: writing, store });
        const opened = await privacy.requestExport();

        await expect(privacy.runExport(opened.id)).resolves.toStrictEqual({ status: "failed" });
        expect([...files.files.keys()].filter((key) => key.startsWith(`${opened.id}/`))).toStrictEqual([]);
    });

    it("deletes the part it wrote when a later collect step throws", async () => {
        const second = defineDataset("notes", { legalBasis: "contract", origin: "provided", purpose: "Notes", tables: { notes: {} } });
        const { port } = memoryData({});
        const failing: DataPort = {
            ...port,
            collect: async (dataset, subjectId) => {
                if (dataset.id === "notes") {
                    throw new Error("disk full");
                }

                return port.collect(dataset, subjectId);
            },
        };
        const { files, privacy, store } = setup({ data: failing, datasets: [tasks, second] });
        const opened = await privacy.requestExport();

        await expect(privacy.runExport(opened.id)).resolves.toStrictEqual({ status: "failed" });
        expect(store.rows.get(opened.id)?.status).toBe("failed");
        expect([...files.files.keys()].filter((key) => key.startsWith(`${opened.id}/`))).toStrictEqual([]);
    });

    it("keeps the archive of a ready export when the run throws after the ready write", async () => {
        const store = memoryRequests();
        const throwing = {
            ...store,
            addEvent: async (requestId: string, at: Date, kind: string, detail?: string) => {
                if (kind === "ready") {
                    throw new Error("event log unavailable");
                }

                await store.addEvent(requestId, at, kind, detail);
            },
        };
        const { files, privacy } = setup({ data: memoryData({}).port, store: throwing });
        const opened = await privacy.requestExport();

        await expect(privacy.runExport(opened.id)).resolves.toStrictEqual({ status: "ready" });

        const storageKey = store.rows.get(opened.id)?.storageKey;

        expect(store.rows.get(opened.id)?.status).toBe("ready");
        expect(storageKey === undefined ? false : files.files.has(storageKey)).toBe(true);
    });

    it("never deletes the winner's archive when the loser's status read is stale", async () => {
        const store = memoryRequests();
        let failLoser = true;
        let afterLostClaim: (() => Promise<unknown>) | undefined;
        let runWinner: (() => Promise<unknown>) | undefined;
        const racing = {
            ...store,
            claim: async (id: string, from: Parameters<typeof store.claim>[1], patch: Parameters<typeof store.claim>[2]) => {
                const row = store.rows.get(id);

                // Another run's failure lands first, so the loser's ready claim fails.
                if (patch.status === "ready" && failLoser && row !== undefined) {
                    failLoser = false;
                    store.rows.set(id, { ...row, status: "failed" });
                    afterLostClaim = runWinner;
                }

                return store.claim(id, from, patch);
            },
            get: async (id: string) => {
                const row = await store.get(id);
                const run = afterLostClaim;

                // The loser reads `failed`; an operator retry then runs to ready before the loser acts on that read.
                if (run !== undefined && row !== undefined) {
                    afterLostClaim = undefined;
                    store.rows.set(id, { ...row, status: "processing" });
                    await run();
                }

                return row;
            },
        };
        const { files, privacy } = setup({ data: memoryData({}).port, store: racing });
        const opened = await privacy.requestExport();

        runWinner = async () => privacy.runExport(opened.id);

        await privacy.runExport(opened.id);

        const winnerKey = store.rows.get(opened.id)?.storageKey;

        expect(store.rows.get(opened.id)?.status).toBe("ready");
        expect(winnerKey === undefined ? false : files.files.has(winnerKey)).toBe(true);
    });

    it("finishes a failed export's cleanup when the erasure's complete step is retried", async () => {
        const store = memoryRequests();
        const files = memoryFiles();
        let failDelete = true;
        const flaky: MemoryFiles = {
            ...files,
            delete: async (key) => {
                if (failDelete && key.includes("/late/")) {
                    failDelete = false;

                    throw new Error("storage unavailable");
                }

                await files.delete(key);
            },
        };
        const { privacy, runErasureWorkflow } = setup({ erasure: NO_GRACE, files: flaky, store });
        const exported = await privacy.requestExport();
        const erasure = await privacy.requestErasure();
        const { listForSubject } = store;
        let lists = 0;

        store.rows.set(exported.id, { ...exported, status: "processing" });

        // The export writes a part after the erasure's files step and before its complete step lists the requests.
        store.listForSubject = async (subjectId) => {
            lists += 1;

            if (lists === 2) {
                await files.put(exported.id, { data: "{}", name: "late/parts/tasks.json" });
            }

            return listForSubject(subjectId);
        };

        await runErasureWorkflow(erasure.id);

        expect(failDelete).toBe(false);
        expect(store.rows.get(erasure.id)?.status).toBe("completed");
        expect(store.rows.get(exported.id)?.status).toBe("failed");
        expect([...files.files.keys()].filter((key) => key.startsWith(`${exported.id}/`))).toStrictEqual([]);
    });

    it("leaves a ready export ready, with its archive, when the erasure cannot delete the archive, and expires it on the retry", async () => {
        const files = memoryFiles();
        let failDelete = true;
        const flaky: MemoryFiles = {
            ...files,
            delete: async (key) => {
                if (failDelete && key.endsWith("/export.zip")) {
                    throw new Error("storage unavailable");
                }

                await files.delete(key);
            },
        };
        const { operator, privacy, store } = setup({ data: memoryData({}).port, datasets: [tasks], erasure: NO_GRACE, files: flaky });
        const exported = await privacy.requestExport();

        await privacy.runExport(exported.id);

        const archiveKey = store.rows.get(exported.id)?.storageKey;
        const erasure = await privacy.requestErasure();

        // The status moves only after the files are gone, so a failed delete cannot leave an expired export pointing at a live archive.
        await expect(privacy.runErasure(erasure.id)).resolves.toMatchObject({ status: "failed" });
        expect(store.rows.get(exported.id)?.status).toBe("ready");
        expect(archiveKey === undefined ? false : files.files.has(archiveKey)).toBe(true);

        failDelete = false;

        await operator.admin.retry(erasure.id);

        await expect(privacy.runErasure(erasure.id)).resolves.toMatchObject({ status: "completed" });
        expect(store.rows.get(exported.id)?.status).toBe("expired");
        expect([...files.files.keys()].filter((key) => key.startsWith(`${exported.id}/`))).toStrictEqual([]);
    });

    it("expires an export that turned ready after the erasure's files step", async () => {
        const store = memoryRequests();
        const { files, privacy } = setup({ data: memoryData({}).port, datasets: [tasks], erasure: NO_GRACE, store });
        const exported = await privacy.requestExport();
        const erasure = await privacy.requestErasure();
        const { listForSubject } = store;
        let lists = 0;

        // The export was claimed before the erasure began, so its run is in flight. Its ready write lands between the
        // erasure's files step and its completion, which lists the subject's requests the second time.
        store.rows.set(exported.id, { ...exported, status: "processing" });
        store.listForSubject = async (subjectId) => {
            lists += 1;

            if (lists === 2) {
                // Written here, not before the erasure: the files step would otherwise delete it first.
                files.files.set(`${exported.id}/run-1/export.zip`, "archive");
                store.rows.set(exported.id, { ...exported, status: "ready", storageKey: `${exported.id}/run-1/export.zip` });
            }

            return listForSubject(subjectId);
        };

        await expect(privacy.runErasure(erasure.id)).resolves.toMatchObject({ status: "completed" });
        expect(store.rows.get(exported.id)?.status).toBe("expired");
        expect([...files.files.keys()].filter((key) => key.startsWith(`${exported.id}/`))).toStrictEqual([]);
    });

    it("deletes only its own run's files when another run's path contains its run id", async () => {
        const files = memoryFiles();
        const { privacy } = setup({ data: memoryData({}, { failCollect: true }).port, files, newId: idsInOrder("r1", "foo") });
        const opened = await privacy.requestExport();

        files.files.set("r1/other/foo/bar/parts/tasks.json", "another run's part");

        await expect(privacy.runExport(opened.id)).resolves.toStrictEqual({ status: "failed" });
        expect([...files.files.keys()]).toStrictEqual(["r1/other/foo/bar/parts/tasks.json"]);
    });

    it("keeps a winner's archive and deletes its own files when the winner's path only contains its run id", async () => {
        const store = memoryRequests();
        const files = memoryFiles();
        const racing = {
            ...store,
            claim: async (id: string, from: Parameters<typeof store.claim>[1], patch: Parameters<typeof store.claim>[2]) => {
                // Another run made the export ready first, with an archive under a path that only contains this run's id.
                if (patch.status === "ready") {
                    await store.update(id, { status: "ready", storageKey: "r1/other/foo/bar/export.zip" });

                    return false;
                }

                return store.claim(id, from, patch);
            },
        };
        const { privacy } = setup({ data: memoryData({}).port, files, newId: idsInOrder("r1", "foo"), store: racing });
        const opened = await privacy.requestExport();

        files.files.set("r1/other/foo/bar/export.zip", "winner");

        await expect(privacy.runExport(opened.id)).resolves.toStrictEqual({ archiveKey: "r1/other/foo/bar/export.zip", status: "ready" });
        expect([...files.files.keys()]).toStrictEqual(["r1/other/foo/bar/export.zip"]);
    });

    it("refuses a run id with a path separator, and writes nothing", async () => {
        const files = memoryFiles();
        const { privacy } = setup({ data: memoryData({}).port, files, newId: idsInOrder("r1", "other/foo/bar") });
        const opened = await privacy.requestExport();

        await expect(privacy.runExport(opened.id)).resolves.toStrictEqual({ status: "failed" });
        expect([...files.files.keys()]).toStrictEqual([]);
    });
});

describe("runErasure", () => {
    it("erases the quiesce dataset before the others", async () => {
        const { calls, port } = memoryData({ goals: 0, jobs: 0, tasks: 0 });
        const { privacy } = setup({ data: port, datasets: [tasks, quiesced], erasure: NO_GRACE });
        const opened = await privacy.requestErasure();

        await privacy.runErasure(opened.id);

        expect(calls.filter((call) => call.startsWith("erase:"))).toStrictEqual(["erase:scheduler", "erase:tasks"]);
    });

    it("completes when every table reads zero afterwards, with one event per phase", async () => {
        const { port } = memoryData({ goals: 150, jobs: 0, tasks: 40 });
        const { privacy, store } = setup({ data: port, datasets: [tasks, quiesced], erasure: NO_GRACE });
        const opened = await privacy.requestErasure();

        await expect(privacy.runErasure(opened.id)).resolves.toStrictEqual({ leftover: [], status: "completed" });
        expect(store.events).toStrictEqual(["r1:received", "r1:processing", "r1:completed"]);
    });

    it("refuses an erasure still inside its grace window", async () => {
        const { privacy, store } = setup();
        const opened = await privacy.requestErasure();

        await expect(privacy.runErasure(opened.id)).rejects.toMatchObject({ code: "UNPROCESSABLE" });
        expect(store.rows.get(opened.id)?.status).toBe("grace");
    });

    it("fails and names the table that still has rows, rather than reporting success", async () => {
        // The verify read reports goals still populated, even though the drain stopped.
        const { port } = memoryData({ goals: 0, jobs: 0, tasks: 0 });
        const stubborn: DataPort = {
            ...port,
            remaining: async () => {
                return { goals: 3, jobs: 0, tasks: 0 };
            },
        };
        const { privacy } = setup({ data: stubborn, datasets: [tasks, quiesced], erasure: NO_GRACE });
        const opened = await privacy.requestErasure();

        await expect(privacy.runErasure(opened.id)).resolves.toStrictEqual({ leftover: ["goals"], status: "failed" });
    });

    it("fails rather than completing when the verify read leaves out a table of the dataset", async () => {
        const { port } = memoryData({ goals: 0, jobs: 0, tasks: 0 });
        const partial: DataPort = {
            ...port,
            remaining: async () => {
                return { goals: 0 };
            },
        };
        const { privacy, store } = setup({ data: partial, datasets: [tasks, quiesced], erasure: NO_GRACE });
        const opened = await privacy.requestErasure();

        await expect(privacy.runErasure(opened.id)).resolves.toMatchObject({ status: "failed" });
        expect(store.rows.get(opened.id)?.status).toBe("failed");
    });
});

describe("a failed erasure workflow", () => {
    it("reads the stored request inside a step, so a transient read failure is retried rather than escaping", async () => {
        expect.assertions(1);

        const { port } = memoryData({ goals: 0, jobs: 0, tasks: 0 });
        const partial: DataPort = {
            ...port,
            remaining: async () => {
                return { goals: 0 };
            },
        };
        const store = memoryRequests();
        const { runErasureWorkflow } = setup({ data: partial, datasets: [tasks, quiesced], erasure: NO_GRACE, store });
        const { step } = durableStep();
        let inStep = false;
        const readsOutsideSteps: string[] = [];
        const read = store.get.bind(store);

        store.get = async (id) => {
            // The workflow handler reads the request once before any step; only the failure path is under test.
            if (!inStep && (new Error("trace").stack ?? "").includes("failErasure")) {
                readsOutsideSteps.push(id);
            }

            return read(id);
        };

        const opened = await setup({ store, erasure: NO_GRACE }).privacy.requestErasure();

        readsOutsideSteps.length = 0;
        await runErasureWorkflow(opened.id, {
            do: async (name, run) => {
                inStep = true;

                try {
                    return await step.do(name, run);
                } finally {
                    inStep = false;
                }
            },
            sleepUntil: step.sleepUntil,
        });

        expect(readsOutsideSteps).toStrictEqual([]);
    });
});

describe("a data port that leaves out a table", () => {
    it("fails the export rather than writing an archive without that table", async () => {
        const { port } = memoryData({});
        const partial: DataPort = {
            ...port,
            collect: async () => {
                return { goals: [] };
            },
        };
        const { files, privacy, store } = setup({ data: partial, datasets: [tasks] });
        const opened = await privacy.requestExport();

        await expect(privacy.runExport(opened.id)).resolves.toMatchObject({ status: "failed" });
        expect(store.rows.get(opened.id)?.status).toBe("failed");
        expect([...files.files.keys()].some((key) => key.endsWith("export.zip"))).toBe(false);
    });

    it("names the missing table and its dataset on the failed event", async () => {
        const store = memoryRequests();
        const details: string[] = [];
        const recording = {
            ...store,
            addEvent: async (requestId: string, at: Date, kind: string, detail?: string) => {
                details.push(detail ?? "");
                await store.addEvent(requestId, at, kind, detail);
            },
        };
        const { port } = memoryData({});
        const partial: DataPort = {
            ...port,
            collect: async () => {
                return { goals: [] };
            },
        };
        const { privacy } = setup({ data: partial, datasets: [tasks], store: recording });
        const opened = await privacy.requestExport();

        await privacy.runExport(opened.id);

        expect(details.join("|")).toContain('table "tasks" of dataset "tasks"');
    });
});

describe("omitted columns", () => {
    it("never writes a column the dataset omits into the archive", async () => {
        const secretDataset = defineDataset("auth", {
            legalBasis: "contract",
            origin: "provided",
            purpose: "Sign-in",
            tables: { session: { omit: ["token"] } },
        });
        const data: DataPort = {
            collect: async () => {
                return { session: [{ id: "s1", token: "live-secret" }] };
            },
            eraseBatch: async () => {
                return { hasMore: false };
            },
            remaining: async () => {
                return { session: 0 };
            },
        };
        const { files, privacy } = setup({ data, datasets: [secretDataset] });
        const opened = await privacy.requestExport();

        await privacy.runExport(opened.id);

        const archive = unzipSync(files.files.get(exportFileOf(files, opened.id, "export.zip")) as Uint8Array);
        const session = new TextDecoder().decode(archive["data/auth/session.json"]);

        expect(session).not.toContain("live-secret");
        expect(session).toContain("s1");
    });
});

describe("run entries", () => {
    it("refuses an export run on an erasure, and an erasure run on an export, without touching either", async () => {
        expect.assertions(4);

        const { privacy, store } = setup();
        const erasure = await privacy.requestErasure();
        const exported = await privacy.requestExport();

        await expect(codeOf(privacy.runExport(erasure.id))).resolves.toBe("UNPROCESSABLE");
        await expect(codeOf(privacy.runErasure(exported.id))).resolves.toBe("UNPROCESSABLE");
        expect(store.rows.get(erasure.id)?.status).toBe("grace");
        expect(store.rows.get(exported.id)?.status).toBe("received");
    });
});

describe("export after an erasure", () => {
    /** A subject whose erasure completed, back a month later under the same id (a stable identity-provider id) with new rows. */
    const returningSubject = async () => {
        const harness = setup({ rows: { tasks: 3 } });
        const erasure = await harness.privacy.requestErasure();

        await harness.runErasureWorkflow(erasure.id);

        expect(harness.store.rows.get(erasure.id)?.status).toBe("completed");

        harness.advance(30);
        harness.rows.tasks = 2;

        return harness;
    };

    it("exports, through the workflow, for a subject who came back after their erasure completed", async () => {
        const { files, privacy, runExportWorkflow, store } = await returningSubject();
        const exported = await privacy.requestExport();

        await runExportWorkflow(exported.id);

        const record = store.rows.get(exported.id);

        expect(record?.status).toBe("ready");
        expect(files.files.has(record?.storageKey ?? "")).toBe(true);
    });

    it("exports inline, with no tombstone store to read, for a subject who came back after their erasure completed", async () => {
        const { privacy, store } = await returningSubject();
        const exported = await privacy.requestExport();

        await expect(privacy.runExport(exported.id)).resolves.toMatchObject({ status: "ready" });
        expect(store.rows.get(exported.id)?.status).toBe("ready");
    });

    it("retries a failed export of a subject who came back after their erasure completed", async () => {
        const { operator, privacy, runExportWorkflow, store } = await returningSubject();
        const exported = await privacy.requestExport();

        store.rows.set(exported.id, { ...exported, status: "failed" });

        await expect(operator.admin.retry(exported.id)).resolves.toStrictEqual({ requestId: exported.id, type: "export" });

        await runExportWorkflow(exported.id);

        expect(store.rows.get(exported.id)?.status).toBe("ready");
    });

    it("still refuses a retry of an export opened before the erasure, which the erasure re-keyed", async () => {
        const { operator, privacy, runErasureWorkflow, store } = setup({ rows: { tasks: 3 } });
        const exported = await privacy.requestExport();
        const erasure = await privacy.requestErasure();

        await runErasureWorkflow(erasure.id);

        expect(store.rows.get(exported.id)).toMatchObject({ status: "failed", subjectId: tombstoneKeyOf(SUBJECT.subjectId, SECRET) });
        await expect(codeOf(operator.admin.retry(exported.id))).resolves.toBe("UNPROCESSABLE");
        expect(store.rows.get(exported.id)?.status).toBe("failed");
    });

    it("runs a workflow export when the app binds no tombstone store", async () => {
        const store = memoryRequests();
        const files = memoryFiles();
        // The mutation side binds no `tombstones` port, as an app without a tombstone store does.
        const mutation: PrivacyPorts = { data: memoryData({}).port, files, newId: () => "run", now: () => NOW, store };
        const send = async ({ method, payload }: { method: string; payload: string }) => dispatchPort({ datasets: [harnessTasks] }, mutation, method, payload);
        const privacyFor = definePrivacy({
            datasets: [harnessTasks],
            ports: () => remotePorts(send),
            tombstoneSecret: SECRET,
        });
        const opened = await privacyFor(undefined, SUBJECT).requestExport();

        await privacyFor(undefined).workflows.exportHandler({ params: { requestId: opened.id }, step: durableStep().step });

        expect(store.rows.get(opened.id)?.status).toBe("ready");
    });

    it("writes each export run's parts, archive and summary under that run's own prefix", async () => {
        const { files, privacy } = setup();
        const opened = await privacy.requestExport();

        await privacy.runExport(opened.id);

        // Request ids and run ids come from one counter in the harness: the request is r1, its run r2.
        expect([...files.files.keys()].filter((key) => key.startsWith(`${opened.id}/`)).toSorted((a, b) => a.localeCompare(b))).toStrictEqual([
            `${opened.id}/r2/export.zip`,
            `${opened.id}/r2/parts/tasks.json`,
            `${opened.id}/r2/summary.pdf`,
        ]);
    });
});
