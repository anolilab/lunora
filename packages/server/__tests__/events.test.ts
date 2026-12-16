import { LunoraError } from "@lunora/errors";
import { encodeWire } from "@lunora/wire";
import { describe, expect, expectTypeOf, it } from "vitest";

import type { ActionCtx, EventEmitter } from "../src/index";
import { createEvents, defineEvents, defineListener, v } from "../src/index";

const events = defineEvents({
    orderPlaced: v.object({ orderId: v.string(), total: v.number() }),
    userSignedUp: v.object({ name: v.string() }),
});

/** A chain of `levels` objects, each holding the next, ending in a string. */
const nest = (levels: number): unknown => (levels === 0 ? "leaf" : { next: nest(levels - 1) });

/** Records what an emit hands the scheduler. */
const recordingScheduler = (): {
    calls: [number, string, Record<string, unknown>][];
    runAfter: (delay: number, target: string, args: Record<string, unknown>) => Promise<string>;
} => {
    const calls: [number, string, Record<string, unknown>][] = [];

    return {
        calls,
        runAfter: async (delay, target, args) => {
            calls.push([delay, target, args]);

            return `job-${String(calls.length)}`;
        },
    };
};

describe(defineEvents, () => {
    it("names each event after its key", () => {
        expect.assertions(2);

        expect(events.userSignedUp.name).toBe("userSignedUp");
        expect(events.orderPlaced.isLunoraEvent).toBe(true);
    });

    it("declares an event named __proto__ as its own entry", async () => {
        expect.assertions(2);

        const scheduler = recordingScheduler();
        const proto = defineEvents({ ["__proto__"]: v.string() });

        expect(Object.hasOwn(proto, "__proto__")).toBe(true);

        await createEvents(proto, Object.fromEntries([["__proto__", ["audit:record"]]]), scheduler).emit("__proto__", "x");

        expect(scheduler.calls).toStrictEqual([[0, "audit:record", { payload: "x" }]]);
    });

    it("names an event declared with a numeric key by its string form", async () => {
        expect.assertions(1);

        const scheduler = recordingScheduler();
        const statuses = defineEvents({ 404: v.string() });
        const listener = defineListener(statuses[404], { handler: () => undefined });
        const emitter = createEvents(statuses, { 404: ["audit:record"] }, scheduler);

        expectTypeOf(listener.listener.event).toEqualTypeOf<"404">();
        // @ts-expect-error -- the payload must be a string
        expectTypeOf(emitter.emit).toBeCallableWith("404", 1);

        await emitter.emit("404", "/missing");

        expect(scheduler.calls).toStrictEqual([[0, "audit:record", { payload: "/missing" }]]);
    });

    it("refuses a payload that is not a validator", () => {
        expect.assertions(1);

        expect(() => defineEvents({ broken: { name: "x" } as never })).toThrow('the payload of "broken" must be a validator');
    });
});

