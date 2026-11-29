import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { MessageBatchLike } from "@lunora/platform";
import { createTopicContext, defineQueue, defineSubscription, defineTopic, queueBindingName } from "@lunora/queue";
import Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";

import { createNodeQueueHost } from "../src/node-queue-host";

// Every case that polls at an offset injects `now`, so the producer's
// `visible_at` and `poll`'s comparison share one clock.
//
// Not a style preference. `send` stamps `visible_at` from the host clock, so a
// case that captures `Date.now()`, sends, then polls at `captured + delay` is
// asking whether zero milliseconds elapsed in between. "holds a delayed message
// back" asserted at exactly `captured + 60_000` and failed that way on one CI leg
// while passing on the other; "retries an explicitly retried message" and
// "retries every undecided message" assert `poll(now) === 1` with no margin at
// all. Two more were safe only by accident — one polls 5s out, one captures after
// its sends. Injecting everywhere removes the need to work out which is which.
describe("createNodeQueueHost", () => {
    let directory: string;

    afterEach(() => {
        if (directory) {
            rmSync(directory, { force: true, recursive: true });
        }
    });

    const freshDatabase = (): Database.Database => {
        directory = mkdtempSync(join(tmpdir(), "lunora-queue-"));

        return new Database(join(directory, "queue.sqlite3"));
    };

    it("round-trips a message from producer to a batched consumer", async () => {
        expect.hasAssertions();

        const emails = defineQueue<{ to: string }>({ handler: () => undefined, maxBatchTimeout: 0 });
        const seen: MessageBatchLike[] = [];
        const host = createNodeQueueHost(freshDatabase(), {
            onBatch: (batch) => {
                seen.push(batch);
            },
            queues: { emails },
        });

        await host.bindings.emails.send({ to: "a@example.com" });
        await host.bindings.emails.send({ to: "b@example.com" });

        await expect(host.poll()).resolves.toBe(1);

        expect(seen).toHaveLength(1);
        expect(seen[0]?.queue).toBe("emails");
        expect(seen[0]?.messages.map((message) => (message.body as { to: string }).to)).toStrictEqual(["a@example.com", "b@example.com"]);
        expect(seen[0]?.messages[0]?.attempts).toBe(1);

        // Undecided messages are implicitly acked when the handler returns, so
        // the second poll has nothing left.
        await expect(host.poll()).resolves.toBe(0);
    });

    it("delivers one topic publish to every subscription queue", async () => {
        expect.hasAssertions();

        const signups = defineTopic<{ userId: string }>();
        const welcome = defineSubscription(signups, { handler: () => undefined, maxBatchTimeout: 0 });
        const audit = defineSubscription(signups, { handler: () => undefined, maxBatchTimeout: 0 });
        const seen: MessageBatchLike[] = [];
        const host = createNodeQueueHost(freshDatabase(), {
            onBatch: (batch) => {
                seen.push(batch);
            },
            queues: { audit, welcome },
        });
        // The spec codegen emits for this topic, resolved against the host's env.
        const topics = createTopicContext(host.env, [
            {
                exportName: "signups",
                subscriptions: ["audit", "welcome"].map((exportName) => {
                    return { binding: queueBindingName(exportName), exportName };
                }),
            },
        ]);

        await topics.signups.publish({ userId: "u1" });

        await expect(host.poll()).resolves.toBe(2);

        expect(seen.map((batch) => [batch.queue, batch.messages[0]?.body])).toStrictEqual([
            ["audit", { userId: "u1" }],
            ["welcome", { userId: "u1" }],
        ]);
    });

    describe("draining a backlog", () => {
        it("delivers every due batch of a backlog in one poll, in claim order", async () => {
            expect.assertions(3);

            const backlog = defineQueue({ handler: () => undefined, maxBatchSize: 10, maxBatchTimeout: 0 });
            const seen: unknown[][] = [];
            const now = Date.now();
            const host = createNodeQueueHost(freshDatabase(), {
                now: () => now,
                onBatch: (batch) => {
                    seen.push(batch.messages.map((message) => message.body));
                },
                queues: { backlog },
            });

            for (let index = 0; index < 35; index += 1) {
                // eslint-disable-next-line no-await-in-loop -- enqueue order is the claim order this pins
                await host.bindings.backlog.send(index);
            }

            await expect(host.poll(now)).resolves.toBe(4);

            expect(seen.map((batch) => batch.length)).toStrictEqual([10, 10, 10, 5]);
            expect(seen.flat()).toStrictEqual(Array.from({ length: 35 }, (_, index) => index));
        });

        it("still holds a trailing partial batch for maxBatchTimeout", async () => {
            expect.assertions(2);

            const backlog = defineQueue({ handler: () => undefined, maxBatchSize: 10, maxBatchTimeout: 5 });
            const now = Date.now();
            const host = createNodeQueueHost(freshDatabase(), { now: () => now, onBatch: () => undefined, queues: { backlog } });

            for (let index = 0; index < 35; index += 1) {
                // eslint-disable-next-line no-await-in-loop -- seeding in order
                await host.bindings.backlog.send(index);
            }

            await expect(host.poll(now)).resolves.toBe(3);
            await expect(host.poll(now + 5000)).resolves.toBe(1);
        });

        it("stops at the poll's time budget and leaves the rest to the next poll", async () => {
            expect.assertions(3);

            const backlog = defineQueue({ handler: () => undefined, maxBatchSize: 10, maxBatchTimeout: 0 });
            let clock = Date.now();
            const sent = clock;
            let delivered = 0;
            const host = createNodeQueueHost(freshDatabase(), {
                now: () => clock,
                onBatch: (batch) => {
                    delivered += batch.messages.length;
                    // Each batch takes 600 ms of host time, so the second one ends past the 1 s budget.
                    clock += 600;
                },
                queues: { backlog },
            });

            for (let index = 0; index < 35; index += 1) {
                // eslint-disable-next-line no-await-in-loop -- seeding in order
                await host.bindings.backlog.send(index);
            }

            await expect(host.poll(sent)).resolves.toBe(2);

            expect(delivered).toBe(20);

            await expect(host.poll(sent)).resolves.toBe(2);
        });

        it("returns after a capped number of batches when the clock is frozen and the handler refills its queue", async () => {
            expect.assertions(2);

            const refilling = defineQueue({ handler: () => undefined, maxBatchSize: 10, maxBatchTimeout: 0 });
            const tenMessages = () =>
                Array.from({ length: 10 }, (_, index) => {
                    return { body: index };
                });
            const now = Date.now();
            let batches = 0;
            const host = createNodeQueueHost(freshDatabase(), {
                now: () => now,
                onBatch: async () => {
                    batches += 1;

                    // Bounded only so a missing cap fails this test instead of hanging it.
                    if (batches < 250) {
                        await host.bindings.refilling.sendBatch(tenMessages());
                    }
                },
                queues: { refilling },
            });

            await host.bindings.refilling.sendBatch(tenMessages());

            await expect(host.poll(now)).resolves.toBe(100);
            await expect(host.poll(now)).resolves.toBe(100);
        });

        it("ends a queue's turn on a batch that retried a message with no delay", async () => {
            expect.assertions(2);

            const backlog = defineQueue({ handler: () => undefined, maxBatchSize: 10, maxBatchTimeout: 0, maxRetries: 5 });
            const attempts: number[] = [];
            const now = Date.now();
            const host = createNodeQueueHost(freshDatabase(), {
                now: () => now,
                onBatch: (batch) => {
                    attempts.push(...batch.messages.map((message) => message.attempts));
                    batch.retryAll();
                },
                queues: { backlog },
            });

            for (let index = 0; index < 20; index += 1) {
                // eslint-disable-next-line no-await-in-loop -- seeding in order
                await host.bindings.backlog.send(index);
            }

            await expect(host.poll(now)).resolves.toBe(1);

            expect(attempts).toStrictEqual(Array.from({ length: 10 }).fill(1));
        });
    });

    it("derives the QUEUE_* env and rejects a non-defineQueue value", () => {
        expect.assertions(3);

        const emailQueue = defineQueue({ handler: () => undefined });
        const host = createNodeQueueHost(freshDatabase(), { env: { EXTRA: "kept" }, onBatch: () => undefined, queues: { emailQueue } });

        expect(host.env.EXTRA).toBe("kept");
        expect(host.env.QUEUE_EMAIL_QUEUE).toBe(host.bindings.emailQueue);

        expect(() => createNodeQueueHost(freshDatabase(), { onBatch: () => undefined, queues: { nope: {} as never } })).toThrow(/is not a defineQueue result/);
    });

    it("holds a delayed message back until its delay elapses", async () => {
        expect.hasAssertions();

        const delayed = defineQueue({ handler: () => undefined, maxBatchTimeout: 0 });
        let delivered = 0;
        const now = Date.now();
        // The host's clock is injected for the reason `NodeQueueHostOptions.now`
        // documents: `send` stamps `visible_at` from the host clock, and this case
        // polls at exactly `now + 60_000`, so on the real clock it has no margin at
        // all — any millisecond between capturing `now` and the send pushes
        // `visible_at` past the poll and the message stays invisible. It failed
        // that way on one CI leg while passing on the other. The neighbouring
        // cases survive only because they poll at `now + 5000`, several orders of
        // magnitude more slack than the drift.
        const host = createNodeQueueHost(freshDatabase(), {
            now: () => now,
            onBatch: (batch) => {
                delivered += batch.messages.length;
            },
            queues: { delayed },
        });

        await host.bindings.delayed.send("soon", { delaySeconds: 60 });

        await expect(host.poll(now)).resolves.toBe(0);
        expect(delivered).toBe(0);

        await expect(host.poll(now + 60_000)).resolves.toBe(1);
        expect(delivered).toBe(1);
    });

    it("waits for maxBatchTimeout before delivering a partial batch, and fills a full one at once", async () => {
        expect.hasAssertions();

        const batched = defineQueue({ handler: () => undefined, maxBatchSize: 3, maxBatchTimeout: 5 });
        const sizes: number[] = [];
        const now = Date.now();
        const host = createNodeQueueHost(freshDatabase(), {
            now: () => now,
            onBatch: (batch) => {
                sizes.push(batch.messages.length);
            },
            queues: { batched },
        });

        await host.bindings.batched.send("one");

        // One message, batch size 3 — held until the timeout rather than
        // delivered on its own.
        await expect(host.poll(now)).resolves.toBe(0);
        await expect(host.poll(now + 5000)).resolves.toBe(1);
        expect(sizes).toStrictEqual([1]);

        // A full batch does not wait.
        await host.bindings.batched.sendBatch([{ body: "a" }, { body: "b" }, { body: "c" }]);

        await expect(host.poll(now + 5001)).resolves.toBe(1);
        expect(sizes).toStrictEqual([1, 3]);
    });

    it("retries an explicitly retried message and honours its delay", async () => {
        expect.hasAssertions();

        const flaky = defineQueue({ handler: () => undefined, maxBatchTimeout: 0, maxRetries: 5 });
        const attempts: number[] = [];
        const now = Date.now();
        const host = createNodeQueueHost(freshDatabase(), {
            now: () => now,
            onBatch: (batch) => {
                attempts.push(batch.messages[0]?.attempts ?? -1);

                if (attempts.length === 1) {
                    batch.messages[0]?.retry({ delaySeconds: 30 });
                }
            },
            queues: { flaky },
        });

        await host.bindings.flaky.send("payload");

        await expect(host.poll(now)).resolves.toBe(1);

        // Held for the retry delay, then redelivered with attempts incremented.
        await expect(host.poll(now + 1000)).resolves.toBe(0);
        await expect(host.poll(now + 30_000)).resolves.toBe(1);

        expect(attempts).toStrictEqual([1, 2]);
        await expect(host.poll(now + 60_000)).resolves.toBe(0);
    });

    it("retries every undecided message when the handler throws", async () => {
        expect.hasAssertions();

        const crashing = defineQueue({ handler: () => undefined, maxBatchTimeout: 0, maxRetries: 10 });
        let calls = 0;
        const now = Date.now();
        const host = createNodeQueueHost(freshDatabase(), {
            now: () => now,
            onBatch: () => {
                calls += 1;

                if (calls === 1) {
                    throw new Error("consumer blew up");
                }
            },
            queues: { crashing },
        });

        await host.bindings.crashing.send("keep me");

        await expect(host.poll(now)).resolves.toBe(1);
        // A thrown handler must not ack: the message is still there.
        await expect(host.poll(now + 1)).resolves.toBe(1);
        expect(calls).toBe(2);
        await expect(host.poll(now + 2)).resolves.toBe(0);
    });

    it("parks a message that exhausts its retries, and routes it to a dead-letter queue when declared", async () => {
        expect.hasAssertions();

        const parked = defineQueue({ handler: () => undefined, maxBatchTimeout: 0, maxRetries: 2 });
        const routed = defineQueue({ deadLetterQueue: "failures", handler: () => undefined, maxBatchTimeout: 0, maxRetries: 2 });
        const failures = defineQueue({ handler: () => undefined, maxBatchTimeout: 0, name: "failures" });

        const deliveredTo: Record<string, unknown[]> = {};
        const now = Date.now();
        const host = createNodeQueueHost(freshDatabase(), {
            now: () => now,
            onBatch: (batch) => {
                deliveredTo[batch.queue] ??= [];

                for (const message of batch.messages) {
                    deliveredTo[batch.queue]?.push(message.body);
                }

                // The dead-letter queue's own consumer succeeds; the two feeder
                // queues fail every attempt.
                if (batch.queue !== "failures") {
                    batch.retryAll();
                }
            },
            queues: { failures, parked, routed },
        });

        await host.bindings.parked.send("doomed");
        await host.bindings.routed.send("also-doomed");

        // `maxRetries` counts retries AFTER the initial delivery, matching
        // Cloudflare and `dispatchQueueBatch`'s `attempts > maxRetries` — so
        // maxRetries 2 is three deliveries, not two.
        await host.poll(now);
        await host.poll(now + 1);
        await host.poll(now + 2);

        expect(deliveredTo.parked).toStrictEqual(["doomed", "doomed", "doomed"]);
        expect(deliveredTo.routed).toStrictEqual(["also-doomed", "also-doomed", "also-doomed"]);

        // No dead-letter queue declared → parked in place, still inspectable
        // rather than silently dropped.
        const dead = host.deadLetters.list("parked");

        expect(dead).toHaveLength(1);
        expect(dead[0]?.body).toBe("doomed");
        expect(dead[0]?.attempts).toBe(3);

        // Dead-letter queue declared → re-enqueued onto it as a real message, so
        // its consumer receives it the way it receives anything else.
        await expect(host.poll(now + 3)).resolves.toBe(1);
        expect(deliveredTo.failures).toStrictEqual(["also-doomed"]);

        // And it is not parked on its own queue, because it was routed away.
        expect(host.deadLetters.list("routed")).toStrictEqual([]);
    });

    it("redelivers a message whose consumer died mid-handler", async () => {
        expect.hasAssertions();

        directory = mkdtempSync(join(tmpdir(), "lunora-queue-"));

        const path = join(directory, "queue.sqlite3");
        const fragile = defineQueue({ handler: () => undefined, maxBatchTimeout: 0, maxRetries: 5 });
        const now = Date.now();

        // A consumer that claims the batch and never settles it — the shape of a
        // process that died holding the message. `onBatch` never resolves, so
        // this host's `poll` never reaches its settle transaction.
        const dying = new Database(path);
        const dyingHost = createNodeQueueHost(dying, {
            now: () => now,
            onBatch: async () => {
                // Never settles — the batch stays claimed for its visibility window.
                await new Promise<void>(() => {});
            },
            queues: { fragile },
            visibilityTimeoutMs: 10_000,
        });

        await dyingHost.bindings.fragile.send("survive me");

        // Deliberately not awaited: it never settles.
        dyingHost.poll(now).catch(() => undefined);

        const survivor = new Database(path);
        const attempts: number[] = [];
        const survivorHost = createNodeQueueHost(survivor, {
            now: () => now,
            onBatch: (batch) => {
                attempts.push(batch.messages[0]?.attempts ?? -1);
            },
            queues: { fragile },
            visibilityTimeoutMs: 10_000,
        });

        // Still invisible: a redelivery inside the window would mean two
        // consumers holding one message.
        await expect(survivorHost.poll(now + 9999)).resolves.toBe(0);

        // Past the window it comes back, counted as a second delivery — the
        // guarantee the visibility timeout exists for.
        await expect(survivorHost.poll(now + 10_000)).resolves.toBe(1);
        expect(attempts).toStrictEqual([2]);

        dying.close();
        survivor.close();
    });

    it("counts maxRetries as retries after the first delivery", async () => {
        expect.hasAssertions();

        const once = defineQueue({ handler: () => undefined, maxBatchTimeout: 0, maxRetries: 1 });
        let deliveries = 0;
        const host = createNodeQueueHost(freshDatabase(), {
            onBatch: (batch) => {
                deliveries += 1;
                batch.retryAll();
            },
            queues: { once },
        });

        const now = Date.now();

        await host.bindings.once.send("try twice");

        await host.poll(now);
        await host.poll(now + 1);
        await host.poll(now + 2);

        // maxRetries 1 = one initial delivery plus one retry. At `>=` this was
        // a single delivery and the retry never happened at all.
        expect(deliveries).toBe(2);
        expect(host.deadLetters.list("once")).toHaveLength(1);
    });

    it("refuses a dead-letter queue that loops or that nothing declares", () => {
        expect.assertions(2);

        const loops = defineQueue({ deadLetterQueue: "loops", handler: () => undefined });
        const nowhere = defineQueue({ deadLetterQueue: "not-declared", handler: () => undefined });

        // Self-reference re-enqueues with `attempts` reset, so it redelivers forever.
        expect(() => createNodeQueueHost(freshDatabase(), { onBatch: () => undefined, queues: { loops } })).toThrow(/its own deadLetterQueue/);

        // An undeclared target writes a row nothing polls and nothing reaps.
        expect(() => createNodeQueueHost(freshDatabase(), { onBatch: () => undefined, queues: { nowhere } })).toThrow(/no declared queue provides/);
    });

    it("rounds a fractional delay up, so a message is never delivered before its delay", async () => {
        expect.hasAssertions();

        const typed = defineQueue({ handler: () => undefined, maxBatchTimeout: 0 });
        const now = Date.now();
        const host = createNodeQueueHost(freshDatabase(), { now: () => now, onBatch: () => undefined, queues: { typed } });

        await host.bindings.typed.send("soon", { delaySeconds: 1.5 });

        // 1.5 s is due at 2 s, not at the 1 s a floor would make it.
        await expect(host.poll(now + 1999)).resolves.toBe(0);
        await expect(host.poll(now + 2000)).resolves.toBe(1);
    });

    it("clamps a delay beyond the 24-hour ceiling and rejects a mistyped body", async () => {
        expect.hasAssertions();

        const typed = defineQueue({ handler: () => undefined, maxBatchTimeout: 0 });
        const now = Date.now();
        const host = createNodeQueueHost(freshDatabase(), { now: () => now, onBatch: () => undefined, queues: { typed } });

        await host.bindings.typed.send("far future", { delaySeconds: 999_999 });

        // Clamped to 86400s, not held for 999999s.
        await expect(host.poll(now + 86_399_000)).resolves.toBe(0);
        await expect(host.poll(now + 86_400_000)).resolves.toBe(1);

        await expect(host.bindings.typed.send(42, { contentType: "text" })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
        await expect(host.bindings.typed.send("not bytes", { contentType: "bytes" })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    });

    it("round-trips every content type", async () => {
        expect.hasAssertions();

        const typed = defineQueue({ handler: () => undefined, maxBatchTimeout: 0 });
        const bodies: unknown[] = [];
        const host = createNodeQueueHost(freshDatabase(), {
            onBatch: (batch) => {
                for (const message of batch.messages) {
                    bodies.push(message.body);
                }
            },
            queues: { typed },
        });

        await host.bindings.typed.sendBatch([
            { body: { nested: [1, 2] }, contentType: "json" },
            { body: "plain", contentType: "text" },
            { body: new TextEncoder().encode("raw").buffer, contentType: "bytes" },
            // `v8` is the only one that survives a Map — that is the reason it exists.
            { body: new Map([["k", 1]]), contentType: "v8" },
        ]);

        await host.poll();

        expect(bodies[0]).toStrictEqual({ nested: [1, 2] });
        expect(bodies[1]).toBe("plain");
        expect(Buffer.from(bodies[2] as ArrayBuffer).toString("utf8")).toBe("raw");
        expect(bodies[3]).toStrictEqual(new Map([["k", 1]]));
    });

    it("survives a restart and never consumes a pull queue", async () => {
        expect.hasAssertions();

        directory = mkdtempSync(join(tmpdir(), "lunora-queue-"));

        const path = join(directory, "queue.sqlite3");
        const jobs = defineQueue({ handler: () => undefined, maxBatchTimeout: 0 });
        const external = defineQueue({ maxBatchTimeout: 0, mode: "pull" });

        const first = new Database(path);
        const producer = createNodeQueueHost(first, { onBatch: () => undefined, queues: { external, jobs } });

        await producer.bindings.jobs.send("persisted");
        await producer.bindings.external.send("polled elsewhere");
        first.close();

        // A second host over the same file — the message is still there.
        const second = new Database(path);
        const bodies: unknown[] = [];
        const consumer = createNodeQueueHost(second, {
            onBatch: (batch) => {
                for (const message of batch.messages) {
                    bodies.push(message.body);
                }
            },
            queues: { external, jobs },
        });

        await expect(consumer.poll()).resolves.toBe(1);
        // Only the push queue was consumed; the pull queue's message is untouched.
        expect(bodies).toStrictEqual(["persisted"]);

        second.close();
    });

    it("refuses a message or a batch over Cloudflare's byte ceilings", async () => {
        expect.hasAssertions();

        const jobs = defineQueue<{ blob: string }>({ handler: () => undefined, maxBatchTimeout: 0 });
        const host = createNodeQueueHost(freshDatabase(), { onBatch: () => undefined, queues: { jobs } });

        // `@lunora/queue`'s producer leaves both caps to the platform rather than
        // serializing every body a second time to measure them. Left unchecked
        // here, a producer works all through development and fails on its first
        // deploy — which is the divergence the emulated rating exists to rule out.
        await expect(host.bindings.jobs.send({ blob: "z".repeat(300_000) })).rejects.toThrow(/over the Cloudflare Queues ceiling of 131072/u);

        // Ten messages each under the per-message cap, whose batch is not.
        await expect(
            host.bindings.jobs.sendBatch(
                Array.from({ length: 10 }, () => {
                    return { body: { blob: "z".repeat(40_000) } };
                }),
            ),
        ).rejects.toThrow(/over the Cloudflare Queues ceiling of 262144/u);

        // Nothing was written by either — the batch is one transaction, and the
        // single send never reached the insert.
        await expect(host.poll()).resolves.toBe(0);

        // A body that fits still goes through, so the guard is a ceiling and not
        // a wall.
        await host.bindings.jobs.send({ blob: "z".repeat(1000) });

        await expect(host.poll()).resolves.toBe(1);
    });

    it("leaves a rejected construction's queue names free for a corrected retry on the same connection", () => {
        expect.assertions(2);

        const database = freshDatabase();
        // Dead-letters to a queue nothing declares: refused at construction.
        const broken = defineQueue({ deadLetterQueue: "jobs-dlq", handler: () => undefined });

        expect(() => createNodeQueueHost(database, { onBatch: () => undefined, queues: { jobs: broken } })).toThrow(/jobs-dlq/u);

        // The same names, now with the dead-letter queue declared: nothing from the failed attempt holds them.
        const fixed = defineQueue({ deadLetterQueue: "jobs-dlq", handler: () => undefined });
        const deadLetters = defineQueue({ handler: () => undefined, name: "jobs-dlq" });

        expect(() => createNodeQueueHost(database, { onBatch: () => undefined, queues: { deadLetters, jobs: fixed } })).not.toThrow();
    });
});
