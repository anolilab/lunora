import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MessageChannel } from "node:worker_threads";

import { defineHostContractSuite } from "@lunora/platform/conformance";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { createNodeConformanceHost } from "../src/conformance";
import type { Drainable } from "../src/drain-deadline";
import type { NodeShardRegistry } from "../src/node-shard-registry";
import { createNodeShardRegistry } from "../src/node-shard-registry";
import type { NodeThreads } from "../src/node-threads";
import { isPortFree, joinThreads, parseThreadCount, threadOf } from "../src/node-threads";
import type { ThreadPort } from "../src/thread-channel";
import { directoryAcrossThreads } from "./helpers/across-threads";
import eventLoopTurns from "./helpers/event-loop-turns";

/** The members of a group of `count` threads, all in this one: each pair still talks over a real port. */
const joinGroup = (count: number): NodeThreads[] => {
    const ports = Array.from({ length: count }, () => Array.from<ThreadPort | undefined>({ length: count }));

    for (let from = 0; from < count; from += 1) {
        for (let to = from + 1; to < count; to += 1) {
            const { port1, port2 } = new MessageChannel();

            port1.unref();
            port2.unref();
            (ports[from] as unknown[])[to] = port1;
            (ports[to] as unknown[])[from] = port2;
        }
    }

    return ports.map((own, index) => joinThreads({ count, index, ports: own }));
};

const byName = (a: string, b: string): number => a.localeCompare(b);

const call = (): Request => new Request("https://shard.internal/rpc", { body: "{}", method: "POST" });

/** What the shard at `key` answers when asked through `registry`. */
const answerOf = async (registry: NodeShardRegistry, key: string): Promise<{ key: string; thread: number }> => {
    const response = await registry.directory.getByName(key).fetch(call());

    return (await response.json()) as { key: string; thread: number };
};

const directories: string[] = [];

const temporaryDirectory = (): string => {
    const directory = mkdtempSync(join(tmpdir(), "lunora-threads-"));

    directories.push(directory);

    return directory;
};

const removeDirectories = (): void => {
    for (const directory of directories.splice(0)) {
        rmSync(directory, { force: true, recursive: true });
    }
};

const keys = Array.from({ length: 200 }, (_, index) => `tenant-${String(index)}`);