describe(createEvents, () => {
    it("schedules one immediate job per listener, in order, carrying the payload", async () => {
        expect.assertions(1);

        const scheduler = recordingScheduler();
        const emitter = createEvents(events, { userSignedUp: ["welcome:send", "audit:record"] }, scheduler);

        await emitter.emit("userSignedUp", { name: "Ada" });

        expect(scheduler.calls).toStrictEqual([
            [0, "welcome:send", { payload: { name: "Ada" } }],
            [0, "audit:record", { payload: { name: "Ada" } }],
        ]);
    });

    it("schedules a payload with a v.sensitive field as a sensitive job, and others as plain ones", async () => {
        expect.assertions(1);

        const options: unknown[] = [];
        const scheduler = {
            runAfter: async (_delay: number, _target: string, _args: Record<string, unknown>, given?: { sensitive?: boolean }): Promise<string> => {
                options.push(given);

                return "job";
            },
        };
        const marked = defineEvents({
            passwordReset: v.object({ token: v.sensitive(v.string()) }),
            userSignedUp: v.object({ name: v.string() }),
        });
        const emitter = createEvents(marked, { passwordReset: ["mail:reset"], userSignedUp: ["welcome:send"] }, scheduler);

        await emitter.emit("passwordReset", { token: "t0ken" });
        await emitter.emit("userSignedUp", { name: "Ada" });

        expect(options).toStrictEqual([{ sensitive: true }, undefined]);
    });

    it("schedules each listener on the emitting ctx's shard", async () => {
        expect.assertions(1);

        const options: unknown[] = [];
        const scheduler = {
            runAfter: async (
                _delay: number,
                _target: string,
                _args: Record<string, unknown>,
                given?: { sensitive?: boolean; shardKey?: string },
            ): Promise<string> => {
                options.push(given);

                return "job";
            },
        };
        const marked = defineEvents({
            passwordReset: v.object({ token: v.sensitive(v.string()) }),
            userSignedUp: v.object({ name: v.string() }),
        });
        const emitter = createEvents(marked, { passwordReset: ["mail:reset"], userSignedUp: ["welcome:send"] }, scheduler, "org_1");

        await emitter.emit("passwordReset", { token: "t0ken" });
        await emitter.emit("userSignedUp", { name: "Ada" });

        expect(options).toStrictEqual([{ sensitive: true, shardKey: "org_1" }, { shardKey: "org_1" }]);
    });

    it("refuses a listener map keyed by a name the catalog does not declare", async () => {
        expect.assertions(1);

        const scheduler = recordingScheduler();
        // @ts-expect-error -- misspelt on purpose: no emit reads "userSignedup", so its listener would never run
        const emitter = createEvents(events, { userSignedup: ["welcome:send"] }, scheduler);

        await emitter.emit("userSignedUp", { name: "Ada" });

        expect(scheduler.calls).toStrictEqual([]);
    });

    it("validates the payload before scheduling anything", async () => {
        expect.assertions(2);

        const scheduler = recordingScheduler();
        const emitter = createEvents(events, { orderPlaced: ["billing:charge"] }, scheduler);

        await expect(emitter.emit("orderPlaced", { orderId: "o1", total: "12" as unknown as number })).rejects.toThrow(/total/u);
        expect(scheduler.calls).toStrictEqual([]);
    });

    it("refuses an event the catalog does not declare", async () => {
        expect.assertions(2);

        const emitter = createEvents(events, {}, recordingScheduler());
        // @ts-expect-error -- undeclared on purpose: an untyped caller reaches the runtime refusal
        const failure = emitter.emit("userDeleted", {}).catch((error: unknown) => error);

        await expect(failure).resolves.toBeInstanceOf(LunoraError);
        await expect(failure).resolves.toMatchObject({ code: "INVALID_INPUT" });
    });

    it("accepts a declared event that has no listeners", async () => {
        expect.assertions(1);

        const scheduler = recordingScheduler();

        await createEvents(events, {}, scheduler).emit("userSignedUp", { name: "Ada" });

        expect(scheduler.calls).toStrictEqual([]);
    });

    it("rejects an unknown event name or a wrong payload at the type level", () => {
        expect.assertions(0);

        const emitter = {} as EventEmitter<typeof events>;

        expectTypeOf(emitter.emit).toBeCallableWith("userSignedUp", { name: "Ada" });
        // @ts-expect-error -- not a declared event
        expectTypeOf(emitter.emit).toBeCallableWith("userDeleted", { name: "Ada" });
        // @ts-expect-error -- `name` must be a string
        expectTypeOf(emitter.emit).toBeCallableWith("userSignedUp", { name: 1 });
    });

    it("types the emitter it builds by the catalog it is given", () => {
        expect.assertions(0);

        const emitter = createEvents(events, {}, recordingScheduler());

        expectTypeOf(emitter.emit).toBeCallableWith("userSignedUp", { name: "Ada" });
        // @ts-expect-error -- not a declared event
        expectTypeOf(emitter.emit).toBeCallableWith("userDeleted", { name: "Ada" });
        // @ts-expect-error -- `name` must be a string
        expectTypeOf(emitter.emit).toBeCallableWith("userSignedUp", { name: 1 });
    });

    it("rejects a union-typed name whose payload fits only one of its events", () => {
        expect.assertions(0);

        const emitter = {} as EventEmitter<typeof events>;
        const name = "userSignedUp" as "orderPlaced" | "userSignedUp";

        // @ts-expect-error -- the payload must fit whichever event `name` holds
        expectTypeOf(emitter.emit).toBeCallableWith(name, { name: "Ada" });
    });

    it("schedules the payload as it was at the emit, not as the caller changes it after", async () => {
        expect.assertions(1);

        const scheduler = recordingScheduler();
        const payload = { name: "Ada" };

        await createEvents(events, { userSignedUp: ["welcome:send"] }, scheduler).emit("userSignedUp", payload);
        payload.name = "Grace";

        expect(scheduler.calls).toStrictEqual([[0, "welcome:send", { payload: { name: "Ada" } }]]);
    });

    it("refuses, before scheduling anything, a payload a scheduled job cannot carry", async () => {
        expect.assertions(2);

        const scheduler = recordingScheduler();
        const loose = defineEvents({ anything: v.any() });
        const failure = createEvents(loose, { anything: ["audit:record"] }, scheduler)
            .emit("anything", { notify: () => undefined })
            .catch((error: unknown) => error);

        await expect(failure).resolves.toMatchObject({ code: "INVALID_INPUT" });
        expect(scheduler.calls).toStrictEqual([]);
    });

    it("copies a payload the way the scheduler's codec carries it", async () => {
        expect.assertions(3);

        const scheduler = recordingScheduler();
        const loose = defineEvents({ anything: v.any() });
        const failure = Object.assign(new Error("declined"), { code: "card_declined" });

        await createEvents(loose, { anything: ["audit:record"] }, scheduler).emit("anything", { failure, link: new URL("https://example.com/a") });

        const { payload } = scheduler.calls[0]?.[2] as { payload: { failure: Error & { code?: string }; link: unknown } };

        expect(payload.link).toBeInstanceOf(URL);
        expect(payload.failure).toBeInstanceOf(Error);
        expect(payload.failure.code).toBe("card_declined");
    });

    it("carries a LunoraError, whose name is an own enumerable field", async () => {
        expect.assertions(3);

        const scheduler = recordingScheduler();
        const loose = defineEvents({ anything: v.any() });

        await createEvents(loose, { anything: ["audit:record"] }, scheduler).emit("anything", { failure: new LunoraError("NOT_FOUND", "gone") });

        const { payload } = scheduler.calls[0]?.[2] as { payload: { failure: LunoraError } };

        expect(payload.failure.name).toBe("LunoraError");
        expect(payload.failure.message).toBe("gone");
        expect(payload.failure.code).toBe("NOT_FOUND");
    });

    it("refuses an Error whose fields hold a function the codec would drop", async () => {
        expect.assertions(2);

        const scheduler = recordingScheduler();
        const loose = defineEvents({ anything: v.any() });
        const failure = createEvents(loose, { anything: ["audit:record"] }, scheduler)
            .emit("anything", { failure: Object.assign(new Error("declined"), { retry: () => undefined }) })
            .catch((error: unknown) => error);

        await expect(failure).resolves.toMatchObject({ code: "INVALID_INPUT" });
        expect(scheduler.calls).toStrictEqual([]);
    });

    it("refuses a sparse array the scheduler's JSON request would fill with null", async () => {
        expect.assertions(2);

        const scheduler = recordingScheduler();
        const tags = defineEvents({ tagged: v.array(v.optional(v.string())) });
        const sparse: (string | undefined)[] = [];

        sparse[1] = "a";

        await expect(createEvents(tags, { tagged: ["audit:record"] }, scheduler).emit("tagged", sparse)).rejects.toThrow(
            /Expected string at \[0\], received null/u,
        );
        expect(scheduler.calls).toStrictEqual([]);
    });

    it("counts a sparse array's holes against the value limit before the JSON hop fills them", async () => {
        expect.assertions(2);

        const sparse: unknown[] = [];

        sparse.length = 200_000;

        const scheduler = recordingScheduler();
        const failure = createEvents(defineEvents({ anything: v.any() }), { anything: ["audit:record"] }, scheduler)
            .emit("anything", sparse)
            .catch((error: unknown) => error);

        await expect(failure).resolves.toMatchObject({ code: "INVALID_INPUT", message: expect.stringMatching(/more than 100000 values/u) as unknown });
        expect(scheduler.calls).toStrictEqual([]);
    });

    it("schedules the listeners of an event a factory catalog exposes under another key", async () => {
        expect.assertions(1);

        const scheduler = recordingScheduler();
        const renamed = { signup: events.userSignedUp };

        await createEvents(renamed, { userSignedUp: ["welcome:send"] }, scheduler).emit("signup", { name: "Ada" });

        expect(scheduler.calls).toStrictEqual([[0, "welcome:send", { payload: { name: "Ada" } }]]);
    });

    it("keeps the caller's object and the job's payload out of reach of a validator that edits its input", async () => {
        expect.assertions(2);

        // Accepts only a string count and normalises it to a number in place, as some third-party schemas do.
        const counting = v.from({
            "~standard": {
                validate: (value: unknown) => {
                    const record = value as { count: unknown };

                    if (typeof record.count !== "string") {
                        return { issues: [{ message: "count must be a string" }] };
                    }

                    record.count = Number(record.count);

                    return { value: record };
                },
                vendor: "test",
                version: 1,
            },
        });
        const scheduler = recordingScheduler();
        const payload = { count: "3" };

        await createEvents(defineEvents({ counted: counting }), { counted: ["audit:record"] }, scheduler).emit("counted", payload);

        expect(payload).toStrictEqual({ count: "3" });
        expect(scheduler.calls).toStrictEqual([[0, "audit:record", { payload: { count: "3" } }]]);
    });

    it("refuses a field holding undefined that the validator rejects, before the codec drops it", async () => {
        expect.assertions(2);

        // Rejects an own `note` key even when its value is undefined, as an exact-optional schema does.
        const exact = v.from({
            "~standard": {
                validate: (value: unknown) =>
                    Object.hasOwn(value as object, "note") && (value as { note?: unknown }).note === undefined
                        ? { issues: [{ message: "note must be a string when present" }] }
                        : { value },
                vendor: "test",
                version: 1,
            },
        });
        const scheduler = recordingScheduler();

        await expect(createEvents(defineEvents({ noted: exact }), { noted: ["audit:record"] }, scheduler).emit("noted", { note: undefined })).rejects.toThrow(
            /note must be a string when present/u,
        );
        expect(scheduler.calls).toStrictEqual([]);
    });

    it("refuses a payload whose getter throws a value that is not an Error", async () => {
        expect.assertions(2);

        const scheduler = recordingScheduler();
        const loose = defineEvents({ anything: v.any() });
        const payload = {
            get note(): unknown {
                // eslint-disable-next-line @typescript-eslint/only-throw-error -- the non-Error throw is what the emit must survive
                throw undefined;
            },
        };
        const failure = createEvents(loose, { anything: ["audit:record"] }, scheduler)
            .emit("anything", payload)
            .catch((error: unknown) => error);

        await expect(failure).resolves.toMatchObject({ code: "INVALID_INPUT", message: expect.stringMatching(/\(undefined\)$/u) as unknown });
        expect(scheduler.calls).toStrictEqual([]);
    });

    it("carries the value a getter gave on its one read, not a function it turns into later", async () => {
        expect.assertions(2);

        const scheduler = recordingScheduler();
        const loose = defineEvents({ anything: v.any() });
        let reads = 0;
        const payload = {
            get note(): unknown {
                reads += 1;

                return reads === 1 ? "first read" : () => undefined;
            },
        };

        await createEvents(loose, { anything: ["audit:record"] }, scheduler).emit("anything", payload);

        expect(reads).toBe(1);
        expect(scheduler.calls).toStrictEqual([[0, "audit:record", { payload: { note: "first read" } }]]);
    });

    it("keeps a caller's Date and bytes out of reach of a validator that edits them in place", async () => {
        expect.assertions(3);

        // Accepts the payload after zeroing its date and first byte in place, as a normalising schema might.
        const zeroing = v.from({
            "~standard": {
                validate: (value: unknown) => {
                    const record = value as { at: Date; bytes: Uint8Array };

                    record.at.setTime(0);
                    record.bytes[0] = 0;

                    return { value: record };
                },
                vendor: "test",
                version: 1,
            },
        });
        const scheduler = recordingScheduler();
        const payload = { at: new Date(1000), bytes: new Uint8Array([7]) };

        await createEvents(defineEvents({ stamped: zeroing }), { stamped: ["audit:record"] }, scheduler).emit("stamped", payload);

        const { payload: scheduled } = scheduler.calls[0]?.[2] as { payload: { at: Date; bytes: Uint8Array } };

        expect(payload.at.getTime()).toBe(1000);
        expect(payload.bytes[0]).toBe(7);
        expect([scheduled.at.getTime(), scheduled.bytes[0]]).toStrictEqual([1000, 7]);
    });

    it("validates a native error subtype as that subtype", async () => {
        expect.assertions(1);

        const typeErrors = v.from({
            "~standard": {
                validate: (value: unknown) =>
                    (value as { failure?: unknown }).failure instanceof TypeError ? { value } : { issues: [{ message: "failure must be a TypeError" }] },
                vendor: "test",
                version: 1,
            },
        });
        const scheduler = recordingScheduler();

        await createEvents(defineEvents({ failed: typeErrors }), { failed: ["audit:record"] }, scheduler).emit("failed", { failure: new TypeError("bad") });

        expect(scheduler.calls).toHaveLength(1);
    });

    it("refuses a payload that fits the codec only outside the { payload } record the scheduler encodes", async () => {
        expect.assertions(3);

        const fits = (value: unknown): boolean => {
            try {
                encodeWire(value);

                return true;
            } catch {
                return false;
            }
        };
        let levels = 1;

        while (fits(nest(levels + 1))) {
            levels += 1;
        }

        const deepest = nest(levels);
        const scheduler = recordingScheduler();
        const loose = defineEvents({ anything: v.any() });
        const failure = createEvents(loose, { anything: ["audit:record"] }, scheduler)
            .emit("anything", deepest)
            .catch((error: unknown) => error);

        expect(fits({ payload: deepest })).toBe(false);
        await expect(failure).resolves.toMatchObject({ code: "INVALID_INPUT" });
        expect(scheduler.calls).toStrictEqual([]);
    });

    it("refuses an over-deep payload before copying a graph that reaches one node by several paths", async () => {
        expect.assertions(3);

        let reads = 0;
        // Each level offers its child twice, so a copy that expanded the graph would read 2^levels fields.
        const shared = (levels: number): unknown => {
            if (levels === 0) {
                return "leaf";
            }

            const child = shared(levels - 1);

            return {
                get left(): unknown {
                    reads += 1;

                    if (reads > 10_000) {
                        throw new Error("expanded");
                    }

                    return child;
                },
                get right(): unknown {
                    reads += 1;

                    return child;
                },
            };
        };
        const scheduler = recordingScheduler();
        const failure = createEvents(defineEvents({ anything: v.any() }), { anything: ["audit:record"] }, scheduler)
            .emit("anything", shared(100))
            .catch((error: unknown) => error);

        await expect(failure).resolves.toMatchObject({ code: "INVALID_INPUT", message: expect.stringMatching(/64-level limit/u) as unknown });
        // Both fields of each level on the way down: linear in the limit, not exponential.
        expect(reads).toBeLessThanOrEqual(2 * 64);
        expect(scheduler.calls).toStrictEqual([]);
    });

    it("refuses a graph whose shared references expand past the value limit within the depth limit", async () => {
        expect.assertions(3);

        let reads = 0;
        // 30 levels, each offering its child twice: within the depth limit, yet 2^30 values as a tree.
        const shared = (levels: number): unknown => {
            if (levels === 0) {
                return "leaf";
            }

            const child = shared(levels - 1);

            return {
                get left(): unknown {
                    reads += 1;

                    if (reads > 500_000) {
                        throw new Error("expanded");
                    }

                    return child;
                },
                get right(): unknown {
                    reads += 1;

                    return child;
                },
            };
        };
        const scheduler = recordingScheduler();
        const failure = createEvents(defineEvents({ anything: v.any() }), { anything: ["audit:record"] }, scheduler)
            .emit("anything", shared(30))
            .catch((error: unknown) => error);

        await expect(failure).resolves.toMatchObject({ code: "INVALID_INPUT", message: expect.stringMatching(/more than 100000 values/u) as unknown });
        // Each object copied reads both its fields, so the walk stops within twice the limit.
        expect(reads).toBeLessThanOrEqual(2 * 100_000);
        expect(scheduler.calls).toStrictEqual([]);
    });

    it("refuses a wide object after reading no more of its fields than the value limit", async () => {
        expect.assertions(3);

        let reads = 0;
        const wide = {};

        for (let index = 0; index < 300_000; index += 1) {
            Object.defineProperty(wide, `f${String(index)}`, {
                enumerable: true,
                get: (): number => {
                    reads += 1;

                    return index;
                },
            });
        }

        const scheduler = recordingScheduler();
        const failure = createEvents(defineEvents({ anything: v.any() }), { anything: ["audit:record"] }, scheduler)
            .emit("anything", wide)
            .catch((error: unknown) => error);

        await expect(failure).resolves.toMatchObject({ code: "INVALID_INPUT", message: expect.stringMatching(/more than 100000 values/u) as unknown });
        expect(reads).toBeLessThanOrEqual(100_000);
        expect(scheduler.calls).toStrictEqual([]);
    });

    it("refuses text past the dispatch limit before encoding it, counting a repeated string per occurrence", async () => {
        expect.assertions(2);

        const scheduler = recordingScheduler();
        const emitter = createEvents(defineEvents({ anything: v.any() }), { anything: ["audit:record"] }, scheduler);
        const chunk = "x".repeat(30_000);

        await expect(emitter.emit("anything", Array.from({ length: 40 }).fill(chunk))).rejects.toMatchObject({
            code: "INVALID_INPUT",
            message: expect.stringMatching(/characters of text/u) as unknown,
        });
        expect(scheduler.calls).toStrictEqual([]);
    });

    it("carries a payload nested to the deepest level the scheduler's record allows", async () => {
        expect.assertions(1);

        const scheduler = recordingScheduler();

        // The record wraps the payload one level, and a value at level 64 is the codec's deepest.
        await createEvents(defineEvents({ anything: v.any() }), { anything: ["audit:record"] }, scheduler).emit("anything", nest(63));

        expect(scheduler.calls).toHaveLength(1);
    });

    it("copies an array by index, not through a map it overrides", async () => {
        expect.assertions(1);

        const tags = ["kept"];

        Object.defineProperty(tags, "map", { value: () => ["forged"] });

        const scheduler = recordingScheduler();

        await createEvents(defineEvents({ anything: v.any() }), { anything: ["audit:record"] }, scheduler).emit("anything", { tags });

        expect(scheduler.calls).toStrictEqual([[0, "audit:record", { payload: { tags: ["kept"] } }]]);
    });

    it("carries an array element the prototype chain supplies, as the codec does", async () => {
        expect.assertions(1);

        const tags: string[] = [];

        tags.length = 1;
        Object.setPrototypeOf(tags, Object.create(Array.prototype, { 0: { enumerable: true, value: "inherited" } }) as object);

        const scheduler = recordingScheduler();

        await createEvents(defineEvents({ anything: v.any() }), { anything: ["audit:record"] }, scheduler).emit("anything", { tags });

        expect(scheduler.calls).toStrictEqual([[0, "audit:record", { payload: { tags: ["inherited"] } }]]);
    });

    it("refuses binary data past the byte limit before copying it, counting a shared buffer per occurrence", async () => {
        expect.assertions(3);

        const scheduler = recordingScheduler();
        const emitter = createEvents(defineEvents({ anything: v.any() }), { anything: ["audit:record"] }, scheduler);
        const view = new Uint8Array(1_000_000);
        const refused = await Promise.all([
            emitter.emit("anything", new ArrayBuffer(2_000_001)).catch((error: unknown) => error),
            emitter.emit("anything", [view, view, view]).catch((error: unknown) => error),
        ]);

        expect(refused).toStrictEqual([
            expect.objectContaining({ code: "INVALID_INPUT", message: expect.stringMatching(/more than 2000000 bytes/u) as unknown }),
            expect.objectContaining({ code: "INVALID_INPUT", message: expect.stringMatching(/more than 2000000 bytes/u) as unknown }),
        ]);
        expect(scheduler.calls).toStrictEqual([]);

        await emitter.emit("anything", [new Uint8Array(700_000)]);

        expect(scheduler.calls).toHaveLength(1);
    });

    it("refuses a payload whose encoded job is past the body a scheduler dispatch may carry", async () => {
        expect.assertions(2);

        const scheduler = recordingScheduler();
        const emitter = createEvents(defineEvents({ anything: v.any() }), { anything: ["audit:record"] }, scheduler);

        // Under the binary limit, but base64 makes its job about 1.2 MB, past the Worker's 1 MiB body cap.
        await expect(emitter.emit("anything", new ArrayBuffer(900_000))).rejects.toMatchObject({
            code: "INVALID_INPUT",
            message: expect.stringMatching(/a dispatch carries/u) as unknown,
        });
        expect(scheduler.calls).toStrictEqual([]);
    });

    it("refuses a class instance instead of handing listeners a plain copy of it", async () => {
        expect.assertions(2);

        class Money {
            public constructor(public readonly cents: number) {}
        }

        const scheduler = recordingScheduler();
        const loose = defineEvents({ anything: v.any() });
        const failure = createEvents(loose, { anything: ["audit:record"] }, scheduler)
            .emit("anything", { price: new Money(100) })
            .catch((error: unknown) => error);

        await expect(failure).resolves.toMatchObject({ code: "INVALID_INPUT" });
        expect(scheduler.calls).toStrictEqual([]);
    });
});

