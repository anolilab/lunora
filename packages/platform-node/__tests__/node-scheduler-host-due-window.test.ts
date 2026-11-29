import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serialize } from "node:v8";

import Database from "better-sqlite3";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createNodeSchedulerHost } from "../src/node-scheduler-host";

const NOW = new Date("2026-11-01T12:00:00Z");
const WINDOW_SQL_PREFIX = "SELECT id, scheduled_for, claimed_at FROM _lunora_scheduler_jobs WHERE state = 'pending'";
const CLAIM_SQL_PREFIX = "UPDATE _lunora_scheduler_jobs SET claimed_at = ? WHERE id = ? AND state = 'pending' AND scheduled_for";

/** Create the scheduler tables on `database` without leaving a host behind. */
const createSchema = (database: Database.Database): void => {
    createNodeSchedulerHost(database).dispose();
};

/** Write pending rows directly, as another process (or an earlier run) would have left them. */
const seedJobs = (database: Database.Database, count: number, scheduledFor: number, claimedAt: number | null = null, prefix = "seeded"): string[] => {
    const insert = database.prepare<[string, Buffer, number, number | null]>(
        "INSERT INTO _lunora_scheduler_jobs (id, function_path, args, scheduled_for, claimed_at) VALUES (?, 'jobs:run', ?, ?, ?)",
    );
    const ids = Array.from({ length: count }, (_, index) => `${prefix}-${String(index)}`);

    database.transaction(() => {
        for (const id of ids) {
            insert.run(id, serialize({}), scheduledFor, claimedAt);
        }
    })();

    return ids;
};

/** A handler that holds every delivery open until the test releases it, counting how many run at once. */
const blockingHandler = (): {
    delivered: string[];
    onDispatch: (functionPath: string, args: Record<string, unknown>, job: { id: string }) => Promise<void>;
    releases: (() => void)[];
    running: () => number;
} => {
    const delivered: string[] = [];
    const releases: (() => void)[] = [];
    let running = 0;

    return {
        delivered,
        onDispatch: async (_functionPath, _args, job) => {
            delivered.push(job.id);
            running += 1;

            await new Promise<void>((resolve) => {
                releases.push(resolve);
            });

            running -= 1;
        },
        releases,
        running: () => running,
    };
};