describe("shards spread over threads", () => {
    const registries: NodeShardRegistry[] = [];

    afterEach(() => {
        for (const registry of registries.splice(0)) {
            registry.close({ force: true });
        }

        removeDirectories();
    });

    /** A server of `count` threads over one directory. Each shard answers with the thread it ran in. */
    const startServer = async (count: number, directory = temporaryDirectory()) => {
        const threads = joinGroup(count);
        const servers = threads.map((thread) => {
            const registry = createNodeShardRegistry({
                directory,
                onFetch: (_request, shard) => Response.json({ key: shard.shardKey, thread: thread.index }),
                remote: thread.remote("SHARD"),
            });

            thread.serve("SHARD", registry.directory);
            registries.push(registry);

            return registry;
        });

        await Promise.all(threads.map(async (thread) => thread.ready()));

        return { servers, threads };
    };

    it("answers for a shard in the same thread, whichever one is asked", async () => {
        expect.assertions(2);

        const { servers } = await startServer(3);
        const answers = await Promise.all(servers.map(async (registry) => Promise.all(keys.map(async (key) => answerOf(registry, key)))));

        expect(answers[0]).toStrictEqual(
            keys.map((key) => {
                return { key, thread: threadOf("SHARD", key, 3) };
            }),
        );
        expect(answers.slice(1)).toStrictEqual([answers[0], answers[0]]);
    });

    it("never opens a shard in two threads", async () => {
        expect.assertions(2);

        const { servers } = await startServer(3);
        const opens = keys.map((key) =>
            servers.filter((registry) => {
                try {
                    return registry.shardFor(key).shardKey === key;
                } catch {
                    return false;
                }
            }),
        );

        expect(opens.every((owners) => owners.length === 1)).toBe(true);
        expect(() => servers.map((registry) => registry.shardFor("tenant-1"))).toThrow(/lives in another thread/u);
    });

    it("spreads shards about evenly, and by binding too", () => {
        expect.assertions(2);

        const many = Array.from({ length: 4000 }, (_, index) => `key ${String(index)}`);
        const perThread = [0, 1, 2, 3].map((thread) => many.filter((key) => threadOf("SHARD", key, 4) === thread).length);

        expect(Math.min(...perThread)).toBeGreaterThan(850);
        expect(new Set(["SHARD", "SCHEDULER", "SHARD_REGISTRY", "A", "B", "C"].map((binding) => threadOf(binding, "__root__", 4))).size).toBeGreaterThan(1);
    });

    it("lists a shard another thread created", async () => {
        expect.assertions(1);

        const { servers } = await startServer(2);

        await Promise.all(keys.slice(0, 8).map(async (key) => servers[0]?.directory.getByName(key).fetch(call())));

        expect(servers.map((registry) => [...registry.listShardKeys()].toSorted(byName))).toStrictEqual([keys.slice(0, 8), keys.slice(0, 8)]);
    });

    it("re-arms each stored alarm in one thread, also when their number has changed", async () => {
        expect.assertions(1);

        const directory = temporaryDirectory();
        const before = createNodeShardRegistry({ directory });

        for (const key of keys.slice(0, 12)) {
            // eslint-disable-next-line no-await-in-loop -- nothing depends on doing these at once
            await before.shardFor(key).shard.alarms.set(Date.now() + 60_000);
        }

        before.close();

        const { servers } = await startServer(3, directory);
        const rearmed = servers.flatMap((registry) => registry.rearmPersistedAlarms());

        expect(rearmed.toSorted(byName)).toStrictEqual(keys.slice(0, 12).toSorted(byName));
    });

    it("refuses remote shards in memory, which no other thread could list", () => {
        expect.assertions(1);

        expect(() => createNodeShardRegistry({ remote: () => undefined })).toThrow(/needs a `directory`/u);
    });
});

