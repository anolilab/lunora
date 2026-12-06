import type { StandardSchemaV1 } from "@standard-schema/spec";
import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";

import { createQueueContext } from "../src/create-queue-context";
import { createQueues } from "../src/create-queues";
import { defineQueue } from "../src/define-queue";
import type { CapturedQueueMessage, QueueRegistry } from "../src/dispatch";
import { dispatchQueueBatch } from "../src/dispatch";
import { dispatchForwardedQueueBatch } from "../src/forward";
import { sealRequeue } from "../src/requeue-envelope";
import { createTopicContext, defineSubscription, defineTopic } from "../src/topics";
import type { MessageBatchLike, MessageLike, QueueBindingLike } from "../src/types";

/** A schema accepting `{ to: string }`; `transform` turns `to` into `{ address }`. */
const recipient = (options: { async?: boolean; throws?: boolean } = {}): StandardSchemaV1<{ to: string }, { address: string }> => {
    return {
        "~standard": {
            validate: (value: unknown) => {
                if (options.throws === true) {
                    throw new Error("validator exploded");
                }

                const result: StandardSchemaV1.Result<{ address: string }> =
                    typeof value === "object" && value !== null && typeof (value as { to?: unknown }).to === "string"
                        ? { value: { address: (value as { to: string }).to } }
                        : { issues: [{ message: "expected a recipient", path: ["to"] }] };

                return options.async === true ? Promise.resolve(result) : result;
            },
            vendor: "test",
            version: 1,
        },
    };
};

const fakeBinding = (): QueueBindingLike => {
    return {
        send: vi.fn<QueueBindingLike["send"]>(async () => {}),
        sendBatch: vi.fn<QueueBindingLike["sendBatch"]>(async () => {}),
    };
};

const message = (body: unknown, id = "m1"): MessageLike & { acked: boolean; retried: boolean } => {
    const m = {
        ack: vi.fn<() => void>(() => {
            m.acked = true;
        }),
        acked: false,
        attempts: 1,
        body,
        id,
        retried: false,
        retry: vi.fn<() => void>(() => {
            m.retried = true;
        }),
        timestamp: new Date(0),
    };

    return m;
};

const batchOf = (queue: string, messages: MessageLike[]): MessageBatchLike => {
    return { ackAll: vi.fn<() => void>(), messages, queue, retryAll: vi.fn<() => void>() };
};

describe("defineQueue schema", () => {
    it("rejects a schema that is not a Standard Schema", () => {
        expect.assertions(2);

        expect(() => defineQueue({ handler: () => {}, schema: {} as never })).toThrow(/Standard Schema/u);
        expect(() => defineTopic({ schema: {} as never })).toThrow(/Standard Schema/u);
    });
});