describe("createNodeSchedulerHost due window", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("holds no timer for jobs due beyond the window, and still delivers them when they come due", async () => {
        expect.assertions(3);

        vi.useFakeTimers({ now: NOW });

        const empty = new Database(":memory:");
        const emptyHost = createNodeSchedulerHost(empty);
        const idleTimers = vi.getTimerCount();

        emptyHost.dispose();
        empty.close();

        const database = new Database(":memory:");

        createSchema(database);
        seedJobs(database, 1000, NOW.getTime() + 60 * 60 * 1000);

        const delivered: string[] = [];
        const host = createNodeSchedulerHost(database, {
            onDispatch: (_functionPath, _args, job) => {
                delivered.push(job.id);
            },
        });

        try {
            expect(vi.getTimerCount()).toBe(idleTimers);

            await vi.advanceTimersByTimeAsync(61 * 60 * 1000);

            expect(delivered).toHaveLength(1000);
            expect(new Set(delivered).size).toBe(1000);
        } finally {
            host.dispose();
            database.close();
        }
    });

    it("delivers a job scheduled inside the window at its own time, not at the next window pass", async () => {
        expect.assertions(2);

        vi.useFakeTimers({ now: NOW });

        const database = new Database(":memory:");
        const delivered: number[] = [];
        const host = createNodeSchedulerHost(database, {
            onDispatch: () => {
                delivered.push(Date.now());
            },
        });

        try {
            await host.scheduler.schedule("jobs:run", {}, { delayMs: 10_000 });
            await vi.advanceTimersByTimeAsync(9999);

            expect(delivered).toHaveLength(0);

            await vi.advanceTimersByTimeAsync(1);

            expect(delivered).toStrictEqual([NOW.getTime() + 10_000]);
        } finally {
            host.dispose();
            database.close();
        }
    });

    it("delivers a job another host on the same file scheduled inside the window, within one window pass", async () => {
        expect.assertions(2);

        vi.useFakeTimers({ now: NOW });

        const directory = mkdtempSync(join(tmpdir(), "lunora-due-window-"));
        const path = join(directory, "scheduler.sqlite3");
        const databaseA = new Database(path);
        const databaseB = new Database(path);
        const delivered: string[] = [];
        const hostA = createNodeSchedulerHost(databaseA, {
            onDispatch: (_functionPath, _args, job) => {
                delivered.push(job.id);
            },
        });
        const hostB = createNodeSchedulerHost(databaseB);

        try {
            // B goes away before its own timer fires, so only A can deliver the row.
            const job = await hostB.scheduler.schedule("jobs:run", {}, { delayMs: 40_000 });

            hostB.dispose();
            await vi.advanceTimersByTimeAsync(39_999);

            expect(delivered).toHaveLength(0);

            await vi.advanceTimersByTimeAsync(1);

            expect(delivered).toStrictEqual([job.id]);
        } finally {
            hostA.dispose();
            hostB.dispose();
            databaseA.close();
            databaseB.close();
            rmSync(directory, { force: true, recursive: true });
        }
    });

    it("delivers a due unclaimed row even when a full batch of earlier rows is held by live claims", async () => {
        expect.assertions(1);

        vi.useFakeTimers({ now: NOW });

        const database = new Database(":memory:");

        createSchema(database);
        // Claimed just now by other processes, and earlier in the order than the free row.
        seedJobs(database, 1000, NOW.getTime() - 2000, NOW.getTime(), "held");
        seedJobs(database, 1, NOW.getTime() - 1000, null, "free");

        const delivered: string[] = [];
        const host = createNodeSchedulerHost(database, {
            onDispatch: (_functionPath, _args, job) => {
                delivered.push(job.id);
            },
        });

        try {
            await vi.advanceTimersByTimeAsync(0);

            expect(delivered).toStrictEqual(["free-0"]);
        } finally {
            host.dispose();
            database.close();
        }
    });

    it("keeps holding the process when the last job's cancel happens inside a transaction that rolls back", async () => {
        expect.assertions(3);

        vi.useFakeTimers({ now: NOW });

        const setIntervalSpy = vi.spyOn(globalThis, "setInterval");
        const database = new Database(":memory:");
        const host = createNodeSchedulerHost(database);
        const windowTimer = setIntervalSpy.mock.results[0]?.value as ReturnType<typeof setInterval>;

        setIntervalSpy.mockRestore();

        try {
            const job = await host.scheduler.schedule("jobs:run", {}, { delayMs: 60 * 60 * 1000 });

            expect(windowTimer.hasRef()).toBe(true);

            database.exec("BEGIN");
            await host.scheduler.cancel(job.id);
            database.exec("ROLLBACK");

            await expect(host.scheduler.list?.()).resolves.toHaveLength(1);
            expect(windowTimer.hasRef()).toBe(true);
        } finally {
            host.dispose();
            database.close();
        }
    });

    it("holds the process while a pass waits out another task's transaction, and lets go once nothing is pending", async () => {
        expect.assertions(3);

        vi.useFakeTimers({ now: NOW });

        const database = new Database(":memory:");

        createSchema(database);
        seedJobs(database, 1, NOW.getTime() - 1000);

        const delivered: string[] = [];
        const setIntervalSpy = vi.spyOn(globalThis, "setInterval");

        database.exec("BEGIN");

        const host = createNodeSchedulerHost(database, {
            onDispatch: (_functionPath, _args, job) => {
                delivered.push(job.id);
            },
        });
        const windowTimer = setIntervalSpy.mock.results[0]?.value as ReturnType<typeof setInterval>;

        setIntervalSpy.mockRestore();

        try {
            expect(windowTimer.hasRef()).toBe(true);

            database.exec("COMMIT");
            await vi.advanceTimersByTimeAsync(50);

            expect(delivered).toStrictEqual(["seeded-0"]);
            expect(windowTimer.hasRef()).toBe(false);
        } finally {
            host.dispose();
            database.close();
        }
    });

    it("holds the process and logs when a window read throws, and the next pass delivers", async () => {
        expect.assertions(3);

        vi.useFakeTimers({ now: NOW });

        const database = new Database(":memory:");

        createSchema(database);
        seedJobs(database, 1, NOW.getTime() - 1000);

        let failures = 1;
        const failing = new Proxy(database, {
            get(target, name) {
                if (name === "prepare") {
                    return (source: string): Database.Statement => {
                        const statement = target.prepare(source);

                        if (!source.startsWith(WINDOW_SQL_PREFIX)) {
                            return statement;
                        }

                        return new Proxy(statement, {
                            get(inner, member) {
                                if (member === "all") {
                                    return (...values: unknown[]): unknown => {
                                        if (failures > 0) {
                                            failures -= 1;

                                            throw new Error("SQLITE_BUSY: database is locked");
                                        }

                                        return inner.all(...values);
                                    };
                                }

                                const value: unknown = Reflect.get(inner, member, inner);

                                return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(inner) : value;
                            },
                        });
                    };
                }

                const value: unknown = Reflect.get(target, name, target);

                return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
            },
        });
        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        const setIntervalSpy = vi.spyOn(globalThis, "setInterval");
        const delivered: string[] = [];
        const host = createNodeSchedulerHost(failing, {
            onDispatch: (_functionPath, _args, job) => {
                delivered.push(job.id);
            },
        });
        const windowTimer = setIntervalSpy.mock.results[0]?.value as ReturnType<typeof setInterval>;

        setIntervalSpy.mockRestore();

        try {
            expect([windowTimer.hasRef(), error.mock.calls.length]).toStrictEqual([true, 1]);

            // The next interval pass is at 30 s; the zero-delay timer it arms lands a millisecond on.
            await vi.advanceTimersByTimeAsync(30_100);

            expect(delivered).toStrictEqual(["seeded-0"]);
            expect(windowTimer.hasRef()).toBe(false);
        } finally {
            host.dispose();
            error.mockRestore();
            database.close();
        }
    });

    it("arms the rows behind a full batch as soon as the batch is cancelled, not at the next window pass", async () => {
        expect.assertions(2);

        vi.useFakeTimers({ now: NOW });

        const database = new Database(":memory:");

        createSchema(database);

        const batch = seedJobs(database, 1000, NOW.getTime() + 5000);
        const behind = seedJobs(database, 5, NOW.getTime() + 10_000, null, "behind");
        const delivered: string[] = [];
        const host = createNodeSchedulerHost(database, {
            onDispatch: (_functionPath, _args, job) => {
                delivered.push(job.id);
            },
        });

        try {
            for (const id of batch) {
                // eslint-disable-next-line no-await-in-loop -- each cancel is its own scheduler call, as a caller would make them
                await host.scheduler.cancel(id);
            }

            await vi.advanceTimersByTimeAsync(9999);

            expect(delivered).toHaveLength(0);

            await vi.advanceTimersByTimeAsync(1);

            expect(delivered).toStrictEqual(behind);
        } finally {
            host.dispose();
            database.close();
        }
    });

    it("holds the process open while a job is pending, and lets it go when none is or once suspended", async () => {
        expect.assertions(6);

        vi.useFakeTimers({ now: NOW });

        // The window interval is the host's only long-lived handle; the spy is how the test reaches it.
        const setIntervalSpy = vi.spyOn(globalThis, "setInterval");
        const database = new Database(":memory:");
        const delivered: string[] = [];
        const host = createNodeSchedulerHost(database, {
            onDispatch: (_functionPath, _args, job) => {
                delivered.push(job.id);
            },
        });
        const windowTimer = setIntervalSpy.mock.results[0]?.value as ReturnType<typeof setInterval>;

        setIntervalSpy.mockRestore();

        try {
            expect(windowTimer.hasRef()).toBe(false);

            const cancelled = await host.scheduler.schedule("jobs:run", {}, { delayMs: 60 * 60 * 1000 });

            expect(windowTimer.hasRef()).toBe(true);

            await host.scheduler.cancel(cancelled.id);

            expect(windowTimer.hasRef()).toBe(false);

            const job = await host.scheduler.schedule("jobs:run", {}, { delayMs: 60 * 60 * 1000 });

            await vi.advanceTimersByTimeAsync(60 * 60 * 1000);

            expect([delivered, windowTimer.hasRef()]).toStrictEqual([[job.id], false]);

            await host.scheduler.schedule("jobs:run", {}, { delayMs: 60 * 60 * 1000 });

            expect(windowTimer.hasRef()).toBe(true);

            host.suspend();

            expect(windowTimer.hasRef()).toBe(false);
        } finally {
            host.dispose();
            database.close();
        }
    });

    it("first tries a row another process holds once its lease lapses, not before", async () => {
        expect.assertions(4);

        vi.useFakeTimers({ now: NOW });

        const database = new Database(":memory:");

        createSchema(database);
        // Claimed 10 s ago by another process: its 60 s lease lapses 50 s from now.
        seedJobs(database, 1, NOW.getTime() - 20_000, NOW.getTime() - 10_000);

        let claimAttempts = 0;
        const counted = new Proxy(database, {
            get(target, name) {
                if (name === "prepare") {
                    return (source: string): Database.Statement => {
                        const statement = target.prepare(source);

                        if (!source.startsWith(CLAIM_SQL_PREFIX)) {
                            return statement;
                        }

                        return new Proxy(statement, {
                            get(inner, member) {
                                if (member === "get") {
                                    return (...values: unknown[]): unknown => {
                                        claimAttempts += 1;

                                        return inner.get(...values);
                                    };
                                }

                                const value: unknown = Reflect.get(inner, member, inner);

                                return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(inner) : value;
                            },
                        });
                    };
                }

                const value: unknown = Reflect.get(target, name, target);

                return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
            },
        });
        const delivered: string[] = [];
        const host = createNodeSchedulerHost(counted, {
            onDispatch: (_functionPath, _args, job) => {
                delivered.push(job.id);
            },
        });

        try {
            await vi.advanceTimersByTimeAsync(49_999);

            expect(claimAttempts).toBe(0);
            expect(delivered).toHaveLength(0);

            await vi.advanceTimersByTimeAsync(2);

            // Not exactly one: the claim at the lease's last millisecond still sees it live and re-arms with no delay.
            expect(claimAttempts).toBeGreaterThan(0);
            expect(delivered).toStrictEqual(["seeded-0"]);
        } finally {
            host.dispose();
            database.close();
        }
    });
});

