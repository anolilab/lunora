import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { format } from "node:util";

import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createNodeDurableObjectFactory } from "../src/node-durable-object";
import type { NodeShard, NodeShardRegistry, NodeShardRegistryOptions } from "../src/node-shard-registry";
import { createNodeShardRegistry } from "../src/node-shard-registry";

/** A promise the test settles by hand. */
const deferred = (): { promise: Promise<void>; release: () => void } => {
    let release: () => void = () => {};
    const promise = new Promise<void>((resolve) => {
        release = resolve;
    });

    return { promise, release };
};

const isClosed = (shard: NodeShard): boolean => {
    try {
        // Drained: an unread cursor holds the connection open, and better-sqlite3 then refuses the close.
        shard.shard.sql.exec("SELECT 1").toArray();

        return false;
    } catch (error: unknown) {
        if (error instanceof Error && error.message.includes("The database connection is not open")) {
            return true;
        }

        throw error;
    }
};

const writeRow = (shard: NodeShard, value: string): void => {
    shard.shard.sql.exec("CREATE TABLE IF NOT EXISTS t (value TEXT)");
    shard.shard.sql.exec("INSERT INTO t (value) VALUES (?)", value);
};

/**
 * A file-backed registry closes idle shards past a fixed number of open ones, least recently used first, and keeps every
 * shard something still uses. The cap is 256 by default; these tests set it to one or two.
 */
