import { format } from "node:util";

import Database from "better-sqlite3";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createNodeDurableObjectFactory } from "../src/node-durable-object";
import { createNodeShardRegistry } from "../src/node-shard-registry";
import type { NodeShardState } from "../src/node-shard-state";

/** Each logged line as the console prints it: the format string with its arguments applied. */
const printed = (spy: { mock: { calls: unknown[][] } }): string[] => spy.mock.calls.map((args) => format(...args));

/** A promise the test settles by hand. */
const deferred = (): { promise: Promise<void>; release: () => void } => {
    let release: () => void = () => {};
    const promise = new Promise<void>((resolve) => {
        release = resolve;
    });

    return { promise, release };
};

/**
 * A Durable Object instance buffers telemetry in memory (coalesced metrics, request-log rows), so the host must give it a
 * chance to write before the shard's database closes, on every close path.
 */
describe("shard beforeClose", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("runs a registered callback exactly once, while the database is still open", () => {
        expect.assertions(2);

        const registry = createNodeShardRegistry();
        const shard = registry.shardFor("a");
        const reads: unknown[] = [];

        shard.beforeClose(() => {
            reads.push(shard.shard.sql.exec("SELECT 1 AS one").toArray());
        });

        registry.close();
        registry.close();

        expect(reads).toStrictEqual([[{ one: 1 }]]);
        expect(() => shard.shard.sql.exec("SELECT 1")).toThrow("The database connection is not open");
    });

    it("logs a callback that throws and still closes that shard and the others", () => {
        expect.assertions(4);

        const logged = vi.spyOn(console, "error").mockImplementation(() => {});
        const registry = createNodeShardRegistry();
        const failing = registry.shardFor("failing");
        const other = registry.shardFor("other");
        const ran: string[] = [];

        failing.beforeClose(() => {
            throw new Error("flush failed");
        });
        failing.beforeClose(() => {
            ran.push("failing:second");
        });
        other.beforeClose(() => {
            ran.push("other");
        });

        registry.close();

        expect(ran).toStrictEqual(["failing:second", "other"]);
        expect(() => failing.shard.sql.exec("SELECT 1")).toThrow("The database connection is not open");
        expect(() => other.shard.sql.exec("SELECT 1")).toThrow("The database connection is not open");
        expect(printed(logged)).toContainEqual(expect.stringContaining("shard failing failed to flush before closing"));
    });

    it("runs the callback once a close deferred for work in flight disposes the shard", async () => {
        expect.assertions(2);

        const gate = deferred();
        const flushed = deferred();
        const events: string[] = [];
        const registry = createNodeShardRegistry({
            onFetch: async () => {
                await gate.promise;
                events.push("fetch done");

                return new Response("ok");
            },
        });

        registry.shardFor("a").beforeClose(() => {
            events.push("flush");
            flushed.release();
        });

        const request = registry.directory.getByName("a").fetch(new Request("https://shard.internal/rpc"));

        await Promise.resolve();
        registry.close();

        expect(events).toStrictEqual([]);

        gate.release();
        await request;
        await flushed.promise;

        expect(events).toStrictEqual(["fetch done", "flush"]);
    });

    it("runs the callback on a forced close with work still running", async () => {
        expect.assertions(1);

        vi.spyOn(console, "error").mockImplementation(() => {});

        const never = deferred();
        const registry = createNodeShardRegistry({
            onFetch: async () => {
                await never.promise;

                return new Response("never");
            },
        });
        let flushes = 0;

        registry.shardFor("stuck").beforeClose(() => {
            flushes += 1;
        });
        registry.directory
            .getByName("stuck")
            .fetch(new Request("https://shard.internal/rpc"))
            .catch(() => undefined);

        await Promise.resolve();

        try {
            registry.close({ force: true });

            expect(flushes).toBe(1);
        } finally {
            never.release();
        }
    });

    it("runs the callbacks again when a failed close is retried", () => {
        expect.assertions(2);

        vi.spyOn(console, "error").mockImplementation(() => {});

        const registry = createNodeShardRegistry();
        let flushes = 0;

        registry.shardFor("a").beforeClose(() => {
            flushes += 1;
        });

        vi.spyOn(Database.prototype, "close").mockImplementationOnce(() => {
            throw new Error("database is busy");
        });

        expect(() => {
            registry.close();
        }).toThrow("1 shard(s) failed to close: a");

        registry.close();

        expect(flushes).toBe(2);
    });
});

