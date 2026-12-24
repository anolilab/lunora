import { LunoraError } from "@lunora/errors";
import { describe, expect, it } from "vitest";

import type { DataPort } from "../src/ports";
import type { TombstonePort } from "../src/tombstones";
import { tombstoneKeyOf } from "../src/tombstones";
import type { Harness } from "./harness";
import { DAY_MS, memoryData, memoryTombstones, NOW, SECRET, setup } from "./harness";

/** A backup taken a minute before the harness clock, so before every erasure these tests run. */
const BACKUP_TAKEN_AT = new Date(NOW.getTime() - 60_000);

/** `null` leaves the secret out of the config, as an app that never set it would. */
const build = (tombstones: TombstonePort | null = null, tombstoneSecret: string | null = SECRET) =>
    setup({ rows: { tasks: 150 }, tombstones, tombstoneSecret });

describe("restore", () => {
    it("tombstones a subject once their erasure completes", async () => {
        const tombstones = memoryTombstones();
        const { privacy, runErasureWorkflow } = build(tombstones);
        const opened = await privacy.requestErasure();

        await runErasureWorkflow(opened.id);

        expect(tombstones.stored.has(tombstoneKeyOf("u1", SECRET))).toBe(true);
    });

    it("erases again a subject restored from a backup taken before their erasure", async () => {
        const tombstones = memoryTombstones();
        const { operator, privacy, rows, runErasureWorkflow } = build(tombstones);
        const opened = await privacy.requestErasure();

        await runErasureWorkflow(opened.id);
        // The backup brings the rows back.
        rows.tasks = 150;

        await expect(operator.restore({ backupTakenAt: BACKUP_TAKEN_AT, restoredSubjectIds: ["u1", "u2"] })).resolves.toStrictEqual(["u1"]);
        expect(rows.tasks).toBe(0);
    });

    it("leaves the rows of a subject who came back after an erasure older than the backup", async () => {
        const tombstones = memoryTombstones();
        const { advance, operator, privacy, rows, runErasureWorkflow } = build(tombstones);
        const opened = await privacy.requestErasure();

        await runErasureWorkflow(opened.id);
        // The subject returns under the same id and creates rows; the backup is taken after that.
        advance(30);
        rows.tasks = 5;

        await expect(operator.restore({ backupTakenAt: new Date(NOW.getTime() + 10 * DAY_MS), restoredSubjectIds: ["u1"] })).resolves.toStrictEqual([]);
        expect(rows.tasks).toBe(5);
    });

    it("erases again a subject restored from a backup taken while their erasure was still running", async () => {
        const memory = memoryTombstones();
        let harness: Harness | undefined;
        // The drain takes a day: the clock moves on after the tombstone the erasure writes before deleting anything.
        const slow: TombstonePort = {
            ...memory,
            add: async (key, erasedAt) => {
                await memory.add(key, erasedAt);
                harness?.advance(1);
            },
        };

        harness = build(slow);

        const opened = await harness.privacy.requestErasure();

        await harness.runErasureWorkflow(opened.id);
        harness.rows.tasks = 150;

        await expect(harness.operator.restore({ backupTakenAt: new Date(NOW.getTime() + DAY_MS / 2), restoredSubjectIds: ["u1"] })).resolves.toStrictEqual([
            "u1",
        ]);
        expect(harness.rows.tasks).toBe(0);
    });

    it("erases again a subject restored from a backup taken while their erasure ran, when that erasure then failed", async () => {
        const memory = memoryData({ tasks: 150 });
        let harness: Harness | undefined;
        let failing = true;
        // The first batch goes a day after the tombstone, then the drain fails with rows already gone.
        const data: DataPort = {
            ...memory,
            eraseBatch: async (...batch) => {
                if (failing && memory.rows.tasks !== 150) {
                    throw new Error("data store unavailable");
                }

                harness?.advance(1);

                return memory.eraseBatch(...batch);
            },
        };

        harness = setup({ data, tombstones: memoryTombstones(), tombstoneSecret: SECRET });

        const opened = await harness.privacy.requestErasure();

        await harness.runErasureWorkflow(opened.id);

        expect(harness.store.rows.get(opened.id)?.status).toBe("failed");

        failing = false;
        memory.rows.tasks = 150;

        await expect(harness.operator.restore({ backupTakenAt: new Date(NOW.getTime() + DAY_MS / 2), restoredSubjectIds: ["u1"] })).resolves.toStrictEqual([
            "u1",
        ]);
        expect(memory.rows.tasks).toBe(0);
    });

    it("moves the tombstone to the restore's time, so a backup taken before the re-erasure is erased again too", async () => {
        const tombstones = memoryTombstones();
        const { advance, operator, privacy, rows, runErasureWorkflow } = build(tombstones);
        const opened = await privacy.requestErasure();

        await runErasureWorkflow(opened.id);
        advance(5);
        rows.tasks = 150;
        await operator.restore({ backupTakenAt: BACKUP_TAKEN_AT, restoredSubjectIds: ["u1"] });

        expect(tombstones.stored.get(tombstoneKeyOf("u1", SECRET))).toStrictEqual(new Date(NOW.getTime() + 5 * DAY_MS));
    });

    it("rewrites the request rows a backup brought back to the tombstone key", async () => {
        const { operator, privacy, rows, runErasureWorkflow, store } = build(memoryTombstones());
        const opened = await privacy.requestErasure();

        await runErasureWorkflow(opened.id);
        // The backup holds the request as it was before the erasure, with the raw id.
        rows.tasks = 150;
        store.rows.set(opened.id, { ...store.rows.get(opened.id), subjectId: "u1" } as NonNullable<ReturnType<typeof store.rows.get>>);

        await operator.restore({ backupTakenAt: BACKUP_TAKEN_AT, restoredSubjectIds: ["u1"] });

        expect(store.rows.get(opened.id)?.subjectId).toBe(tombstoneKeyOf("u1", SECRET));
    });

    it("expires an export a backup brought back as ready, and deletes its files", async () => {
        const { files, operator, privacy, rows, runErasureWorkflow, store } = build(memoryTombstones());
        const exported = await privacy.requestExport();

        await privacy.runExport(exported.id);

        const backup = { ...store.rows.get(exported.id)! };
        const backedUpFiles = [...files.files].filter(([key]) => key.startsWith(`${exported.id}/`));
        const erased = await privacy.requestErasure();

        await runErasureWorkflow(erased.id);
        // The backup brings the ready export back with its files and the raw subject id.
        rows.tasks = 150;
        store.rows.set(exported.id, backup);
        for (const [key, value] of backedUpFiles) {
            files.files.set(key, value);
        }

        await operator.restore({ backupTakenAt: BACKUP_TAKEN_AT, restoredSubjectIds: ["u1"] });

        expect(store.rows.get(exported.id)).toMatchObject({ status: "expired", subjectId: tombstoneKeyOf("u1", SECRET) });
        expect([...files.files.keys()].some((key) => key.startsWith(`${exported.id}/`))).toBe(false);
    });

    it("fails an export a backup brought back while it was still open", async () => {
        const { operator, privacy, rows, runErasureWorkflow, store } = build(memoryTombstones());
        const exported = await privacy.requestExport();
        const backup = { ...store.rows.get(exported.id)! };
        const erased = await privacy.requestErasure();

        await runErasureWorkflow(erased.id);
        // The backup holds the export as it was before the erasure: still received, with the raw id.
        rows.tasks = 150;
        store.rows.set(exported.id, backup);

        await operator.restore({ backupTakenAt: BACKUP_TAKEN_AT, restoredSubjectIds: ["u1"] });

        expect(store.rows.get(exported.id)).toMatchObject({ status: "failed", subjectId: tombstoneKeyOf("u1", SECRET) });
    });

    it("refuses to restore without the tombstone secret", async () => {
        const { operator } = build(memoryTombstones(), null);

        await expect(operator.restore({ backupTakenAt: BACKUP_TAKEN_AT, restoredSubjectIds: ["u1"] })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });

    it("fails an erasure before erasing anything when the tombstone secret is missing", async () => {
        const tombstones = memoryTombstones();
        const { privacy, rows, runErasureWorkflow, store } = build(tombstones, "");
        const opened = await privacy.requestErasure();

        await runErasureWorkflow(opened.id);

        expect(store.rows.get(opened.id)?.status).toBe("failed");
        expect(rows.tasks).toBe(150);
        expect(tombstones.stored.size).toBe(0);
    });

    it("refuses the direct erasure entry without the tombstone secret", async () => {
        const { privacy, rows, store } = build(memoryTombstones(), null);
        const opened = await privacy.requestErasure();

        store.rows.set(opened.id, { ...store.rows.get(opened.id)!, status: "received" });

        await expect(privacy.runErasure(opened.id)).rejects.toMatchObject({ code: "BAD_REQUEST" });
        expect(rows.tasks).toBe(150);
    });

    it("replaces the raw subject id on every request of the subject with the tombstone key once the erasure completes", async () => {
        const tombstones = memoryTombstones();
        const { privacy, runErasureWorkflow, store } = build(tombstones);
        const exported = await privacy.requestExport();

        await privacy.runExport(exported.id);

        const erased = await privacy.requestErasure();

        await runErasureWorkflow(erased.id);

        const key = tombstoneKeyOf("u1", SECRET);

        expect(store.rows.get(erased.id)).toMatchObject({ status: "completed", subjectId: key });
        expect(store.rows.get(exported.id)?.subjectId).toBe(key);
        await expect(store.listForSubject("u1")).resolves.toStrictEqual([]);
        expect(tombstones.stored.has(key)).toBe(true);
    });

    it("keeps the raw subject id on a request whose erasure failed, so an operator can retry it", async () => {
        const failing: TombstonePort = {
            add: async () => {
                throw new Error("tombstone store unavailable");
            },
            erasedAt: async () => undefined,
            list: async () => new Map(),
        };
        const { privacy, runErasureWorkflow, store } = build(failing);
        const opened = await privacy.requestErasure();

        await runErasureWorkflow(opened.id);

        expect(store.rows.get(opened.id)?.subjectId).toBe("u1");
    });

    it("fails an erasure whose tombstone store goes down after the first write, and lets an operator retry it", async () => {
        const memory = memoryTombstones();
        // The first write succeeds; the store is down from completion on, so the failure's own write fails too.
        let healthyWrites = 1;
        const flaky: TombstonePort = {
            ...memory,
            add: async (key, erasedAt) => {
                if (healthyWrites === 0) {
                    throw new Error("tombstone store unavailable");
                }

                healthyWrites -= 1;
                await memory.add(key, erasedAt);
            },
        };
        const { operator, privacy, runErasureWorkflow, store } = build(flaky);
        const opened = await privacy.requestErasure();

        await expect(runErasureWorkflow(opened.id)).rejects.toThrow("tombstone store unavailable");
        expect(store.rows.get(opened.id)?.status).toBe("failed");

        healthyWrites = Number.POSITIVE_INFINITY;

        await expect(operator.admin.retry(opened.id)).resolves.toStrictEqual({ requestId: opened.id, type: "erasure" });

        await runErasureWorkflow(opened.id);

        expect(store.rows.get(opened.id)?.status).toBe("completed");
    });

    it("leaves the erasure not completed when the tombstone write fails", async () => {
        const failing: TombstonePort = {
            add: async () => {
                throw new Error("tombstone store unavailable");
            },
            erasedAt: async () => undefined,
            list: async () => new Map(),
        };
        const { privacy, rows, runErasureWorkflow, store } = build(failing);
        const opened = await privacy.requestErasure();

        await runErasureWorkflow(opened.id);

        expect(store.rows.get(opened.id)?.status).toBe("failed");
        expect(store.events).not.toContain(`${opened.id}:completed`);
        // The tombstone goes first, so a store that cannot take it stops the erasure before any row goes.
        expect(rows.tasks).toBe(150);
    });

    it("refuses an erasure when the ports have no tombstone store, through either entry", async () => {
        const { privacy, rows, runErasureWorkflow, store } = setup({ erasure: { graceDays: 0 }, rows: { tasks: 150 }, tombstones: null });
        const direct = await privacy.requestErasure();

        await expect(privacy.runErasure(direct.id)).rejects.toMatchObject({ code: "BAD_REQUEST" });
        expect(store.rows.get(direct.id)?.status).toBe("received");

        await runErasureWorkflow(direct.id);

        expect(store.rows.get(direct.id)?.status).toBe("failed");
        expect(rows.tasks).toBe(150);
    });

    it("refuses to restore without a tombstone store", async () => {
        const { operator } = build();

        await expect(operator.restore({ backupTakenAt: BACKUP_TAKEN_AT, restoredSubjectIds: ["u1"] })).rejects.toBeInstanceOf(LunoraError);
    });

    describe("re-erased erasure requests", () => {
        const key = () => tombstoneKeyOf("u1", SECRET);

        it.each(["grace", "received", "processing"] as const)("moves a restored erasure in %s to restored", async (status) => {
            const { operator, privacy, rows, runErasureWorkflow, store } = build(memoryTombstones());
            const erased = await privacy.requestErasure();

            await runErasureWorkflow(erased.id);
            // The backup brings the erasure back in the state it had before the erasure, with the raw id.
            rows.tasks = 150;
            store.rows.set(erased.id, { ...store.rows.get(erased.id)!, status, subjectId: "u1" });

            await operator.restore({ backupTakenAt: BACKUP_TAKEN_AT, restoredSubjectIds: ["u1"] });

            expect(store.rows.get(erased.id)).toMatchObject({ status: "restored", subjectId: key() });
        });

        it("keeps a cancelled erasure cancelled", async () => {
            const { operator, privacy, rows, runErasureWorkflow, store } = build(memoryTombstones());
            const erased = await privacy.requestErasure();

            await runErasureWorkflow(erased.id);
            rows.tasks = 150;
            store.rows.set(erased.id, { ...store.rows.get(erased.id)!, status: "cancelled", subjectId: "u1" });

            await operator.restore({ backupTakenAt: BACKUP_TAKEN_AT, restoredSubjectIds: ["u1"] });

            expect(store.rows.get(erased.id)).toMatchObject({ status: "cancelled", subjectId: key() });
        });

        it("keeps a restored request out of the open list and the deadline sweep", async () => {
            const { operator, privacy, rows, runErasureWorkflow, store } = build(memoryTombstones());
            const erased = await privacy.requestErasure();

            await runErasureWorkflow(erased.id);
            rows.tasks = 150;
            // A deadline in the past: an open request here would be listed as overdue.
            store.rows.set(erased.id, { ...store.rows.get(erased.id)!, dueAt: new Date(0), extendedDueAt: undefined, status: "grace", subjectId: "u1" });

            await operator.restore({ backupTakenAt: BACKUP_TAKEN_AT, restoredSubjectIds: ["u1"] });

            expect(store.rows.get(erased.id)?.status).toBe("restored");
            await expect(operator.admin.open()).resolves.not.toContainEqual(expect.objectContaining({ id: erased.id }));

            const swept = await operator.tick();

            expect(swept.overdue).not.toContainEqual(expect.objectContaining({ id: erased.id }));
            expect(swept.approaching).not.toContainEqual(expect.objectContaining({ id: erased.id }));
        });

        it("refuses to retry a restored request", async () => {
            const { operator, privacy, rows, runErasureWorkflow, store } = build(memoryTombstones());
            const erased = await privacy.requestErasure();

            await runErasureWorkflow(erased.id);
            rows.tasks = 150;
            store.rows.set(erased.id, { ...store.rows.get(erased.id)!, status: "failed", subjectId: "u1" });
            await operator.restore({ backupTakenAt: BACKUP_TAKEN_AT, restoredSubjectIds: ["u1"] });

            await expect(operator.admin.retry(erased.id)).rejects.toMatchObject({ code: "UNPROCESSABLE" });
            expect(store.rows.get(erased.id)?.status).toBe("restored");
        });

        it("keeps a status that committed between the restore's read and its write", async () => {
            const { operator, privacy, rows, runErasureWorkflow, store } = build(memoryTombstones());
            const erased = await privacy.requestErasure();

            await runErasureWorkflow(erased.id);
            rows.tasks = 150;
            store.rows.set(erased.id, { ...store.rows.get(erased.id)!, status: "grace", subjectId: "u1" });

            const { claim, update } = store;

            // The subject's cancel commits after the restore read the request as in grace, before its write lands.
            const cancelFirst = (id: string): void => {
                const record = store.rows.get(id);

                if (id === erased.id && record?.status === "grace") {
                    store.rows.set(id, { ...record, status: "cancelled" });
                }
            };

            store.claim = async (id, from, patch) => {
                cancelFirst(id);

                return claim(id, from, patch);
            };
            store.update = async (id, patch) => {
                if (patch.status === "restored") {
                    cancelFirst(id);
                }

                return update(id, patch);
            };

            await operator.restore({ backupTakenAt: BACKUP_TAKEN_AT, restoredSubjectIds: ["u1"] });

            expect(store.rows.get(erased.id)?.status).toBe("cancelled");
        });

        it("marks the erasure restored even when retiring the subject's requests fails, so a retry finds it", async () => {
            const { operator, privacy, rows, runErasureWorkflow, store } = build(memoryTombstones());
            const erased = await privacy.requestErasure();

            await runErasureWorkflow(erased.id);
            rows.tasks = 150;
            store.rows.set(erased.id, { ...store.rows.get(erased.id)!, status: "processing", subjectId: "u1" });

            const { update } = store;

            store.update = async (id, patch) => {
                if (patch.subjectId !== undefined) {
                    throw new Error("store unavailable");
                }

                return update(id, patch);
            };

            await expect(operator.restore({ backupTakenAt: BACKUP_TAKEN_AT, restoredSubjectIds: ["u1"] })).rejects.toThrow("store unavailable");
            expect(store.rows.get(erased.id)).toMatchObject({ status: "restored", subjectId: "u1" });
        });

        it("still blocks a retry of a failed export once the subject's erasure is restored", async () => {
            const { operator, privacy, rows, runErasureWorkflow, store } = build(memoryTombstones());
            const exported = await privacy.requestExport();
            const erased = await privacy.requestErasure();

            await runErasureWorkflow(erased.id);
            rows.tasks = 150;
            store.rows.set(erased.id, { ...store.rows.get(erased.id)!, status: "processing", subjectId: "u1" });
            store.rows.set(exported.id, { ...store.rows.get(exported.id)!, status: "failed", subjectId: "u1" });
            await operator.restore({ backupTakenAt: BACKUP_TAKEN_AT, restoredSubjectIds: ["u1"] });

            expect(store.rows.get(erased.id)?.status).toBe("restored");
            await expect(operator.admin.retry(exported.id)).rejects.toMatchObject({ code: "UNPROCESSABLE" });
            expect(store.rows.get(exported.id)?.status).toBe("failed");
        });

        it("leaves a restored request restored when the same subject is restored again", async () => {
            const { operator, privacy, rows, runErasureWorkflow, store } = build(memoryTombstones());
            const erased = await privacy.requestErasure();

            await runErasureWorkflow(erased.id);
            rows.tasks = 150;
            store.rows.set(erased.id, { ...store.rows.get(erased.id)!, status: "processing", subjectId: "u1" });
            await operator.restore({ backupTakenAt: BACKUP_TAKEN_AT, restoredSubjectIds: ["u1"] });

            rows.tasks = 150;
            store.rows.set(erased.id, { ...store.rows.get(erased.id)!, subjectId: "u1" });
            await operator.restore({ backupTakenAt: BACKUP_TAKEN_AT, restoredSubjectIds: ["u1"] });

            expect(store.rows.get(erased.id)).toMatchObject({ status: "restored", subjectId: key() });
        });
    });
});