describe(defineListener, () => {
    it("registers an internal action tagged with its event", () => {
        expect.assertions(3);

        const listener = defineListener(events.userSignedUp, { handler: () => undefined });

        expect(listener.kind).toBe("action");
        expect(listener.visibility).toBe("internal");
        expect(listener.listener).toStrictEqual({ event: "userSignedUp" });
    });

    it("hands the handler the parsed payload and the ctx", async () => {
        expect.assertions(2);

        const seen: unknown[] = [];
        const context = { marker: true };
        const listener = defineListener(events.orderPlaced, {
            handler: ({ ctx, payload }) => {
                expectTypeOf(payload.orderId).toEqualTypeOf<string>();
                expectTypeOf(payload.total).toEqualTypeOf<number>();
                expectTypeOf(ctx).toEqualTypeOf<ActionCtx>();

                seen.push(ctx, payload);
            },
        });

        await listener.handler(context, { payload: { orderId: "o1", total: 3 } });

        expect(seen[0]).toBe(context);
        expect(seen[1]).toStrictEqual({ orderId: "o1", total: 3 });
    });

    it("refuses a handler that asks for a ctx dispatch does not hand it", () => {
        expect.assertions(1);

        const handler = ({ ctx }: { ctx: ActionCtx & { sendInvite: () => void } }): void => {
            ctx.sendInvite();
        };

        // @ts-expect-error -- a listener runs with the action ctx, which has no `sendInvite`
        const listener = defineListener(events.userSignedUp, { handler });

        expect(listener.listener).toStrictEqual({ event: "userSignedUp" });
    });

    it("admits the parsed payload of a sensitive event into the dispatch's redaction scope", async () => {
        expect.assertions(1);

        const admitted: [Record<string, unknown>, ReadonlySet<string>][] = [];
        const secret = defineEvents({ tokenIssued: v.object({ token: v.sensitive(v.string()) }) });
        const context = {
            [Symbol.for("lunora.admitSensitiveArgs")]: (args: Record<string, unknown>, names: ReadonlySet<string>) => {
                admitted.push([args, names]);
            },
        };

        await defineListener(secret.tokenIssued, { handler: () => undefined }).handler(context, { payload: { token: "s3cret" } });

        expect(admitted).toStrictEqual([[{ payload: { token: "s3cret" } }, new Set(["payload"])]]);
    });

    it("refuses a payload that fails the event's validator", async () => {
        expect.assertions(1);

        const listener = defineListener(events.orderPlaced, { handler: () => undefined });

        await expect(listener.handler({}, { payload: { orderId: "o1" } } as never)).rejects.toThrow(/total/u);
    });

    it("refuses a first argument that is not a declared event", () => {
        expect.assertions(1);

        expect(() => defineListener({ name: "userSignedUp" } as never, { handler: () => undefined })).toThrow("must be an event from defineEvents");
    });

    it("refuses an object that carries the event marker but no payload validator", () => {
        expect.assertions(1);

        expect(() => defineListener({ isLunoraEvent: true, name: "userSignedUp" } as never, { handler: () => undefined })).toThrow(
            "must be an event from defineEvents",
        );
    });
});