describe("shard registry idle cap", () => {
    let workdir: string;
    const registries: NodeShardRegistry[] = [];

    const open = (cap: number, options: Omit<NodeShardRegistryOptions, "directory"> & { inMemory?: boolean } = {}): NodeShardRegistry => {
        const { inMemory, ...rest } = options;
        const registry = createNodeShardRegistry({ ...rest, ...(inMemory === true ? {} : { directory: workdir }), maxOpenShards: cap });

        registries.push(registry);

        return registry;
    };

    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-shard-idle-cap-"));
    });

    afterEach(() => {
        for (const registry of registries.splice(0)) {
            registry.close({ force: true });
        }

        vi.restoreAllMocks();
        vi.useRealTimers();
        rmSync(workdir, { force: true, recursive: true });
    });

    it("closes the least recently used shards past the cap and reopens one with its rows", async () => {
        expect.assertions(9);

        const registry = open(2, {
            onFetch: (_request, shard) => Response.json(shard.shard.sql.exec("SELECT value FROM t").toArray()),
        });
        const a = registry.shardFor("a");
        const b = registry.shardFor("b");

        writeRow(a, "from a");
        writeRow(b, "from b");

        // Using "a" again makes "b" the least recently used.
        registry.shardFor("a");

        const c = registry.shardFor("c");

        expect([isClosed(a), isClosed(b)]).toStrictEqual([false, true]);

        const d = registry.shardFor("d");

        expect([isClosed(a), isClosed(b), isClosed(c), isClosed(d)]).toStrictEqual([true, true, false, false]);
        expect(
            readdirSync(workdir)
                .filter((entry) => entry.endsWith(".sqlite3"))
                .toSorted((left, right) => left.localeCompare(right)),
        ).toStrictEqual(["a.sqlite3", "b.sqlite3", "c.sqlite3", "d.sqlite3"]);
        expect([...registry.listShardKeys()].toSorted((left, right) => left.localeCompare(right))).toStrictEqual(["a", "b", "c", "d"]);

        const response = await registry.directory.getByName("b").fetch(new Request("https://shard/rows"));

        await expect(response.json()).resolves.toStrictEqual([{ value: "from b" }]);

        const reopened = registry.shardFor("b");

        expect(reopened).not.toBe(b);
        expect(isClosed(reopened)).toBe(false);
        // Reopening "b" pushed the registry past the cap again, and "c" was then the least recently used.
        expect(isClosed(c)).toBe(true);
        expect(isClosed(d)).toBe(false);
    });

    it("keeps a shard with a request in flight open", async () => {
        expect.assertions(2);

        const gate = deferred();
        const registry = open(1, {
            onFetch: async () => {
                await gate.promise;

                return new Response("done");
            },
        });
        const busy = registry.shardFor("busy");
        const response = registry.directory.getByName("busy").fetch(new Request("https://shard/"));

        registry.shardFor("other");

        expect(isClosed(busy)).toBe(false);

        gate.release();

        await expect(response.then(async (result) => result.text())).resolves.toBe("done");
    });

    it("keeps a shard with a waitUntil task pending open", () => {
        expect.assertions(1);

        const gate = deferred();
        const registry = open(1);
        const busy = registry.shardFor("busy");

        busy.shard.waitUntil?.(gate.promise);
        registry.shardFor("other");

        expect(isClosed(busy)).toBe(false);

        gate.release();
    });

    it("keeps a shard with an armed alarm open", async () => {
        expect.assertions(1);

        const registry = open(1);
        const armed = registry.shardFor("armed");

        await armed.shard.alarms.set(Date.now() + 3_600_000);
        registry.shardFor("other");

        expect(isClosed(armed)).toBe(false);
    });

    it("keeps a shard with an accepted socket open", () => {
        expect.assertions(1);

        const registry = open(1);
        const connected = registry.shardFor("connected");

        connected.sockets.accept({}, undefined, []);
        registry.shardFor("other");

        expect(isClosed(connected)).toBe(false);
    });

    it("keeps a shard open while a keepOpen check answers true, and closes it once it answers false", () => {
        expect.assertions(2);

        const registry = open(1);
        const held = registry.shardFor("held");
        let streaming = true;

        held.keepOpen(() => streaming);
        registry.shardFor("first");

        expect(isClosed(held)).toBe(false);

        streaming = false;
        registry.shardFor("second");

        expect(isClosed(held)).toBe(true);
    });

    it("keeps a shard whose keepOpen check throws open, and logs it once", () => {
        expect.assertions(2);

        const logged = vi.spyOn(console, "error").mockImplementation(() => {});
        const registry = open(1);
        const held = registry.shardFor("held");

        held.keepOpen(() => {
            throw new Error("check failed");
        });
        registry.shardFor("first");
        registry.shardFor("second");

        expect(isClosed(held)).toBe(false);
        expect(logged.mock.calls.map((args) => format(...args)).filter((line) => line.includes("keepOpen check for shard held threw"))).toHaveLength(1);
    });

    it("goes above the cap and still serves when every older shard is busy", async () => {
        expect.assertions(2);

        const gate = deferred();
        const registry = open(1, {
            onFetch: async (request, shard) => {
                if (new URL(request.url).pathname === "/wait") {
                    await gate.promise;
                }

                return new Response(shard.shardKey);
            },
        });
        const waiting = ["a", "b"].map(async (key) => {
            const response = await registry.directory.getByName(key).fetch(new Request("https://shard/wait"));

            return response.text();
        });
        const served = await registry.directory.getByName("c").fetch(new Request("https://shard/now"));

        await expect(served.text()).resolves.toBe("c");

        gate.release();

        await expect(Promise.all(waiting)).resolves.toStrictEqual(["a", "b"]);
    });

    it("runs the beforeClose flush, with the database open, before an idle close", () => {
        expect.assertions(2);

        const registry = open(1);
        const idle = registry.shardFor("idle");
        const reads: unknown[] = [];

        idle.beforeClose(() => {
            reads.push(idle.shard.sql.exec("SELECT 1 AS one").toArray());
        });
        registry.shardFor("other");

        expect(reads).toStrictEqual([[{ one: 1 }]]);
        expect(isClosed(idle)).toBe(true);
    });

    it("never closes a shard of an in-memory registry", () => {
        expect.assertions(1);

        const registry = open(1, { inMemory: true });
        const first = registry.shardFor("first");

        writeRow(first, "only copy");
        registry.shardFor("second");
        registry.shardFor("third");

        expect(first.shard.sql.exec("SELECT value FROM t").toArray()).toStrictEqual([{ value: "only copy" }]);
    });

    it("runs no idle pass once closed: a deferred shard is disposed once, when its request settles", async () => {
        expect.assertions(3);

        const gate = deferred();
        const registry = open(1, {
            onFetch: async () => {
                await gate.promise;

                return new Response("done");
            },
        });
        const busy = registry.shardFor("busy");
        let flushes = 0;

        busy.beforeClose(() => {
            flushes += 1;
        });

        const response = registry.directory.getByName("busy").fetch(new Request("https://shard/"));

        registry.close();

        expect(() => registry.shardFor("other")).toThrow("the shard registry is closing");

        gate.release();
        await response;
        await registry.drain();

        expect(flushes).toBe(1);
        expect(isClosed(busy)).toBe(true);
    });

    it("gives a reopened shard a new instance, and re-arms an alarm persisted while it was closed", async () => {
        expect.assertions(4);

        const constructed: string[] = [];

        class Counter {
            readonly #key: string;

            public constructor(state: { id: { name?: string; toString: () => string } }) {
                this.#key = state.id.name ?? state.id.toString();
                constructed.push(this.#key);
            }

            public fetch(): Response {
                return new Response(this.#key);
            }

            // eslint-disable-next-line class-methods-use-this -- the host calls it as an instance method
            public hasUnfinishedWork(): boolean {
                return false;
            }
        }

        const instanceFor = createNodeDurableObjectFactory(Counter, {});
        const registry = open(1, {
            onFetch: async (request, shard) => {
                const instance = await instanceFor(shard);

                return instance.fetch(request);
            },
        });
        const fetchFrom = async (key: string): Promise<string> => {
            const response = await registry.directory.getByName(key).fetch(new Request("https://shard/"));

            return response.text();
        };

        await fetchFrom("a");
        await fetchFrom("b");

        // "a" is closed now; another path writes its alarm row meanwhile.
        const at = Date.now() + 3_600_000;
        const database = new Database(join(workdir, "a.sqlite3"));

        database.prepare("INSERT INTO _lunora_alarm (id, scheduled_for) VALUES (0, ?)").run(at);
        database.close();

        await expect(fetchFrom("a")).resolves.toBe(constructed[0]);

        expect(constructed).toHaveLength(3);
        expect(constructed[2]).toBe(constructed[0]);
        expect(registry.shardFor("a").shard.alarms.get()).toBe(at);
    });

    it("keeps a shard open while its Durable Object instance has an open stream", async () => {
        expect.assertions(2);

        let streaming = true;

        class Streamer {
            // eslint-disable-next-line class-methods-use-this -- the host calls it as an instance method
            public fetch(): Response {
                return new Response("stream");
            }

            // eslint-disable-next-line class-methods-use-this -- the host calls it as an instance method
            public hasUnfinishedWork(): boolean {
                return streaming;
            }
        }

        const instanceFor = createNodeDurableObjectFactory(Streamer, {});
        const registry = open(1, {
            onFetch: async (request, shard) => {
                const instance = await instanceFor(shard);

                return instance.fetch(request);
            },
        });

        await registry.directory.getByName("streaming").fetch(new Request("https://shard/"));

        const streamingShard = registry.shardFor("streaming");

        registry.shardFor("first");

        expect(isClosed(streamingShard)).toBe(false);

        streaming = false;
        registry.shardFor("second");

        expect(isClosed(streamingShard)).toBe(true);
    });

    it("never closes the shard of an instance that cannot say whether it is streaming, and closes one that says it is not", async () => {
        expect.assertions(2);

        class Silent {
            // eslint-disable-next-line class-methods-use-this -- the host calls it as an instance method
            public fetch(): Response {
                return new Response("silent");
            }
        }

        class Answering {
            // eslint-disable-next-line class-methods-use-this -- the host calls it as an instance method
            public fetch(): Response {
                return new Response("answering");
            }

            // eslint-disable-next-line class-methods-use-this -- the host calls it as an instance method
            public hasUnfinishedWork(): boolean {
                return false;
            }
        }

        const silentFor = createNodeDurableObjectFactory(Silent, {});
        const answeringFor = createNodeDurableObjectFactory(Answering, {});
        const registry = open(1, {
            onFetch: async (request, shard) => {
                const instance = await (shard.shardKey.startsWith("silent") ? silentFor(shard) : answeringFor(shard));

                return instance.fetch(request);
            },
        });

        await registry.directory.getByName("silent").fetch(new Request("https://shard/"));
        await registry.directory.getByName("answering").fetch(new Request("https://shard/"));

        const silent = registry.shardFor("silent");
        const answering = registry.shardFor("answering");

        // Opening "answering" already asked "silent" and left it open; this pass closes "answering".
        registry.shardFor("third");

        expect(isClosed(silent)).toBe(false);
        expect(isClosed(answering)).toBe(true);
    });

    it("trims back to the cap as busy shards settle, without another key opening", async () => {
        expect.assertions(1);

        const gate = deferred();
        const shards: NodeShard[] = [];
        const registry = open(2, {
            onFetch: async (_request, shard) => {
                shards.push(shard);
                await gate.promise;

                return new Response(shard.shardKey);
            },
        });
        const responses = ["a", "b", "c", "d", "e", "f", "g"].map(async (key) => registry.directory.getByName(key).fetch(new Request("https://shard/")));

        gate.release();
        await Promise.all(responses);
        // Resolves after every request's settle handler, where the trim runs, has run.
        await registry.drain();

        expect(shards.filter((shard) => !isClosed(shard))).toHaveLength(2);
    });

    it("keeps a shard open under its own alarm handler when the handler opens other shards", async () => {
        expect.assertions(2);

        const delivered = deferred();
        const reads: unknown[] = [];
        const registry: NodeShardRegistry = open(1, {
            // Synchronous: everything here runs in the same turn the alarm was claimed in.
            onAlarm: (shard) => {
                registry.shardFor("x");
                registry.shardFor("y");

                try {
                    reads.push(shard.shard.sql.exec("SELECT 1 AS one").toArray());
                } catch (error: unknown) {
                    reads.push(error instanceof Error ? error.message : String(error));
                }

                delivered.release();
            },
        });

        const alarmed = registry.shardFor("alarmed");

        await alarmed.shard.alarms.set(Date.now());
        await delivered.promise;

        expect(reads).toStrictEqual([[{ one: 1 }]]);
        expect(isClosed(alarmed)).toBe(false);
    });

    /** Open `count` shards, each kept busy by a `waitUntil` promise; returns the shards and what settles each one. */
    const openBusy = (registry: NodeShardRegistry, prefix: string, count: number): { release: () => void; settled: Promise<void>; shards: NodeShard[] } => {
        const gates = Array.from({ length: count }, () => deferred());
        const shards = gates.map((gate, index) => {
            const shard = registry.shardFor(`${prefix}-${String(index)}`);

            shard.shard.waitUntil?.(gate.promise);

            return shard;
        });

        return {
            release: () => {
                for (const gate of gates) {
                    gate.release();
                }
            },
            settled: Promise.all(gates.map(async (gate) => gate.promise)).then(() => undefined),
            shards,
        };
    };

    it("closes shards that went idle without a request once the sweep timer runs", async () => {
        expect.assertions(3);

        vi.useFakeTimers();

        const registry = open(2);
        const busy = openBusy(registry, "busy", 5);

        expect(busy.shards.filter((shard) => !isClosed(shard))).toHaveLength(5);

        busy.release();
        await busy.settled;
        await vi.advanceTimersByTimeAsync(5000);

        expect(busy.shards.filter((shard) => !isClosed(shard))).toHaveLength(2);
        // Back at the cap, the timer is gone.
        expect(vi.getTimerCount()).toBe(0);
    });

    it("reaches idle shards behind more busy ones than one pass looks at", async () => {
        expect.assertions(2);

        vi.useFakeTimers();

        const registry = open(2);
        const stuck = openBusy(registry, "stuck", 64);
        const finishing = openBusy(registry, "finishing", 5);

        finishing.release();
        await finishing.settled;
        await vi.advanceTimersByTimeAsync(5000 * 4);

        expect(finishing.shards.filter((shard) => !isClosed(shard))).toHaveLength(0);
        expect(stuck.shards.filter((shard) => !isClosed(shard))).toHaveLength(64);
    });

    it("keeps no sweep timer at or below the cap, for an in-memory registry, or after close()", () => {
        expect.assertions(5);

        vi.useFakeTimers();

        const registry = open(2);

        openBusy(registry, "at-cap", 2);

        expect(vi.getTimerCount()).toBe(0);

        openBusy(registry, "above-cap", 1);

        expect(vi.getTimerCount()).toBe(1);

        registry.close({ force: true });

        expect(vi.getTimerCount()).toBe(0);

        const inMemory = open(1, { inMemory: true });

        inMemory.shardFor("first");
        inMemory.shardFor("second");

        expect(vi.getTimerCount()).toBe(0);

        const trimmed = open(1);
        const idle = trimmed.shardFor("first");

        trimmed.shardFor("second");

        // Back at the cap in the pass the open triggered: no timer was needed.
        expect([isClosed(idle), vi.getTimerCount()]).toStrictEqual([true, 0]);
    });

    it("leaves a shard open when its beforeClose flush starts background work, and closes it once that settles", async () => {
        expect.assertions(3);

        const registry = open(1);
        const flushing = registry.shardFor("flushing");
        const started = deferred();
        let flushes = 0;

        flushing.beforeClose(() => {
            flushes += 1;

            // Only the first flush starts work, as a retried request-log row does once.
            if (flushes === 1) {
                flushing.shard.waitUntil?.(started.promise);
            }
        });

        registry.shardFor("first");

        expect(isClosed(flushing)).toBe(false);

        started.release();
        // Resolves once the host no longer counts the work as pending.
        await registry.drain();
        registry.shardFor("second");

        expect(isClosed(flushing)).toBe(true);
        // The idle pass ran the callbacks once per attempt and the dispose did not run them again.
        expect(flushes).toBe(2);
    });

    it("keeps 256 shards open by default and as many as maxOpenShards says", () => {
        expect.assertions(2);

        const byDefault = createNodeShardRegistry({ directory: join(workdir, "default") });
        const capped = createNodeShardRegistry({ directory: join(workdir, "capped"), maxOpenShards: 2 });

        registries.push(byDefault, capped);

        const opened = (registry: NodeShardRegistry): NodeShard[] => ["a", "b", "c"].map((key) => registry.shardFor(key));

        expect(opened(byDefault).filter((shard) => isClosed(shard))).toHaveLength(0);
        expect(opened(capped).filter((shard) => isClosed(shard))).toHaveLength(1);
    });

    it.each([0, -1, 1.5, Number.NaN])("refuses maxOpenShards %s at construction", (maxOpenShards) => {
        expect.assertions(1);

        expect(() => createNodeShardRegistry({ directory: workdir, maxOpenShards })).toThrow(
            `@lunora/platform-node: maxOpenShards must be a positive whole number, and it is ${String(maxOpenShards)}`,
        );
    });

    it("does not close the shard being opened, or flush one twice, when a flush opens another shard", () => {
        expect.assertions(5);

        const logged = vi.spyOn(console, "error").mockImplementation(() => {});
        const registry = open(1);
        const a = registry.shardFor("a");
        let audit: NodeShard | undefined;
        let flushes = 0;

        a.beforeClose(() => {
            flushes += 1;
            audit = registry.shardFor("audit");
        });

        const c = registry.shardFor("c");

        expect(isClosed(c)).toBe(false);
        expect(isClosed(a)).toBe(true);
        expect(flushes).toBe(1);
        // The pass the flush asked for ran once the first finished, so the registry is back at the cap.
        expect(audit === undefined ? undefined : isClosed(audit)).toBe(true);
        expect(logged).not.toHaveBeenCalled();
    });
});