describe("createNodeSchedulerHost bounded deliveries", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("runs at most 32 deliveries at once, starts the next as one settles, and delivers each job once", async () => {
        expect.assertions(5);

        vi.useFakeTimers({ now: NOW });

        const database = new Database(":memory:");

        createSchema(database);
        seedJobs(database, 200, NOW.getTime() - 1000);

        const handler = blockingHandler();
        const host = createNodeSchedulerHost(database, { onDispatch: handler.onDispatch });

        try {
            await vi.advanceTimersByTimeAsync(0);

            expect(handler.running()).toBe(32);

            handler.releases.shift()?.();
            await vi.advanceTimersByTimeAsync(0);

            expect(handler.delivered).toHaveLength(33);

            let most = handler.running();

            while (handler.releases.length > 0) {
                for (const release of handler.releases.splice(0)) {
                    release();
                }

                // eslint-disable-next-line no-await-in-loop -- each batch of releases starts the next batch of deliveries
                await vi.advanceTimersByTimeAsync(0);
                most = Math.max(most, handler.running());
            }

            expect(most).toBe(32);
            expect(handler.delivered).toHaveLength(200);
            expect(new Set(handler.delivered).size).toBe(200);
        } finally {
            host.dispose();
            database.close();
        }
    });

    it("arms an overdue backlog a batch at a time, and moves to the next batch without waiting for a window pass", async () => {
        expect.assertions(4);

        vi.useFakeTimers({ now: NOW });

        const empty = new Database(":memory:");
        const emptyHost = createNodeSchedulerHost(empty);
        const idleTimers = vi.getTimerCount();

        emptyHost.dispose();
        empty.close();

        const database = new Database(":memory:");

        createSchema(database);
        seedJobs(database, 5000, NOW.getTime() - 1000);

        const handler = blockingHandler();
        const host = createNodeSchedulerHost(database, { onDispatch: handler.onDispatch });

        try {
            // One zero-delay timer per armed row, and nothing queued until they fire.
            expect(vi.getTimerCount() - idleTimers).toBeLessThanOrEqual(1000);

            await vi.advanceTimersByTimeAsync(0);

            expect(handler.running()).toBe(32);

            // The clock never moves past NOW, so no window pass can run on its interval.
            while (handler.releases.length > 0) {
                for (const release of handler.releases.splice(0)) {
                    release();
                }

                // eslint-disable-next-line no-await-in-loop -- each batch of releases starts the next batch of deliveries
                await vi.advanceTimersByTimeAsync(0);
            }

            expect(handler.delivered).toHaveLength(5000);
            expect(new Set(handler.delivered).size).toBe(5000);
        } finally {
            host.dispose();
            database.close();
        }
    });

    it("looks again shortly after another task's transaction ends, rather than at the next window pass", async () => {
        expect.assertions(2);

        vi.useFakeTimers({ now: NOW });

        const database = new Database(":memory:");

        createSchema(database);
        seedJobs(database, 1, NOW.getTime() - 1000);

        const delivered: string[] = [];

        database.exec("BEGIN");

        const host = createNodeSchedulerHost(database, {
            onDispatch: (_functionPath, _args, job) => {
                delivered.push(job.id);
            },
        });

        try {
            await vi.advanceTimersByTimeAsync(100);

            expect(delivered).toHaveLength(0);

            database.exec("COMMIT");
            await vi.advanceTimersByTimeAsync(50);

            expect(delivered).toStrictEqual(["seeded-0"]);
        } finally {
            host.dispose();
            database.close();
        }
    });

    it("refills once per used-up batch, not once per settled delivery", async () => {
        expect.assertions(3);

        vi.useFakeTimers({ now: NOW });

        const database = new Database(":memory:");

        createSchema(database);
        seedJobs(database, 3000, NOW.getTime() - 1000);

        let windowReads = 0;
        const counted = new Proxy(database, {
            get(target, name) {
                if (name === "prepare") {
                    return (source: string): Database.Statement => {
                        const statement = target.prepare(source);

                        if (!source.startsWith(WINDOW_SQL_PREFIX)) {
                            return statement;
                        }

                        return new Proxy(statement, {
                            get(inner, member) {
                                if (member === "all") {
                                    return (...values: unknown[]): unknown => {
                                        windowReads += 1;

                                        return inner.all(...values);
                                    };
                                }

                                const value: unknown = Reflect.get(inner, member, inner);

                                return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(inner) : value;
                            },
                        });
                    };
                }

                const value: unknown = Reflect.get(target, name, target);

                return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
            },
        });
        const delivered: string[] = [];
        const host = createNodeSchedulerHost(counted, {
            onDispatch: (_functionPath, _args, job) => {
                delivered.push(job.id);
            },
        });

        try {
            // A refill's zero-delay timers land a millisecond on; 100 ms is far short of the 30 s interval pass.
            await vi.advanceTimersByTimeAsync(100);

            // Three full batches and the empty read after them, with room for a pass or two more; one
            // read per delivery would be in the thousands.
            expect(windowReads).toBeLessThanOrEqual(8);
            expect(delivered).toHaveLength(3000);
            expect(new Set(delivered).size).toBe(3000);
        } finally {
            host.dispose();
            database.close();
        }
    });

    it("lets a delivery that holds its slot past the limit keep running while the next queued job starts", async () => {
        expect.assertions(4);

        vi.useFakeTimers({ now: NOW });

        const database = new Database(":memory:");

        createSchema(database);
        seedJobs(database, 33, NOW.getTime() - 1000);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const handler = blockingHandler();
        const host = createNodeSchedulerHost(database, { onDispatch: handler.onDispatch });

        try {
            await vi.advanceTimersByTimeAsync(0);

            expect(handler.delivered).toHaveLength(32);

            await vi.advanceTimersByTimeAsync(5 * 60 * 1000);

            expect(handler.delivered).toHaveLength(33);
            expect(warn).toHaveBeenCalledTimes(32);
            expect(warn.mock.calls.every(([line]) => typeof line === "string" && line.includes("jobs:run (seeded-"))).toBe(true);
        } finally {
            host.dispose();
            warn.mockRestore();
            database.close();
        }
    });

    it("does not start an extra job when a delivery settles after giving up its slot", async () => {
        expect.assertions(4);

        vi.useFakeTimers({ now: NOW });

        const database = new Database(":memory:");

        createSchema(database);
        seedJobs(database, 72, NOW.getTime() - 1000);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const handler = blockingHandler();
        const host = createNodeSchedulerHost(database, { onDispatch: handler.onDispatch });

        try {
            await vi.advanceTimersByTimeAsync(0);
            await vi.advanceTimersByTimeAsync(5 * 60 * 1000);

            // The first 32 gave up their slots and the next 32 took them.
            expect(handler.delivered).toHaveLength(64);

            for (const release of handler.releases.splice(0, 32)) {
                release();
            }

            await vi.advanceTimersByTimeAsync(0);

            // Settling after the slot was given up frees nothing: the 32 slots stay with the later deliveries.
            expect(handler.delivered).toHaveLength(64);

            for (const release of handler.releases.splice(0)) {
                release();
            }

            await vi.advanceTimersByTimeAsync(0);

            expect(handler.delivered).toHaveLength(72);
            expect(new Set(handler.delivered).size).toBe(72);
        } finally {
            host.dispose();
            warn.mockRestore();
            database.close();
        }
    });

    it("drops queued jobs on dispose without claiming them, and a new host delivers them", async () => {
        expect.assertions(4);

        vi.useFakeTimers({ now: NOW });

        const database = new Database(":memory:");

        createSchema(database);

        const ids = seedJobs(database, 200, NOW.getTime() - 1000);
        const handler = blockingHandler();
        const host = createNodeSchedulerHost(database, { onDispatch: handler.onDispatch });
        const delivered: string[] = [];
        let next: ReturnType<typeof createNodeSchedulerHost> | undefined;

        try {
            await vi.advanceTimersByTimeAsync(0);
            host.dispose();

            expect(
                database.prepare<[], { count: number }>("SELECT COUNT(*) AS count FROM _lunora_scheduler_jobs WHERE claimed_at IS NOT NULL").get()?.count,
            ).toBe(32);

            for (const release of handler.releases.splice(0)) {
                release();
            }

            await vi.advanceTimersByTimeAsync(0);

            expect(handler.delivered).toHaveLength(32);

            next = createNodeSchedulerHost(database, {
                onDispatch: (_functionPath, _args, job) => {
                    delivered.push(job.id);
                },
            });
            await vi.advanceTimersByTimeAsync(0);

            expect(delivered).toHaveLength(168);
            expect(new Set([...handler.delivered, ...delivered])).toStrictEqual(new Set(ids));
        } finally {
            host.dispose();
            next?.dispose();
            database.close();
        }
    });
});
