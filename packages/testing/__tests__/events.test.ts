import { MAX_RETRY_ATTEMPTS, RETRY_BASE_DELAY_MS } from "@lunora/scheduler";
import type { EventEmitter } from "@lunora/server";
import { defineEvents, defineListener, defineSchema, defineTable, initLunora, v } from "@lunora/server";
import { afterEach, describe, expect, it } from "vitest";

import { lunoraTest } from "../src/index";
import trackHarnesses from "./harness-tracker";

const { action, mutation, query } = initLunora.dataModel().create();

const schema = defineSchema({
    users: defineTable({ name: v.string() }),
});

const events = defineEvents({ userSignedUp: v.object({ name: v.string() }) });

/** `ctx.events` is typed by the app's generated server, which this test has none of. */
const eventsOf = (context: unknown): EventEmitter<typeof events> | undefined => (context as { events?: EventEmitter<typeof events> }).events;

const welcomed: string[] = [];

const sendWelcome = defineListener(events.userSignedUp, {
    handler: ({ payload }) => {
        welcomed.push(payload.name);
    },
});

const signUp = mutation.input({ fail: v.optional(v.boolean()), name: v.string() }).mutation(async ({ args, ctx }) => {
    await ctx.db.insert("users", { name: args.name });
    await eventsOf(ctx)?.emit("userSignedUp", { name: args.name });

    if (args.fail === true) {
        throw new Error("sign-up rolled back");
    }
});

const signUpFromAction = action.input({ name: v.string() }).action(async ({ args, ctx }) => {
    await eventsOf(ctx)?.emit("userSignedUp", { name: args.name });
});

const hasEvents = query.query(({ ctx }) => eventsOf(ctx) !== undefined);

const harnesses = trackHarnesses();

const start = (): ReturnType<typeof lunoraTest> => {
    const t = lunoraTest(schema, { events, functions: { "welcome:sendWelcome": sendWelcome } });

    harnesses.track(t);

    return t;
};

describe("lunoraTest ctx.events", () => {
    afterEach(() => {
        harnesses.closeAll();
        welcomed.length = 0;
    });

    it("runs a mutation's listener once the scheduler is advanced", async () => {
        expect.assertions(2);

        const t = start();

        await t.mutation(signUp, { name: "Ada" });

        expect(welcomed).toStrictEqual([]);

        await t.scheduler.runPending();

        expect(welcomed).toStrictEqual(["Ada"]);
    });

    it("drops the emit of a mutation that rolls back", async () => {
        expect.assertions(2);

        const t = start();

        await t.mutation(signUp, { name: "Ada" });

        await expect(t.mutation(signUp, { fail: true, name: "Bob" })).rejects.toThrow("sign-up rolled back");

        await t.scheduler.runPending();

        expect(welcomed).toStrictEqual(["Ada"]);
    });

    it("runs a listener registered under two paths once per emit", async () => {
        expect.assertions(1);

        const t = lunoraTest(schema, { events, functions: { "relay:sendWelcome": sendWelcome, "welcome:sendWelcome": sendWelcome } });

        harnesses.track(t);

        await t.mutation(signUp, { name: "Ada" });
        await t.scheduler.runPending();

        expect(welcomed).toStrictEqual(["Ada"]);
    });

    it("runs the listener of an event named like an Object.prototype member", async () => {
        expect.assertions(1);

        const built = defineEvents({ constructor: v.object({ name: v.string() }) });
        const onBuilt = defineListener(built.constructor, {
            handler: ({ payload }) => {
                welcomed.push(payload.name);
            },
        });
        const build = action.input({ name: v.string() }).action(async ({ args, ctx }) => {
            await (ctx as unknown as { events: EventEmitter<typeof built> }).events.emit("constructor", { name: args.name });
        });
        const t = lunoraTest(schema, { events: built, functions: { "built:onBuilt": onBuilt } });

        harnesses.track(t);

        await t.action(build, { name: "Dee" });
        await t.scheduler.runPending();

        expect(welcomed).toStrictEqual(["Dee"]);
    });

    it("schedules an action's emit, and keeps ctx.events off a query", async () => {
        expect.assertions(2);

        const t = start();

        await t.action(signUpFromAction, { name: "Cy" });
        await t.scheduler.runPending();

        expect(welcomed).toStrictEqual(["Cy"]);
        await expect(t.query(hasEvents, {})).resolves.toBe(false);
    });

    it("masks a sensitive event's payload in ctx.scheduler.get and list, and hands the listener the original", async () => {
        expect.assertions(2);

        const secrets = defineEvents({ passwordReset: v.object({ token: v.sensitive(v.string()) }) });
        const received: string[] = [];
        const onReset = defineListener(secrets.passwordReset, {
            handler: ({ payload }) => {
                received.push(payload.token);
            },
        });
        const reset = action.action(async ({ ctx }) => {
            await (ctx as unknown as { events: EventEmitter<typeof secrets> }).events.emit("passwordReset", { token: "t0ken" });

            const listed = await ctx.scheduler.list();
            const fetched = await Promise.all(listed.map(async (job) => ctx.scheduler.get(job.id).then((view) => view?.args)));

            return { fetched, listed: listed.map((job) => job.args) };
        });
        const t = lunoraTest(schema, { events: secrets, functions: { "reset:onReset": onReset } });

        harnesses.track(t);

        await expect(t.action(reset, {})).resolves.toStrictEqual({ fetched: [{ payload: "[redacted]" }], listed: [{ payload: "[redacted]" }] });

        await t.scheduler.runPending();

        expect(received).toStrictEqual(["t0ken"]);
    });

    it("masks a sensitive event's payload in the failure a dead-lettered listener records", async () => {
        expect.assertions(2);

        const secrets = defineEvents({ passwordReset: v.object({ token: v.sensitive(v.string()) }) });
        const onReset = defineListener(secrets.passwordReset, {
            handler: () => {
                throw new Error("mail service down");
            },
        });
        const reset = action.action(async ({ ctx }) => {
            await (ctx as unknown as { events: EventEmitter<typeof secrets> }).events.emit("passwordReset", { token: "t0ken" });
        });
        const t = lunoraTest(schema, { events: secrets, functions: { "reset:onReset": onReset } });

        harnesses.track(t);

        await t.action(reset, {});
        await t.scheduler.runPending({ throwOnError: false });

        for (let attempt = 0; attempt < MAX_RETRY_ATTEMPTS; attempt += 1) {
            // eslint-disable-next-line no-await-in-loop -- sequential virtual-clock advances; each retry is due after the last
            await t.scheduler.advance(RETRY_BASE_DELAY_MS * 2 ** attempt, { throwOnError: false });
        }

        expect(t.scheduler.failures().map((failure) => failure.args)).toStrictEqual([{ payload: "[redacted]" }]);
        expect(t.scheduler.failures().map((failure) => failure.functionPath)).toStrictEqual(["reset:onReset"]);
    });
});