describe("producer-side validation", () => {
    it("send rejects a body that fails the schema and never reaches the binding", async () => {
        expect.assertions(3);

        const binding = fakeBinding();
        const queues = createQueues({ bindings: { jobs: binding }, schemas: { jobs: async () => recipient() } });

        await expect(queues.jobs.send({ to: 1 })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
        await expect(queues.jobs.send({ to: 1 })).rejects.toThrow(/to: expected a recipient/u);
        expect(binding.send).not.toHaveBeenCalled();
    });

    it("send passes the body as given, not the schema's transformed output", async () => {
        expect.assertions(1);

        const binding = fakeBinding();
        const queues = createQueues({ bindings: { jobs: binding }, schemas: { jobs: async () => recipient({ async: true }) } });

        await queues.jobs.send({ to: "a@b.c" });

        expect(binding.send).toHaveBeenCalledWith({ to: "a@b.c" }, undefined);
    });

    it("sendBatch checks every body before sending any, naming the failing index", async () => {
        expect.assertions(2);

        const binding = fakeBinding();
        const queues = createQueues({ bindings: { jobs: binding }, schemas: { jobs: async () => recipient() } });

        await expect(queues.jobs.sendBatch([{ body: { to: "ok" } }, { body: { to: 2 } }])).rejects.toThrow(/message 1/u);
        expect(binding.sendBatch).not.toHaveBeenCalled();
    });

    it("a queue without a loader sends unchecked", async () => {
        expect.assertions(1);

        const binding = fakeBinding();
        const queues = createQueueContext({ QUEUE_JOBS: binding }, [{ binding: "QUEUE_JOBS", exportName: "jobs", name: "jobs" }]);

        await queues.jobs.send({ anything: true });

        expect(binding.send).toHaveBeenCalledTimes(1);
    });

    it("createQueueContext hands a spec's loader to the producer", async () => {
        expect.assertions(2);

        const binding = fakeBinding();
        const queues = createQueueContext({ QUEUE_JOBS: binding }, [
            { binding: "QUEUE_JOBS", exportName: "jobs", loadSchema: async () => recipient(), name: "jobs" },
        ]);

        await expect(queues.jobs.send({ to: 1 })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
        expect(binding.send).not.toHaveBeenCalled();
    });

    it("calls the binding synchronously when a queue declares no schema", () => {
        expect.assertions(1);

        const binding = fakeBinding();
        const queues = createQueues({ bindings: { jobs: binding } });
        const body = { id: 0 };

        queues.jobs.send(body).catch(() => {});

        expect(binding.send).toHaveBeenCalledTimes(1);
    });

    it("does not read an inherited Object member as a schema loader", async () => {
        expect.assertions(2);

        const binding = fakeBinding();
        const queues = createQueues({ bindings: { toString: binding }, schemas: {} });

        await queues.toString.send({ to: 1 });

        expect(binding.send).toHaveBeenCalledTimes(1);
        expect(binding.send).toHaveBeenCalledWith({ to: 1 }, undefined);
    });

    it("reports a validator that throws as an internal error, not a bad body", async () => {
        expect.assertions(1);

        const queues = createQueues({ bindings: { jobs: fakeBinding() }, schemas: { jobs: async () => recipient({ throws: true }) } });

        await expect(queues.jobs.send({ to: "a" })).rejects.toMatchObject({ code: "INTERNAL" });
    });

    it("topic publish and publishBatch check the topic's schema and send to no subscription on failure", async () => {
        expect.assertions(4);

        const first = fakeBinding();
        const second = fakeBinding();
        const topics = createTopicContext({ QUEUE_A: first, QUEUE_B: second }, [
            {
                exportName: "signups",
                loadSchema: async () => recipient(),
                subscriptions: [
                    { binding: "QUEUE_A", exportName: "a" },
                    { binding: "QUEUE_B", exportName: "b" },
                ],
            },
        ]);

        await expect(topics.signups.publish({ to: 1 })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
        await expect(topics.signups.publishBatch([{ body: { to: "ok" } }, { body: {} }])).rejects.toThrow(/message 1/u);
        expect(first.send).not.toHaveBeenCalled();
        expect(second.sendBatch).not.toHaveBeenCalled();
    });
});

describe("consumer-side validation", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    const registryFor = (definition: QueueRegistry[string]["definition"]): QueueRegistry => {
        return { q: { definition, exportName: "q" } };
    };

    it("hands the handler the schema's output and keeps the raw body for capture", async () => {
        expect.assertions(2);

        const seen: unknown[] = [];
        const q = defineQueue({
            handler: (_context, batch) => {
                for (const m of batch.messages) {
                    seen.push(m.body);
                }
            },
            schema: recipient({ async: true }),
        });
        const records: CapturedQueueMessage[] = [];

        await dispatchQueueBatch(batchOf("q", [message({ to: "a@b.c" })]), registryFor(q), {
            capture: (captured) => {
                records.push(...captured);
            },
            env: {},
        });

        expect(seen).toStrictEqual([{ address: "a@b.c" }]);
        expect(records[0]?.body).toStrictEqual({ to: "a@b.c" });
    });

    it("acks and logs a body that fails, keeps it from the handler, and still runs the rest of the batch", async () => {
        expect.assertions(7);

        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        const seen: unknown[] = [];
        const q = defineQueue({
            handler: (_context, batch) => {
                for (const m of batch.messages) {
                    seen.push(m.body);
                    m.ack();
                }
            },
            schema: recipient(),
        });
        const bad = message({ to: 5, secret: "hunter2" }, "bad");
        const good = message({ to: "a@b.c" }, "good");
        const records: CapturedQueueMessage[] = [];

        await dispatchQueueBatch(batchOf("q", [bad, good]), registryFor(q), {
            capture: (captured) => {
                records.push(...captured);
            },
            env: {},
        });

        expect(seen).toStrictEqual([{ address: "a@b.c" }]);
        expect(bad.acked).toBe(true);
        expect(bad.retried).toBe(false);
        expect(error.mock.calls.map(([line]) => String(line)).join("\n")).toMatch(/message bad dropped.*1 schema issue/u);
        // The log names the issue, never the body.
        expect(error.mock.calls.map(([line]) => String(line)).join("\n")).not.toMatch(/hunter2/u);
        expect(records.find((record) => record.messageId === "bad")).toMatchObject({ deadLettered: false, outcome: "error" });
        expect(records.find((record) => record.messageId === "good")).toMatchObject({ outcome: "ack" });
    });

    it("skips the handler when every message is rejected", async () => {
        expect.assertions(3);

        vi.spyOn(console, "error").mockImplementation(() => {});

        const handler = vi.fn<() => void>();
        const q = defineQueue({ handler, schema: recipient() });
        const a = message(1, "a");
        const b = message(2, "b");

        await dispatchQueueBatch(batchOf("q", [a, b]), registryFor(q), { env: {} });

        expect(handler).not.toHaveBeenCalled();
        expect(a.acked).toBe(true);
        expect(b.acked).toBe(true);
    });

    it("does not lose a rejected message's ack to the handler's retryAll", async () => {
        expect.assertions(3);

        vi.spyOn(console, "error").mockImplementation(() => {});

        const q = defineQueue({
            handler: (_context, batch) => {
                batch.retryAll();
            },
            schema: recipient(),
        });
        const bad = message({ to: 5 }, "bad");
        const good = message({ to: "a" }, "good");
        const batch = batchOf("q", [bad, good]);

        await dispatchQueueBatch(batch, registryFor(q), { env: {} });

        expect(batch.retryAll).not.toHaveBeenCalled();
        expect(bad.retried).toBe(false);
        expect(good.retried).toBe(true);
    });

    it("keeps the rejected message's ack through the forwarded path's retryAll", async () => {
        expect.assertions(1);

        vi.spyOn(console, "error").mockImplementation(() => {});

        const q = defineQueue({
            handler: (_context, batch) => {
                batch.retryAll();
            },
            schema: recipient(),
        });
        const result = await dispatchForwardedQueueBatch(
            {
                messages: [
                    { body: { to: 5 }, id: "bad" },
                    { body: { to: "a" }, id: "good" },
                ],
                queue: "q",
            },
            registryFor(q),
            { env: {} },
        );

        expect(result.retry).toStrictEqual(["good"]);
    });

    it("retries, rather than drops, a message whose validator throws", async () => {
        expect.assertions(3);

        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        const handler = vi.fn<() => void>();
        const q = defineQueue({ handler, schema: recipient({ throws: true }) });
        const m = message({ to: "a" });

        await dispatchQueueBatch(batchOf("q", [m]), registryFor(q), { env: {} });

        expect(m.retried).toBe(true);
        expect(m.acked).toBe(false);
        expect(error).toHaveBeenCalledWith(expect.stringMatching(/will be retried.*validate threw/u));
    });

    it("keeps validator messages and thrown text out of the log and the capture record", async () => {
        expect.assertions(3);

        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        const quoting = (throws: boolean): StandardSchemaV1 => {
            return {
                "~standard": {
                    validate: (value: unknown) => {
                        const text = `bad token ${(value as { token: string }).token}`;

                        if (throws) {
                            throw new Error(text);
                        }

                        return { issues: [{ message: text, path: [(value as { token: string }).token] }] };
                    },
                    vendor: "test",
                    version: 1,
                },
            };
        };
        const records: CapturedQueueMessage[] = [];

        for (const throws of [false, true]) {
            // eslint-disable-next-line no-await-in-loop -- two sequential dispatches
            await dispatchQueueBatch(batchOf("q", [message({ token: "s3cret" })]), registryFor(defineQueue({ handler: () => {}, schema: quoting(throws) })), {
                capture: (captured) => {
                    records.push(...captured);
                },
                env: {},
            });
        }

        expect(error.mock.calls.map(([line]) => String(line)).join("\n")).not.toMatch(/s3cret/u);
        expect(records.map((record) => record.error).join("\n")).not.toMatch(/s3cret/u);
        expect(records).toHaveLength(2);
    });

    it("records a throwing validator as a retry, dead-lettered once retries run out", async () => {
        expect.assertions(2);

        vi.spyOn(console, "error").mockImplementation(() => {});

        const q = defineQueue({ deadLetterQueue: "dlq", handler: () => {}, maxRetries: 2, schema: recipient({ throws: true }) });
        const early = message({ to: "a" }, "early");
        const last = message({ to: "a" }, "last");

        (last as { attempts: number }).attempts = 3;

        const records: CapturedQueueMessage[] = [];

        await dispatchQueueBatch(batchOf("q", [early, last]), registryFor(q), {
            capture: (captured) => {
                records.push(...captured);
            },
            env: {},
        });

        expect(records.find((record) => record.messageId === "early")).toMatchObject({ deadLettered: false, outcome: "retry" });
        expect(records.find((record) => record.messageId === "last")).toMatchObject({ deadLettered: true, outcome: "retry" });
    });

    it("checks a requeued copy against the schema on its original body", async () => {
        expect.assertions(2);

        const secret = "admin-token";
        const seen: unknown[] = [];
        const q = defineQueue({
            handler: (_context, batch) => {
                for (const m of batch.messages) {
                    seen.push([m.id, m.body]);
                }
            },
            schema: recipient(),
        });
        const copy = message(await sealRequeue(secret, "orig", { to: "a@b.c" }), "fresh");

        await dispatchQueueBatch(batchOf("q", [copy]), registryFor(q), { env: { LUNORA_ADMIN_TOKEN: secret } });

        expect(seen).toStrictEqual([["orig", { address: "a@b.c" }]]);
        expect(copy.acked).toBe(false);
    });

    it("a subscription is held to its topic's schema", async () => {
        expect.assertions(3);

        vi.spyOn(console, "error").mockImplementation(() => {});

        const seen: unknown[] = [];
        const signups = defineTopic({ schema: recipient() });
        const welcome = defineSubscription(signups, {
            handler: (_context, batch) => {
                for (const m of batch.messages) {
                    seen.push(m.body);
                }
            },
        });
        const bad = message({ to: 9 }, "bad");
        const good = message({ to: "a" }, "good");

        await dispatchQueueBatch(batchOf("q", [bad, good]), registryFor(welcome), { env: {} });

        expect(seen).toStrictEqual([{ address: "a" }]);
        expect(bad.acked).toBe(true);
        expect(good.acked).toBe(false);
    });

    it("a queue without a schema still hands the body through untouched", async () => {
        expect.assertions(1);

        const seen: unknown[] = [];
        const q = defineQueue({
            handler: (_context, batch) => {
                for (const m of batch.messages) {
                    seen.push(m.body);
                }
            },
        });

        await dispatchQueueBatch(batchOf("q", [message({ whatever: 1 })]), registryFor(q), { env: {} });

        expect(seen).toStrictEqual([{ whatever: 1 }]);
    });
});

describe("schema typing", () => {
    it("types the producer from the schema's input and the handler from its output", () => {
        expect.assertions(1);

        const q = defineQueue({
            handler: (_context, batch) => {
                expectTypeOf(batch.messages[0]?.body).toEqualTypeOf<{ address: string } | undefined>();
            },
            schema: recipient(),
        });

        expectTypeOf(q.__lunoraBody).toEqualTypeOf<{ to: string } | undefined>();

        expect(q.schema).toBeDefined();
    });
});
