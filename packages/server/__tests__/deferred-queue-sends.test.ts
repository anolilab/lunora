/** `withDeferredQueueSends`: a queue send made in a transaction leaves with its commit, and only then. */
import { beforeEach, describe, expect, it } from "vitest";

import { beginDeferredSchedules, withDeferredQueueSends, withDeferredSchedules } from "../src/index";

interface Sent {
    binding: string;
    body?: unknown;
    messages?: unknown[];
    options?: unknown;
}

let sent: Sent[];
let recorded: Map<string, { args: unknown; options: unknown; target: unknown }>;

interface Binding {
    send: (body: unknown, options?: { contentType?: string; delaySeconds?: number }) => Promise<unknown>;
    sendBatch: (messages: Iterable<unknown>, options?: { delaySeconds?: number }) => Promise<unknown>;
}

const bindingFor = (binding: string): Binding => {
    return {
        send: (body: unknown, options?: unknown) => {
            sent.push({ binding, body, options });

            return Promise.resolve();
        },
        sendBatch: (messages: Iterable<unknown>, options?: unknown) => {
            sent.push({ binding, messages: [...messages], options });

            return Promise.resolve();
        },
    };
};

const build = (): { context: { scheduler: unknown }; env: Record<string, unknown>; jobs: Binding } => {
    const scheduler = withDeferredSchedules(
        { runAfter: () => Promise.resolve("job"), runAt: () => Promise.resolve("job") },
        {
            admit: () => undefined,
            forget: (id) => {
                recorded.delete(id);
            },
            record: (id, envelope) => {
                recorded.set(id, envelope);

                return undefined;
            },
            wake: () => {},
        },
    );
    const env = withDeferredQueueSends({ QUEUE_A: bindingFor("QUEUE_A"), QUEUE_B: bindingFor("QUEUE_B"), SECRET: "text" }, scheduler);

    return { context: { scheduler }, env, jobs: env["QUEUE_A"] as Binding };
};

describe("withDeferredQueueSends", () => {
    beforeEach(() => {
        sent = [];
        recorded = new Map();
    });

    it("sends at once when no transaction is open", async () => {
        expect.assertions(1);

        const { jobs } = build();

        await jobs.send({ n: 1 }, { delaySeconds: 5 });

        expect(sent).toStrictEqual([{ binding: "QUEUE_A", body: { n: 1 }, options: { delaySeconds: 5 } }]);
    });

    it("holds a send until the commit, in custody meanwhile", async () => {
        expect.assertions(4);

        const { context, jobs } = build();
        const settle = beginDeferredSchedules(context);

        await jobs.send({ n: 1 }, { delaySeconds: 5 });

        expect(sent).toStrictEqual([]);
        expect([...recorded.values()]).toMatchObject([{ options: { delaySeconds: 5 }, target: "QUEUE_A" }]);

        await settle(true);

        expect(sent).toStrictEqual([{ binding: "QUEUE_A", body: { n: 1 }, options: { delaySeconds: 5 } }]);
        expect(recorded.size).toBe(0);
    });

    it("drops the send when the transaction rolls back", async () => {
        expect.assertions(2);

        const { context, jobs } = build();
        const settle = beginDeferredSchedules(context);

        await jobs.send({ n: 1 });
        await settle(false);

        expect(sent).toStrictEqual([]);
        expect(recorded.size).toBe(0);
    });

    it("sends the body as it was when `send` was called", async () => {
        expect.assertions(1);

        const { context, jobs } = build();
        const settle = beginDeferredSchedules(context);
        const body = { at: new Date(0), n: 1 };

        await jobs.send(body);
        body.n = 2;
        await settle(true);

        expect(sent[0]?.body).toStrictEqual({ at: "1970-01-01T00:00:00.000Z", n: 1 });
    });

    it("holds a batch as one call, and keeps what a v8 body can carry", async () => {
        expect.assertions(1);

        const { context, jobs } = build();
        const settle = beginDeferredSchedules(context);

        await jobs.sendBatch(
            [
                { body: new Map([["a", 1n]]), contentType: "v8" },
                { body: { n: 2 }, delaySeconds: 9 },
            ],
            { delaySeconds: 3 },
        );
        await settle(true);

        expect(sent).toStrictEqual([
            {
                binding: "QUEUE_A",
                messages: [
                    { body: new Map([["a", 1n]]), contentType: "v8" },
                    { body: { n: 2 }, delaySeconds: 9 },
                ],
                options: { delaySeconds: 3 },
            },
        ]);
    });

    it("holds the sends of every queue, in the order they were made", async () => {
        expect.assertions(2);

        const { context, env, jobs } = build();
        const settle = beginDeferredSchedules(context);

        await jobs.send(1);
        await (env["QUEUE_B"] as Binding).send(2);
        await jobs.send(3);

        expect([...recorded.values()].map((envelope) => envelope.target)).toStrictEqual(["QUEUE_A", "QUEUE_B", "QUEUE_A"]);

        await settle(true);

        expect(sent.map((message) => message.body)).toStrictEqual([1, 2, 3]);
    });

    it.each([
        ["a message over 128 KB", { text: "x".repeat(128_000) }, undefined],
        ["a body JSON cannot carry", { n: 1n }, undefined],
        ["a text body that is not a string", { n: 1 }, "text" as const],
        ["a v8 body the wire cannot carry", new WeakMap(), "v8" as const],
    ])("refuses %s inside the transaction, where it can still roll back", async (_label, body, contentType) => {
        expect.assertions(2);

        const { context, jobs } = build();
        const settle = beginDeferredSchedules(context);

        await expect(jobs.send(body, contentType === undefined ? undefined : { contentType })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

        await settle(true);

        expect(sent).toStrictEqual([]);
    });

    it("hands back anything that is not a queue binding as it is", () => {
        expect.assertions(2);

        const { env } = build();

        expect(env["SECRET"]).toBe("text");
        expect(env["MISSING"]).toBeUndefined();
    });
});
