import { isLunoraError, LunoraError } from "@lunora/errors";
import { defineSchema, defineTable, httpAction, httpRoute, httpRouter, initLunora, v } from "@lunora/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { lunoraTest } from "../src/index";
import trackHarnesses from "./harness-tracker";

const schema = defineSchema({
    notes: defineTable({ body: v.string(), owner: v.string() }),
});

const { action, internalMutation, mutation, query } = initLunora.dataModel().create();

const list = query.query(async ({ ctx }) => ctx.db.query("notes").collect());

const whoAmI = query.query(async ({ ctx }) => {
    return { claims: await ctx.auth.getIdentity(), userId: ctx.auth.userId };
});

const add = internalMutation.input({ body: v.string() }).mutation(async ({ args, ctx }) => {
    await ctx.db.insert("notes", { body: args.body, owner: ctx.auth.userId ?? "anonymous" });
});

const addThenFail = mutation.mutation(async ({ ctx }) => {
    await ctx.db.insert("notes", { body: "rolled back", owner: "nobody" });

    throw new LunoraError("CONFLICT", "no");
});

const count = action.action(async ({ ctx }) => ((await ctx.runQuery(list, {})) as unknown[]).length);

const clock = query.query(({ ctx }) => {
    const first = ctx.now;

    vi.setSystemTime(Date.now() + 1000);

    return [first, ctx.now];
});

const sparse = query.query(() => {
    return { absent: undefined, present: -0 };
});

const functions = {
    "notes:add": add,
    "notes:addThenFail": addThenFail,
    "notes:clock": clock,
    "notes:count": count,
    "notes:list": list,
    "notes:sparse": sparse,
    "notes:whoAmI": whoAmI,
};

/** A generated `api` / `internal` entry: all the runtime reads is `__lunoraRef`. */
const ref = (path: keyof typeof functions | "notes:missing" | "seen"): { __lunoraRef: string } => {
    return { __lunoraRef: path };
};

/** The code and message of what `work` rejects with. */
const refusal = async (work: () => unknown): Promise<{ code: string; message: string }> => {
    try {
        await work();
    } catch (error) {
        return isLunoraError(error) ? { code: error.code, message: error.message } : { code: "not a LunoraError", message: String(error) };
    }

    return { code: "resolved", message: "" };
};

/** The JSON body a route answered with. */
const jsonOf = async <T = unknown>(response: Promise<Response>): Promise<T> => {
    const settled = await response;

    return (await settled.json()) as T;
};

const harnesses = trackHarnesses();

