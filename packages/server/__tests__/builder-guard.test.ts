import { describe, expect, it, vi } from "vitest";

import type { Guard } from "../src/index";
import { initLunora, LunoraError, v } from "../src/index";

const c = initLunora.dataModel<Record<string, never>>().create();

interface Caller {
    auth: { userId: string | null };
}

const as = (userId: string | null): Caller => {
    return { auth: { userId } };
};

const signedIn: Guard = ({ ctx }) => {
    if (ctx.auth.userId === null) {
        throw new LunoraError("UNAUTHENTICATED", "sign in first");
    }
};

const role: Guard<Record<string, unknown>, Parameters<typeof signedIn>[0]["ctx"], { role: string }> = ({ ctx }) => {
    return { role: ctx.auth.userId === "ada" ? "admin" : "member" };
};

describe(".guard()", () => {
    it("runs before the handler, which gets what it returned", async () => {
        expect.assertions(2);

        const list = c.query
            .input({ limit: v.number() })
            .guard(role)
            .query(({ args, grant }) => `${grant.role}:${String(args.limit)}`);

        await expect(list.handler(as("ada"), { limit: 5 })).resolves.toBe("admin:5");
        await expect(list.handler(as("bob"), { limit: 5 })).resolves.toBe("member:5");
    });

    it("keeps a refused caller from the handler", async () => {
        expect.assertions(2);

        const handler = vi.fn<() => string>(() => "secret");
        const list = c.query.guard(signedIn).query(handler);

        await expect(list.handler(as(null), {})).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
        expect(handler).not.toHaveBeenCalled();
    });

    it("runs several in order, stops at the first refusal and merges what they return", async () => {
        expect.assertions(4);

        const order: string[] = [];
        const step =
            (name: string, returned: Record<string, unknown> | undefined): Guard =>
            () => {
                order.push(name);

                return returned;
            };
        const both = c.query
            .guard(step("first", { a: 1, b: 1 }))
            .guard(step("second", { b: 2 }))
            .query(({ grant }) => grant);

        await expect(both.handler(as("ada"), {})).resolves.toStrictEqual({ a: 1, b: 2 });
        expect(order).toStrictEqual(["first", "second"]);

        const later = vi.fn<Guard>();

        const refused = c.query
            .guard(signedIn)
            .guard(later)
            .query(() => 1);

        await expect(refused.handler(as(null), {})).rejects.toThrow("sign in first");
        expect(later).not.toHaveBeenCalled();
    });

    it("sees the arguments only once they are valid", async () => {
        expect.assertions(2);

        const guard = vi.fn<Guard>();
        const list = c.query
            .input({ limit: v.number() })
            .guard(guard)
            .query(() => 1);

        await expect(list.handler(as("ada"), { limit: "five" } as never)).rejects.toThrow(/limit/u);
        expect(guard).not.toHaveBeenCalled();
    });

    it("offers the check and the handler separately, both validating the arguments", async () => {
        expect.assertions(5);

        const list = c.query
            .input({ limit: v.number() })
            .guard(role)
            .query(({ args, grant }) => `${grant.role}:${String(args.limit)}`);
        const { guarded } = list;

        await expect(guarded?.guard(as("ada"), { limit: 5 })).resolves.toStrictEqual({ role: "admin" });
        await expect(guarded?.body({}, { limit: 5 }, { role: "member" })).resolves.toBe("member:5");
        await expect(guarded?.guard(as("ada"), { limit: "five" })).rejects.toThrow(/limit/u);
        await expect(guarded?.body({}, { limit: "five" }, {})).rejects.toThrow(/limit/u);
        expect(c.query.query(() => 1)).not.toHaveProperty("guarded");
    });

    it("wraps only the handler in .use() steps and .output()", async () => {
        expect.assertions(3);

        const seen: string[] = [];
        const list = c.query
            .guard(() => {
                seen.push("guard");
            })
            .use(async ({ next }) => {
                seen.push("use");

                return next({ ctx: { tenant: "acme" } });
            })
            .output(v.string())
            .query(({ ctx }) => ctx.tenant);

        await expect(list.handler(as("ada"), {})).resolves.toBe("acme");
        expect(seen).toStrictEqual(["guard", "use"]);

        const wrong = c.query
            .guard(signedIn)
            .output(v.string())
            .query((() => 1) as unknown as () => string);

        await expect(wrong.handler(as("ada"), {})).rejects.toThrow(/output/u);
    });

    it("refuses a guard behind a .use() step, and exists for queries only", () => {
        expect.assertions(4);

        expect(() => c.query.use(async ({ next }) => next()).guard(signedIn)).toThrow(/before every \.use\(\)/u);
        expect(c.mutation).not.toHaveProperty("guard");
        expect(c.action).not.toHaveProperty("guard");
        // A stream is run for one caller, so it has nothing to share.
        expect(c.query.guard(signedIn)).not.toHaveProperty("stream");
    });

    it.each([
        ["a string", "admin", "INTERNAL"],
        ["null", null, "INTERNAL"],
        ["an array", ["admin"], "INTERNAL"],
        ["a value the wire codec refuses", { pattern: /x/u }, "WIRE_ENCODE_FAILED"],
    ])("fails a call whose guard returns %s", async (_name, returned, code) => {
        expect.assertions(1);

        const list = c.query.guard((() => returned) as unknown as Guard).query(() => 1);

        await expect(list.handler(as("ada"), {})).rejects.toMatchObject({ code });
    });

    it("does not let the handler change the grant", async () => {
        expect.assertions(1);

        const list = c.query.guard(role).query(({ grant }) => {
            Object.assign(grant, { role: "owner" });
        });

        await expect(list.handler(as("ada"), {})).rejects.toThrow(TypeError);
    });

    it("works on an internal query and keeps its brand", () => {
        expect.assertions(1);

        expect(c.internalQuery.guard(signedIn).query(() => 1).visibility).toBe("internal");
    });
});