describe("a group of threads", () => {
    afterEach(removeDirectories);

    /** A part whose one piece of work ends when the test says so. */
    const workingPart = (): { finish: () => void; part: Drainable } => {
        const { promise, resolve } = Promise.withResolvers<undefined>();
        let idle = false;

        return {
            finish: () => {
                idle = true;
                resolve(undefined);
            },
            part: {
                drain: async (options) => {
                    const expired = new Promise<boolean>((_resolve) => {
                        const cancel = options?.timer?.(options.timeoutMs ?? 0, () => {
                            _resolve(true);
                        });

                        promise.then(() => cancel?.()).catch(() => undefined);
                    });
                    const timedOut = await Promise.race([promise.then(() => false), expired]);

                    return { failed: [], pending: timedOut ? ["a request"] : [], timedOut };
                },
                idle: () => idle,
                pending: () => (idle ? [] : ["a request"]),
            },
        };
    };

    it("drains until work one thread's shard hands to another is done", async () => {
        expect.assertions(3);

        const directory = temporaryDirectory();
        const threads = joinGroup(3);
        const order: string[] = [];
        const { promise: mayFinish, resolve: finish } = Promise.withResolvers<undefined>();
        const [first = "", second = "", third = ""] = [0, 1, 2].map((thread) => keys.find((key) => threadOf("SHARD", key, 3) === thread) ?? "");
        const next: Record<string, string> = { [first]: second, [second]: third };
        const registries = threads.map((thread) => {
            // One request passed along: thread 0's shard asks thread 1's, which asks thread 2's, which waits.
            const registry: NodeShardRegistry = createNodeShardRegistry({
                directory,
                onFetch: async (_request, shard) => {
                    const following = next[shard.shardKey];

                    await (following === undefined ? mayFinish : registry.directory.getByName(following).fetch(call()));
                    order.push(shard.shardKey);

                    return new Response("done");
                },
                remote: thread.remote("SHARD"),
            });

            thread.serve("SHARD", registry.directory);

            return registry;
        });

        await Promise.all(threads.map(async (thread) => thread.ready()));

        const answer = registries[2]?.directory.getByName(first).fetch(call());

        await vi.waitFor(() => {
            if (registries[2]?.idle() !== false) {
                throw new Error("the request has not reached the last thread");
            }
        });

        let drained = false;
        const drains = Promise.all(threads.map(async (thread, index) => thread.drain([registries[index] as NodeShardRegistry], { timeoutMs: 5000 }))).then(
            (results) => {
                drained = true;

                return results;
            },
        );

        await eventLoopTurns();

        expect(drained).toBe(false);

        finish(undefined);

        await expect(drains).resolves.toStrictEqual(
            [0, 1, 2].map(() => {
                return { failed: [], pending: [], timedOut: false };
            }),
        );

        await answer;

        expect(order).toStrictEqual([third, second, first]);

        for (const registry of registries) {
            registry.close();
        }
    });

    it("sees work that is on its way between two threads that are both idle", async () => {
        expect.assertions(1);

        const directory = temporaryDirectory();
        const threads = joinGroup(2) as [NodeThreads, NodeThreads];
        const key = keys.find((candidate) => threadOf("SHARD", candidate, 2) === 0) ?? "";
        let done = false;
        const registry = createNodeShardRegistry({
            directory,
            onFetch: async () => {
                await eventLoopTurns();
                done = true;

                return new Response("done");
            },
        });

        threads[0].serve("SHARD", registry.directory);
        await Promise.all(threads.map(async (thread) => thread.ready()));

        // Its last act before it reports itself idle is to ask the other thread, which has reported so already, for something.
        let asked = false;
        const parting: Drainable = {
            drain: () => {
                if (!asked) {
                    asked = true;
                    threads[1]
                        .remote("SHARD")?.(key)
                        ?.fetch(call())
                        .catch(() => undefined);
                }

                return Promise.resolve({ failed: [], pending: [], timedOut: false });
            },
            idle: () => true,
            pending: () => [],
        };

        await Promise.all([threads[0].drain([registry], { timeoutMs: 2000 }), threads[1].drain([parting], { timeoutMs: 2000 })]);

        expect(done).toBe(true);

        registry.close();
    });

    it("gives up at the deadline and says in which thread the work is", async () => {
        expect.assertions(2);

        vi.spyOn(console, "error").mockImplementation(() => undefined);

        const threads = joinGroup(2);
        const { finish, part } = workingPart();

        await Promise.all(threads.map(async (thread) => thread.ready()));

        const [led, followed] = await Promise.all([threads[0]?.drain([], { timeoutMs: 50 }), threads[1]?.drain([part], { timeoutMs: 50 })]);

        expect(led).toStrictEqual({ failed: [], pending: ["thread 1: a request"], timedOut: true });
        expect(followed?.timedOut).toBe(true);

        finish();
        vi.restoreAllMocks();
    });

    it("stops every thread when one asks, and reports the worst exit code", async () => {
        expect.assertions(2);

        const threads = joinGroup(3);
        const stops: [number, number][] = [];

        for (const thread of threads) {
            thread.onStop((code) => {
                stops.push([thread.index, code]);
            });
        }

        await Promise.all(threads.map(async (thread) => thread.ready()));
        threads[1]?.stop(1);
        await vi.waitFor(() => {
            if (stops.length < 2) {
                throw new Error("not every thread has heard it");
            }
        });

        expect(stops.toSorted(([a], [b]) => a - b)).toStrictEqual([
            [0, 1],
            [2, 1],
        ]);

        const [worst] = await Promise.all(threads.map(async (thread) => thread.stopped(thread.index === 2 ? 1 : 0)));

        expect(worst).toBe(1);
    });

    it("drains no longer than a thread has left, whenever the round was called", async () => {
        expect.assertions(2);

        vi.spyOn(console, "error").mockImplementation(() => undefined);

        const threads = joinGroup(2);
        const { finish, part } = workingPart();

        await Promise.all(threads.map(async (thread) => thread.ready()));

        const startedAt = Date.now();
        const led = threads[0]?.drain([], { timeoutMs: 5000 });

        // The other thread's last requests have used up its time: it must give up at once, so its databases are still closed.
        const followed = await threads[1]?.drain([part], { timeoutMs: 0 });

        await led;

        expect(followed?.timedOut).toBe(true);
        expect(Date.now() - startedAt).toBeLessThan(2000);

        finish();
        vi.restoreAllMocks();
    });

    it("waits for a slow thread also with the longest timeout there is", async () => {
        expect.assertions(1);

        const threads = joinGroup(2);
        const { finish, part } = workingPart();

        await Promise.all(threads.map(async (thread) => thread.ready()));

        // A delay past what a timer takes fires after 1 ms, on this clock as on the real one.
        vi.useFakeTimers({ toFake: ["clearTimeout", "setTimeout"] });
        onTestFinished(() => {
            vi.useRealTimers();
        });

        const drains = Promise.all([threads[0]?.drain([], { timeoutMs: 2_147_483_647 }), threads[1]?.drain([part], { timeoutMs: 2_147_483_647 })]);

        await eventLoopTurns();
        vi.advanceTimersByTime(1000);
        await eventLoopTurns();
        finish();

        await expect(drains).resolves.toMatchObject([{ timedOut: false }, { timedOut: false }]);
    });

    it("hands a stop that came early to whoever asks for it later", async () => {
        expect.assertions(1);

        const [first, second] = joinGroup(2) as [NodeThreads, NodeThreads];
        const stop = vi.fn<(code: number) => void>();

        await Promise.all([first.ready(), second.ready()]);
        first.stop(0);
        // A second barrier: the stop was sent before it, so it has arrived.
        await Promise.all([first.ready(), second.ready()]);
        second.onStop(stop);

        expect(stop).toHaveBeenCalledExactlyOnceWith(0);
    });

    it("sees that a port is taken", async () => {
        expect.assertions(2);

        const server = createServer();

        await new Promise<void>((resolve) => {
            server.listen(0, "127.0.0.1", resolve);
        });

        const { port } = server.address() as AddressInfo;

        await expect(isPortFree({ host: "127.0.0.1", port })).resolves.toBe(false);

        await new Promise((resolve) => {
            server.close(resolve);
        });

        await expect(isPortFree({ host: "127.0.0.1", port })).resolves.toBe(true);
    });

    it("holds each thread at a point until all have reached it, more than once", async () => {
        expect.assertions(2);

        const [first, second] = joinGroup(2) as [NodeThreads, NodeThreads];
        const passed: string[] = [];

        await Promise.all([first.ready(), second.ready()]);

        const again = first.ready().then(() => passed.push("first"));

        await eventLoopTurns();

        expect(passed).toStrictEqual([]);

        await Promise.all([again, second.ready()]);

        expect(passed).toStrictEqual(["first"]);
    });

    it("reads the thread count from an environment value", () => {
        expect.assertions(2);

        expect([undefined, "", "1", "8"].map((value) => parseThreadCount(value))).toStrictEqual([1, 1, 1, 8]);
        expect(["0", "-1", "2.5", "many", "1e3", " 2"].map((value) => parseThreadCount(value))).toStrictEqual(Array.from({ length: 6 }).fill(undefined));
    });
});

describe("@lunora/platform/conformance, every shard in another thread", () => {
    // eslint-disable-next-line vitest/require-hook -- it defines the tests, as `describe` does
    defineHostContractSuite(
        "node, across threads",
        () => {
            const host = createNodeConformanceHost();
            const registry = createNodeShardRegistry();
            const threads = directoryAcrossThreads(registry.directory);

            return {
                ...host,
                cleanup: () => {
                    host.cleanup?.();
                    threads.close();
                    registry.close();
                },
                directory: threads.directory,
            };
        },
        { describe, expect, it },
    );
});