describe("calling an HTTP route", () => {
    afterEach(() => {
        harnesses.closeAll();
        vi.useRealTimers();
    });

    it("hands the request to a typed route and returns its Response", async () => {
        expect.assertions(3);

        const app = httpRouter();

        app.post(
            "/orgs/:org/notes",
            httpRoute
                .post("/orgs/:org/notes")
                .params({ org: v.string() })
                .searchParams({ limit: v.number() })
                .body({ body: v.string() })
                .handler(({ body, params, searchParams }) => {
                    return { ...body, ...params, ...searchParams };
                }),
        );

        const t = harnesses.track(lunoraTest(schema));
        const response = await t.http(app, "/orgs/acme/notes?limit=5", { body: JSON.stringify({ body: "hi" }), method: "POST" });

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toStrictEqual({ body: "hi", limit: 5, org: "acme" });
        await expect(t.http(app, "/nowhere").then(({ status }) => status)).resolves.toBe(404);
    });

    it("answers as the view's identity, in the route and in what it runs", async () => {
        expect.assertions(2);

        const app = httpRouter();

        app.get(
            "/me",
            httpAction(async (ctx) =>
                Response.json({ claims: await ctx.auth.getIdentity(), inQuery: await ctx.runQuery(ref("notes:whoAmI"), {}), userId: ctx.auth.userId }),
            ),
        );

        const t = harnesses.track(lunoraTest(schema, { functions }));
        const asUser = t.withIdentity({ role: "admin", userId: "u1" });

        await expect(asUser.http(app, "/me").then(async (response) => response.json())).resolves.toStrictEqual({
            claims: { role: "admin" },
            inQuery: { claims: { role: "admin" }, userId: "u1" },
            userId: "u1",
        });
        await expect(t.http(app, "/me").then(async (response) => response.json())).resolves.toStrictEqual({
            claims: null,
            inQuery: { claims: null, userId: null },
            userId: null,
        });
    });

    it("reports the view's service caller, in the route and in what it runs", async () => {
        expect.assertions(1);

        const seen = query.query(({ ctx }) => (ctx as unknown as { caller: unknown }).caller);
        const app = httpRouter();

        app.get(
            "/caller",
            httpAction(async (ctx) => Response.json([ctx.caller, await ctx.runQuery(ref("seen"), {})])),
        );

        const caller = { app: "dashboard", depth: 1 };
        const t = harnesses.track(lunoraTest(schema, { functions: { seen } })).withCaller(caller);

        await expect(t.http(app, "/caller").then(async (response) => response.json())).resolves.toStrictEqual([caller, caller]);
    });

    it("runs internal mutations, queries and actions, and re-evaluates subscriptions", async () => {
        expect.assertions(3);

        const app = httpRouter();

        app.post(
            "/notes",
            httpAction(async (ctx, request) => {
                await ctx.runMutation(ref("notes:add"), { body: await request.text() });

                return Response.json(await ctx.runAction(ref("notes:count"), {}));
            }),
        );

        const t = harnesses.track(lunoraTest(schema, { functions }));
        const subscription = t.subscribe(list, {});

        await subscription.next();

        const response = await t.http(app, "/notes", { body: "from the route", method: "POST" });

        await expect(response.json()).resolves.toBe(1);
        await expect(t.query(list, {})).resolves.toMatchObject([{ body: "from the route" }]);
        await expect(subscription.next()).resolves.toMatchObject({ value: [{ body: "from the route" }] });

        await subscription.return();
    });

    it("runs a bare ctx.run* on the default shard and forShard on the named one, whatever shard the view is on", async () => {
        expect.assertions(3);

        const app = httpRouter();

        app.post(
            "/notes",
            httpAction(async (ctx) => {
                await ctx.runMutation(ref("notes:add"), { body: "root" });
                await ctx.forShard("org_1").runMutation(ref("notes:add"), { body: "org" });

                return new Response();
            }),
        );

        const t = harnesses.track(lunoraTest(schema, { functions, shardKey: "org_2" }));

        await t.http(app, "/notes", { method: "POST" });

        await expect(t.forShard("__root__").query(list, {})).resolves.toMatchObject([{ body: "root" }]);
        await expect(t.forShard("org_1").query(list, {})).resolves.toMatchObject([{ body: "org" }]);
        await expect(t.query(list, {})).resolves.toHaveLength(0);
    });

    it("rolls back a mutation that throws and hands the route its error", async () => {
        expect.assertions(3);

        const app = httpRouter();

        app.post(
            "/notes",
            httpAction(async (ctx) => {
                await ctx.runMutation(ref("notes:addThenFail"), {});

                return new Response();
            }),
        );

        const t = harnesses.track(lunoraTest(schema, { functions }));
        const response = await t.http(app, "/notes", { method: "POST" });

        expect(response.status).toBe(409);
        await expect(response.json()).resolves.toMatchObject({ code: "CONFLICT" });
        await expect(t.query(list, {})).resolves.toHaveLength(0);
    });

    it("takes only generated references, as production does", async () => {
        expect.assertions(1);

        const app = httpRouter();

        app.get(
            "/registered",
            httpAction(async (ctx) => Response.json(await refusal(() => ctx.runQuery(list, {})))),
        );

        const t = harnesses.track(lunoraTest(schema, { functions }));

        await expect(jsonOf(t.http(app, "/registered"))).resolves.toMatchObject({
            code: "BAD_REQUEST",
            message: expect.stringContaining("function reference") as string,
        });
    });

    it("rejects, rather than answering 404, when a route runs a function options.functions does not list", async () => {
        expect.assertions(2);

        const app = httpRouter();

        app.get(
            "/uncaught",
            httpAction(async (ctx) => Response.json(await ctx.runQuery(ref("notes:missing"), {}))),
        );
        app.get(
            "/caught",
            httpAction(async (ctx) => Response.json(await refusal(() => ctx.runQuery(ref("notes:missing"), {})))),
        );

        const t = harnesses.track(lunoraTest(schema, { functions }));

        await expect(t.http(app, "/uncaught")).rejects.toThrow('functions: { "notes:missing"');
        await expect(t.http(app, "/caught")).rejects.toThrow('functions: { "notes:missing"');
    });

    it("gives each run its own clock and sends its result over the wire", async () => {
        expect.assertions(2);

        vi.useFakeTimers({ now: 1000, toFake: ["Date"] });

        const app = httpRouter();

        app.get(
            "/values",
            httpAction(async (ctx) => {
                const [first, second] = await ctx.runQuery<object, number[]>(ref("notes:clock"), {});
                const value = await ctx.runQuery<object, { present: number }>(ref("notes:sparse"), {});

                return Response.json({ keys: Object.keys(value), negativeZero: Object.is(value.present, -0), same: first === second });
            }),
        );

        const t = harnesses.track(lunoraTest(schema, { functions }));
        const body = await jsonOf<Record<string, unknown>>(t.http(app, "/values"));

        expect(body["same"]).toBe(true);
        expect(body).toMatchObject({ keys: ["present"], negativeZero: false });
    });

    it("schedules on the default shard, by reference only", async () => {
        expect.assertions(4);

        const app = httpRouter();

        app.post(
            "/later",
            httpAction(async (ctx) => {
                await ctx.scheduler?.runAfter(1000, ref("notes:add"), { body: "later" });

                return Response.json(await refusal(() => ctx.scheduler?.runAfter(0, "notes:add", {})));
            }),
        );

        const t = harnesses.track(lunoraTest(schema, { functions }));
        const response = await t.forShard("org_1").http(app, "/later", { method: "POST" });

        await expect(response.json()).resolves.toMatchObject({ code: "BAD_REQUEST" });
        expect(t.scheduler.list()).toHaveLength(1);

        await t.scheduler.advance(1000);

        await expect(t.query(list, {})).resolves.toHaveLength(1);
        await expect(t.forShard("org_1").query(list, {})).resolves.toHaveLength(0);
    });

    it("uses the injected fetch and env", async () => {
        expect.assertions(1);

        const app = httpRouter();

        app.get("/upstream", async (c) => {
            const upstream = await c.var.lunora.fetch("https://upstream.test");

            return c.json({ env: c.env["KEY"], upstream: await upstream.text() });
        });

        const t = harnesses.track(lunoraTest(schema, { env: { KEY: "k" }, fetch: async () => new Response("ok") }));

        await expect(t.http(app, "/upstream").then(async (response) => response.json())).resolves.toStrictEqual({ env: "k", upstream: "ok" });
    });

    it("throws a named error for each surface it cannot provide", async () => {
        expect.assertions(4);

        const app = httpRouter();

        app.get(
            "/stubs",
            httpAction(async (ctx) =>
                Response.json([
                    await refusal(() => ctx.fetch("https://upstream.test")),
                    await refusal(() => ctx.fetchShard(undefined, "/path")),
                    await refusal(() => ctx.live.publish({} as never, {})),
                    await refusal(() => ctx.storage?.getUrl("key")),
                ]),
            ),
        );

        const t = harnesses.track(lunoraTest(schema));
        const stubs = await jsonOf<{ message: string }[]>(t.http(app, "/stubs"));
        const messages = stubs.map(({ message }) => message);

        expect(messages[0]).toContain("ctx.fetch is not enabled");
        expect(messages[1]).toContain("ctx.fetchShard is not available");
        expect(messages[2]).toContain("ctx.live is not available");
        expect(messages[3]).toContain("ctx.storage is not available");
    });

    it("resolves once work handed to waitUntil has settled, including work that work hands over", async () => {
        expect.assertions(1);

        const app = httpRouter();

        app.post("/ack", async (c) => {
            const context = c.var.lunora;
            const write = async (body: string): Promise<void> => {
                await context.runMutation(ref("notes:add"), { body });
            };

            context.waitUntil?.(
                write("first").then(() => {
                    c.executionCtx.waitUntil(write("second"));

                    return undefined;
                }),
            );

            return c.text("ok", 202);
        });

        const t = harnesses.track(lunoraTest(schema, { functions }));

        await t.http(app, "/ack", { method: "POST" });

        const rows = (await t.query(list, {})) as { body: string }[];

        // Sorted: two rows of the same millisecond come back in either order.
        expect(rows.map(({ body }) => body).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["first", "second"]);
    });

    it("rejects when work handed to waitUntil fails", async () => {
        expect.assertions(1);

        const app = httpRouter();

        app.post("/ack", (c) => {
            c.var.lunora.waitUntil?.(Promise.reject(new Error("deferred failed")));

            return c.text("ok", 202);
        });

        const t = harnesses.track(lunoraTest(schema));

        await expect(t.http(app, "/ack", { method: "POST" })).rejects.toThrow("deferred failed");
    });
});