describe("createNodeDurableObjectFactory flush before close", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("calls the instance's flushBeforeClose when its shard closes", async () => {
        expect.assertions(1);

        const calls: string[] = [];

        class Buffering {
            private readonly state: NodeShardState;

            public constructor(state: NodeShardState) {
                this.state = state;
            }

            // eslint-disable-next-line class-methods-use-this -- the flush hook is what is under test
            public async fetch(): Promise<Response> {
                return new Response("ok");
            }

            public flushBeforeClose(): void {
                calls.push(String(this.state.id.name));
            }
        }

        const registry = createNodeShardRegistry();
        const instanceFor = createNodeDurableObjectFactory(Buffering, {});

        await instanceFor(registry.shardFor("a"));
        registry.close();

        expect(calls).toStrictEqual(["a"]);
    });

    it("closes a shard whose instance has no flushBeforeClose, and one never given an instance", async () => {
        expect.assertions(1);

        class Plain {
            // eslint-disable-next-line class-methods-use-this -- answers without state
            public async fetch(): Promise<Response> {
                return new Response("ok");
            }
        }

        const registry = createNodeShardRegistry();
        const instanceFor = createNodeDurableObjectFactory(Plain, {});

        await instanceFor(registry.shardFor("with-instance"));
        registry.shardFor("without-instance");

        expect(() => {
            registry.close();
        }).not.toThrow();
    });

    it("does not flush an instance whose constructor's startup work is still running", async () => {
        expect.assertions(1);

        const gate = deferred();
        let flushes = 0;

        class Starting {
            public constructor(state: NodeShardState) {
                // eslint-disable-next-line no-void, sonarjs/no-async-constructor -- the scenario under test: the promise is left to the host
                void state.blockConcurrencyWhile(async () => {
                    await gate.promise;
                });
            }

            // eslint-disable-next-line class-methods-use-this -- answers without state
            public async fetch(): Promise<Response> {
                return new Response("ok");
            }

            // eslint-disable-next-line class-methods-use-this -- counts calls only
            public flushBeforeClose(): void {
                flushes += 1;
            }
        }

        const registry = createNodeShardRegistry();
        const instanceFor = createNodeDurableObjectFactory(Starting, {});
        const pending = instanceFor(registry.shardFor("a"));

        try {
            registry.close();

            expect(flushes).toBe(0);
        } finally {
            gate.release();
            await pending.catch(() => undefined);
        }
    });

    it("does not flush an instance whose blockConcurrencyWhile rejected, and flushes the one that replaced it", async () => {
        expect.assertions(3);

        const flushed: number[] = [];
        let constructions = 0;

        class Migrating {
            private readonly generation: number;

            public constructor(state: NodeShardState) {
                constructions += 1;
                const generation = constructions;

                this.generation = generation;

                // eslint-disable-next-line no-void, sonarjs/no-async-constructor -- the scenario under test: the promise is left to the host
                void state.blockConcurrencyWhile(async () => {
                    if (generation === 1) {
                        throw new Error("schema migration failed");
                    }
                });
            }

            // eslint-disable-next-line class-methods-use-this -- answers without state
            public async fetch(): Promise<Response> {
                return new Response("ok");
            }

            public flushBeforeClose(): void {
                flushed.push(this.generation);
            }
        }

        const registry = createNodeShardRegistry();
        const shard = registry.shardFor("a");
        const instanceFor = createNodeDurableObjectFactory(Migrating, {});

        await expect(instanceFor(shard)).rejects.toThrow("schema migration failed");

        const brokenOnly = createNodeShardRegistry();
        const brokenShard = brokenOnly.shardFor("b");
        const brokenFactory = createNodeDurableObjectFactory(
            class {
                public constructor(state: NodeShardState) {
                    // eslint-disable-next-line no-void, sonarjs/no-async-constructor -- the scenario under test: the promise is left to the host
                    void state.blockConcurrencyWhile(async () => {
                        throw new Error("broken");
                    });
                }

                // eslint-disable-next-line class-methods-use-this -- answers without state
                public async fetch(): Promise<Response> {
                    return new Response("ok");
                }

                // eslint-disable-next-line class-methods-use-this -- must never run
                public flushBeforeClose(): void {
                    flushed.push(-1);
                }
            },
            {},
        );

        await expect(brokenFactory(brokenShard)).rejects.toThrow("broken");

        brokenOnly.close();

        await instanceFor(shard);
        registry.close();

        expect(flushed).toStrictEqual([2]);
    });
});
