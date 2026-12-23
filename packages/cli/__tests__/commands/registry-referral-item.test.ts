/**
 * The shipped `registry/referral` item, EXECUTED on the real engine: `lunoraTest` over
 * `node:sqlite` with a `.rls("required")` schema, so its policies, unique indexes and
 * transactions are the ones production enforces.
 *
 * `packages/cli/vitest.config.ts` aliases the generated builders and `@lunora/ratelimit` to stubs
 * that drop `.use(...)`. Both are replaced here by the real thing.
 */
import { defineSchema, defineTable, initLunora, rls, v } from "@lunora/server";
import { lunoraTest } from "@lunora/testing";
import { array, assert as assertProperty, asyncProperty, boolean, constant, constantFrom, integer, oneof, record } from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { load } from "../helpers/registry-runtime";

// eslint-disable-next-line vitest/prefer-import-in-mock -- the specifier exists only through the vitest alias, so `tsc` cannot resolve it
vi.mock("#lunora/_generated/server.js", async () => {
    const server = await vi.importActual<typeof import("@lunora/server")>("@lunora/server");

    return { ...server.initLunora.dataModel().create(), v: server.v };
});
// eslint-disable-next-line vitest/prefer-import-in-mock -- not a dependency of this package, so `tsc` cannot resolve it
vi.mock("@lunora/ratelimit", async () => {
    const helpers = await vi.importActual<typeof import("../helpers/registry-runtime")>("../helpers/registry-runtime");

    return helpers.load("packages", "ratelimit", "src", "index.ts");
});

type Args = Record<string, unknown>;

interface Registered {
    handler: (context: unknown, args: Args) => Promise<unknown>;
    kind: "action" | "mutation" | "query";
}

interface Completed {
    attributionId: string;
    completedAt: number;
    referredId: string;
    referrerId: string;
}

interface Config {
    commission?: (payment: { amountMinor: number; currency: string; firstEarnedAt: number; paidAt: number }, referral: Completed) => number;
    describeReferred?: (context: unknown, referredId: string) => Promise<string | undefined>;
    onCompleted?: (context: { runMutation: (reference: unknown, args: Args) => Promise<unknown> }, referral: Completed) => Promise<void>;
    referrer: (caller: { identity: Args | null; userId: string }) => string | undefined;
    steps: string[];
}

interface Mine {
    blocked: boolean;
    code: string;
    completed: number;
    pending: number;
    setAside: number;
}

interface Listed {
    continueCursor: string | null;
    isDone: boolean;
    page: { completedAt: number | null; label?: string; status: string; steps: { doneAt: number | null; name: string }[] }[];
}

type Harness = ReturnType<typeof lunoraTest>;

const NOW = 1_700_000_000_000;

const { internalMutation } = initLunora.dataModel().create();

/** The app's own reward table behind the app's own policies, reached from the hook as an app reaches it. */
const grant = internalMutation
    .input({ key: v.string(), owner: v.string() })
    .use(
        rls([
            { on: "read", table: "credits", when: () => true },
            { on: "insert", table: "credits", when: () => true },
        ]),
    )
    .mutation(async ({ args, ctx }) => {
        await ctx.db.insert("credits", args);
    });

describe("registry/referral", () => {
    let functions: Record<string, Registered>;
    let config: Config;
    let shipped: Config;
    let harness: Harness;

    /** Run a function as trusted server code does, resolving `internal.*` references the way the generated shard does. */
    const trusted = async <T>(name: string, args: Args, on: Harness = harness): Promise<T> => {
        const { handler, kind } = functions[name]!;
        const run = async (context: unknown): Promise<unknown> => {
            const base = context as { runMutation: (reference: unknown, args: Args) => Promise<unknown> };
            const composed = {
                ...base,
                runMutation: async (reference: { __lunoraRef?: string }, input: Args) =>
                    base.runMutation(reference.__lunoraRef === undefined ? reference : functions[reference.__lunoraRef.replace("referral:", "")], input),
            };

            return handler(composed, args);
        };

        return (kind === "action" ? on.action(run) : on.mutation(run)) as Promise<T>;
    };

    const as = (userId: string, claims: Args = {}): Harness => harness.withIdentity({ userId, ...claims });
    const createCode = async (on: Harness): Promise<string> => {
        const { code }: { code: string } = await on.mutation(functions["createCode"] as never, {} as never);

        return code;
    };
    const checkCode = async (code: string): Promise<unknown> => harness.mutation(functions["checkCode"] as never, { code } as never);
    const mine = async (on: Harness): Promise<Mine | null> => await on.query(functions["mine"] as never, {} as never);
    const listMine = async (on: Harness, paginationOpts?: Args): Promise<Listed> =>
        await on.query(functions["listMine"] as never, { paginationOpts: paginationOpts ?? { numItems: 100 } } as never);
    /** `[pending, completed, setAside]` as the referrer sees them. */
    const counts = async (on: Harness): Promise<number[] | null> => {
        const row = await mine(on);

        return row && [row.pending, row.completed, row.setAside];
    };
    const rows = async (table: string): Promise<Args[]> => await harness.run(async (context) => context.db.query(table as never).collect());
    const attribute = async (referredId: string, code: string, extra: Args = {}): Promise<unknown> => trusted("attribute", { code, referredId, ...extra });

    /** Reward through a mutation of the app; `broken` makes the reward throw after it wrote. */
    const reward = (): { broken: boolean; calls: Completed[] } => {
        const state = { broken: false, calls: [] as Completed[] };

        config.onCompleted = async (context, referral) => {
            state.calls.push(referral);
            await context.runMutation(grant, { key: referral.attributionId, owner: referral.referrerId });

            if (state.broken) {
                throw new Error("reward is broken");
            }
        };

        return state;
    };

    const openHarness = async (options: { shardKey?: string } = {}): Promise<Harness> => {
        const { ratelimit } = await load<{ ratelimit: { extension: never } }>("registry", "ratelimit", "schema.ts");
        const { referral } = await load<{ referral: { extension: never } }>("registry", "referral", "schema.ts");
        const schema = defineSchema({ credits: defineTable({ key: v.string(), owner: v.string() }).index("byKey", ["key"], { unique: true }) })
            .rls("required")
            .extend(ratelimit.extension)
            .extend(referral.extension);

        return lunoraTest(schema, { now: NOW, ...options });
    };

    beforeEach(async () => {
        functions = await load("registry", "referral", "referral.ts");
        ({ referralConfig: config } = await load<{ referralConfig: Config }>("registry", "referral", "config.ts"));
        shipped = { ...config };
        harness = await openHarness();
    });

    afterEach(() => {
        delete config.commission;
        delete config.describeReferred;
        delete config.onCompleted;
        Object.assign(config, shipped);
        harness.close();
    });

    describe("codes", () => {
        it("gives a referrer one random code and keeps it", async () => {
            expect.assertions(3);

            const ada = await createCode(as("ada"));

            expect(ada).toMatch(/^[0-9a-hjkmnp-tv-z]{12}$/u);
            await expect(createCode(as("ada"))).resolves.toBe(ada);
            await expect(createCode(as("bob"))).resolves.not.toBe(ada);
        });

        it("says whether a code is usable, and blocks and unblocks it", async () => {
            expect.assertions(7);

            const code = await createCode(as("ada"));

            await expect(checkCode(code)).resolves.toStrictEqual({ valid: true });
            await expect(checkCode(` ${code.toUpperCase()} `)).resolves.toStrictEqual({ valid: true });
            await expect(checkCode("not-a-code")).resolves.toStrictEqual({ valid: false });

            await trusted("setCodeBlocked", { blocked: true, referrerId: "ada" });

            await expect(checkCode(code)).resolves.toStrictEqual({ valid: false });
            await expect(attribute("bob", code)).resolves.toStrictEqual({ attributed: false, completed: false });

            await trusted("setCodeBlocked", { blocked: false, referrerId: "ada" });

            await expect(checkCode(code)).resolves.toStrictEqual({ valid: true });
            await expect(trusted("setCodeBlocked", { blocked: true, referrerId: "nobody" })).rejects.toMatchObject({ code: "NOT_FOUND" });
        });

        it("limits lookups, wrong ones included", async () => {
            expect.assertions(1);

            for (let lookup = 0; lookup < 20; lookup += 1) {
                // eslint-disable-next-line no-await-in-loop -- the bucket is drained one lookup at a time
                await checkCode("not-a-code");
            }

            await expect(checkCode("not-a-code")).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
        });

        it("refers as the organisation the config names, and refuses a caller without one", async () => {
            expect.assertions(3);

            config.referrer = ({ identity }) => identity?.["activeOrganizationId"] as string | undefined;

            const code = await createCode(as("ada", { activeOrganizationId: "org-1" }));

            await expect(createCode(as("bob", { activeOrganizationId: "org-1" }))).resolves.toBe(code);
            await expect(createCode(as("eve"))).rejects.toMatchObject({ code: "FORBIDDEN" });
            await expect(attribute("org-1", code)).resolves.toStrictEqual({ attributed: false, completed: false });
        });
    });

    describe("attribution", () => {
        it("records a subject once and completes it at sign-up when no step is configured", async () => {
            expect.assertions(5);

            const state = reward();
            const code = await createCode(as("ada"));
            const other = await createCode(as("bob"));

            await expect(attribute("carl", code.toUpperCase())).resolves.toStrictEqual({ attributed: true, completed: true });
            await expect(attribute("carl", other)).resolves.toStrictEqual({ attributed: false, completed: false });
            await expect(counts(as("ada"))).resolves.toStrictEqual([0, 1, 0]);
            await expect(counts(as("bob"))).resolves.toStrictEqual([0, 0, 0]);
            expect(state.calls).toStrictEqual([{ attributionId: expect.any(String) as string, completedAt: NOW, referredId: "carl", referrerId: "ada" }]);
        });

        it("records nothing for an unknown, malformed or own code", async () => {
            expect.assertions(5);

            const code = await createCode(as("ada"));
            const nothing = { attributed: false, completed: false };

            await expect(attribute("carl", "000000000000")).resolves.toStrictEqual(nothing);
            await expect(attribute("carl", "x".repeat(5000))).resolves.toStrictEqual(nothing);
            await expect(attribute("ada", code)).resolves.toStrictEqual(nothing);
            await expect(attribute("org-of-ada", code, { selfIds: ["ada"] })).resolves.toStrictEqual(nothing);
            await expect(rows("referral_attributions")).resolves.toStrictEqual([]);
        });

        it("keeps the sign-up when the reward throws, and rewards it on the retry", async () => {
            expect.assertions(5);

            const state = reward();
            const code = await createCode(as("ada"));

            state.broken = true;

            await expect(attribute("carl", code)).resolves.toStrictEqual({ attributed: true, completed: false });
            await expect(counts(as("ada"))).resolves.toStrictEqual([1, 0, 0]);
            // The reward wrote its row before it threw: the rollback takes it back.
            await expect(rows("credits")).resolves.toStrictEqual([]);

            state.broken = false;

            await expect(trusted("complete", { referredId: "carl" })).resolves.toStrictEqual({ completed: true });
            await expect(rows("credits")).resolves.toHaveLength(1);
        });
    });

    describe("steps", () => {
        beforeEach(() => {
            config.steps = ["email_verified", "first_purchase"];
        });

        it("completes once all steps are done, in any order, and a repeat changes nothing", async () => {
            expect.assertions(5);

            const state = reward();

            await attribute("carl", await createCode(as("ada")));

            await expect(trusted("markStep", { referredId: "carl", step: "first_purchase" })).resolves.toStrictEqual({ completed: false, recorded: true });
            await expect(trusted("markStep", { referredId: "carl", step: "first_purchase" })).resolves.toStrictEqual({ completed: false, recorded: false });
            await expect(trusted("markStep", { referredId: "carl", step: "email_verified" })).resolves.toStrictEqual({ completed: true, recorded: true });
            await expect(trusted("markStep", { referredId: "carl", step: "email_verified" })).resolves.toStrictEqual({ completed: false, recorded: false });
            expect(state.calls).toHaveLength(1);
        });

        it("does not take an inherited property or a long name for a step that is done", async () => {
            expect.assertions(2);

            const long = "x".repeat(200);

            config.steps = ["constructor", long];
            await attribute("carl", await createCode(as("ada")), { steps: [long] });

            await expect(counts(as("ada"))).resolves.toStrictEqual([1, 0, 0]);
            await expect(trusted("markStep", { referredId: "carl", step: "constructor" })).resolves.toStrictEqual({ completed: true, recorded: true });
        });

        it("takes steps done at sign-up and ignores a step the programme does not list", async () => {
            expect.assertions(4);

            await attribute("carl", await createCode(as("ada")), { steps: ["email_verified", "typo"] });

            await expect(trusted("markStep", { referredId: "carl", step: "typo" })).resolves.toStrictEqual({ completed: false, recorded: false });
            await expect(trusted("markStep", { referredId: "nobody", step: "first_purchase" })).resolves.toStrictEqual({ completed: false, recorded: false });

            const { page } = await listMine(as("ada"));

            expect(page[0]!.steps).toStrictEqual([
                { doneAt: NOW, name: "email_verified" },
                { doneAt: null, name: "first_purchase" },
            ]);
            expect(page[0]!.status).toBe("pending");
        });

        it("reports a throwing reward to the caller of the step, and the redelivery completes it", async () => {
            expect.assertions(3);

            const state = reward();

            await attribute("carl", await createCode(as("ada")), { steps: ["email_verified"] });
            state.broken = true;

            await expect(trusted("markStep", { referredId: "carl", step: "first_purchase" })).rejects.toThrow("reward is broken");

            state.broken = false;

            await expect(trusted("markStep", { referredId: "carl", step: "first_purchase" })).resolves.toStrictEqual({ completed: true, recorded: false });
            await expect(rows("credits")).resolves.toHaveLength(1);
        });

        it("sets a referral aside, still records its steps, and completes it when brought back", async () => {
            expect.assertions(5);

            const state = reward();

            await attribute("carl", await createCode(as("ada")), { steps: ["email_verified"] });
            await trusted("setAside", { reason: "same card", referredId: "carl" });
            await trusted("markStep", { referredId: "carl", step: "first_purchase" });

            await expect(counts(as("ada"))).resolves.toStrictEqual([0, 0, 1]);
            expect(state.calls).toHaveLength(0);
            await expect(trusted("bringBack", { referredId: "carl" })).resolves.toStrictEqual({ completed: true });

            await trusted("setAside", { referredId: "carl" });
            await trusted("bringBack", { referredId: "carl" });

            await expect(counts(as("ada"))).resolves.toStrictEqual([0, 1, 0]);
            expect(state.calls).toHaveLength(1);
        });
    });

    describe("reading", () => {
        it("pages the caller's own referrals without naming anybody", async () => {
            expect.assertions(5);

            const code = await createCode(as("ada"));

            await createCode(as("bob"));

            for (const referredId of ["secret-1", "secret-2", "secret-3"]) {
                // eslint-disable-next-line no-await-in-loop -- newest first is the order under test
                await attribute(referredId, code);
            }

            const first = await listMine(as("ada"), { numItems: 2 });
            const second = await listMine(as("ada"), { cursor: first.continueCursor, numItems: 2 });

            expect([first.page.length, first.isDone, second.page.length, second.isDone]).toStrictEqual([2, false, 1, true]);
            expect(JSON.stringify([first, second, await mine(as("ada"))])).not.toContain("secret");
            await expect(listMine(as("bob"))).resolves.toMatchObject({ page: [] });
            await expect(listMine(harness)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
            await expect(listMine(as("ada"), { numItems: 101 })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
        });

        it("adds a label only when the app opts in", async () => {
            expect.assertions(2);

            const firstPage = async (): Promise<Listed["page"]> => {
                const { page } = await listMine(as("ada"));

                return page;
            };

            await attribute("carl", await createCode(as("ada")));

            const [plain] = await firstPage();

            expect(plain).not.toHaveProperty("label");

            config.describeReferred = async (_context, referredId) => `C. (${referredId.length.toString()})`;

            const [labelled] = await firstPage();

            expect(labelled!.label).toBe("C. (4)");
        });

        it("refuses a shard that is not the root", async () => {
            expect.assertions(2);

            const tenant = await openHarness({ shardKey: "org-1" });

            await expect(createCode(tenant.withIdentity({ userId: "ada" }))).rejects.toMatchObject({ code: "FORBIDDEN" });
            await expect(trusted("recordStep", { referredId: "carl", step: "x" }, tenant)).rejects.toMatchObject({ code: "FORBIDDEN" });

            tenant.close();
        });
    });

    describe("erasure", () => {
        it("deletes a pending referral and detaches completed ones, keeping the referrer's count", async () => {
            expect.assertions(4);

            config.steps = ["paid"];

            const code = await createCode(as("ada"));

            await attribute("done-1", code, { steps: ["paid"] });
            await attribute("done-2", code, { steps: ["paid"] });
            await attribute("open", code);

            for (const subjectId of ["done-1", "done-2", "open"]) {
                // eslint-disable-next-line no-await-in-loop -- one deletion after another, as accounts are deleted
                await trusted("erase", { subjectId });
            }

            const left = await rows("referral_attributions");

            expect(left).toHaveLength(2);
            expect(JSON.stringify(left)).not.toMatch(/done-|open/u);
            await expect(counts(as("ada"))).resolves.toStrictEqual([0, 2, 0]);
            await expect(trusted("markStep", { referredId: "done-1", step: "paid" })).resolves.toStrictEqual({ completed: false, recorded: false });
        });

        it("erases a referrer in batches, and rewards nothing in between", async () => {
            expect.assertions(8);

            config.steps = ["paid"];

            const state = reward();
            const code = await createCode(as("ada"));

            for (let index = 0; index < 201; index += 1) {
                // eslint-disable-next-line no-await-in-loop -- the harness runs one transaction at a time
                await trusted("recordAttribution", { code, referredId: `r-${String(index)}` });
            }

            await expect(trusted("erase", { subjectId: "ada" })).resolves.toStrictEqual({ done: false });

            // A session that outlives the account asks for a code between two batches: it gets no fresh one.
            await expect(createCode(as("ada"))).resolves.toBe(code);
            await expect(checkCode(code)).resolves.toStrictEqual({ valid: false });

            const [survivor] = await rows("referral_attributions");

            await expect(trusted("markStep", { referredId: survivor!["referredId"], step: "paid" })).resolves.toStrictEqual({
                completed: false,
                recorded: true,
            });
            await expect(
                trusted("recordPayment", { amountMinor: 1000, currency: "EUR", eventKey: "p1", referredId: survivor!["referredId"] }),
            ).resolves.toStrictEqual({ outcome: "not_referred" });
            await expect(trusted("erase", { subjectId: "ada" })).resolves.toStrictEqual({ done: true });
            expect([...(await rows("referral_attributions")), ...(await rows("referral_codes"))]).toStrictEqual([]);
            expect(state.calls).toHaveLength(0);
        });
    });

    describe("commission", () => {
        const DAY = 24 * 60 * 60 * 1000;
        const pay = async (eventKey: string, amountMinor: number, extra: Args = {}): Promise<unknown> =>
            trusted("recordPayment", { amountMinor, currency: "EUR", eventKey, referredId: "carl", ...extra });
        const refund = async (eventKey: string, paymentKey: string, amountMinor: number): Promise<unknown> =>
            trusted("recordRefund", { amountMinor, eventKey, paymentKey });
        const balance = async (currency = "EUR"): Promise<unknown> => as("ada").query(functions["earnings"] as never, { currency } as never);

        beforeEach(async () => {
            config.commission = ({ amountMinor }) => Math.floor(amountMinor / 10);
            await attribute("carl", await createCode(as("ada")));
        });

        it("books each payment once, per currency whatever its case", async () => {
            expect.assertions(5);

            await expect(pay("p1", 1999)).resolves.toStrictEqual({ outcome: "recorded" });
            await expect(pay("p1", 1999)).resolves.toStrictEqual({ outcome: "duplicate" });

            await pay("p2", 1000, { currency: " eur " });
            await pay("p3", 5000, { currency: "usd" });

            await expect(balance()).resolves.toStrictEqual({ balanceMinor: 299, currency: "EUR" });
            await expect(balance("usd")).resolves.toStrictEqual({ balanceMinor: 500, currency: "USD" });
            await expect(rows("referral_commissions")).resolves.toHaveLength(3);
        });

        it("takes back the refunded share, in parts that add up to the whole and no further", async () => {
            expect.assertions(7);

            await pay("p1", 1000);
            await pay("p2", 1000);

            await expect(refund("r1", "p1", 333)).resolves.toStrictEqual({ outcome: "recorded" });
            await expect(balance()).resolves.toMatchObject({ balanceMinor: 167 });
            await expect(refund("r1", "p1", 333)).resolves.toStrictEqual({ outcome: "duplicate" });

            await refund("r2", "p1", 333);
            await refund("r3", "p1", 334);

            await expect(balance()).resolves.toMatchObject({ balanceMinor: 100 });
            await expect(refund("r4", "p1", 1000)).resolves.toStrictEqual({ outcome: "nothing_reversed" });
            await expect(refund("r5", "unheard-of", 1000)).resolves.toStrictEqual({ outcome: "unknown_payment" });

            // A provider that names the refund after its payment.
            await refund("p2", "p2", 1000);

            await expect(balance()).resolves.toMatchObject({ balanceMinor: 0 });
        });

        it("tells the rule when the subject first earned, so a period can end", async () => {
            expect.assertions(5);

            const starts: number[] = [];

            config.commission = ({ amountMinor, firstEarnedAt, paidAt }) => {
                starts.push(firstEarnedAt);

                return paidAt < firstEarnedAt + 90 * DAY ? Math.floor(amountMinor / 10) : 0;
            };

            await expect(pay("p1", 1000, { paidAt: NOW })).resolves.toStrictEqual({ outcome: "recorded" });
            await expect(pay("p2", 1000, { paidAt: NOW + 89 * DAY })).resolves.toStrictEqual({ outcome: "recorded" });
            await expect(pay("p3", 1000, { paidAt: NOW + 90 * DAY })).resolves.toStrictEqual({ outcome: "nothing_earned" });

            // An earlier payment that is delivered late moves the start back.
            await pay("p4", 1000, { paidAt: NOW - 10 * DAY });

            expect(starts.at(-1)).toBe(NOW - 10 * DAY);

            await expect(pay("p5", 1000, { paidAt: NOW + 85 * DAY })).resolves.toStrictEqual({ outcome: "nothing_earned" });
        });

        it("earns nothing without a rule, for a stranger, or on a referral that is pending or set aside", async () => {
            expect.assertions(5);

            await trusted("setAside", { referredId: "carl" });

            await expect(pay("p1", 1000)).resolves.toStrictEqual({ outcome: "not_completed" });

            await trusted("bringBack", { referredId: "carl" });
            config.steps = ["first_purchase"];
            await attribute("dora", await createCode(as("ada")));

            await expect(pay("p2", 1000, { referredId: "dora" })).resolves.toStrictEqual({ outcome: "not_completed" });
            await expect(pay("p3", 1000, { referredId: "nobody" })).resolves.toStrictEqual({ outcome: "not_referred" });

            delete config.commission;

            await expect(pay("p4", 1000)).resolves.toStrictEqual({ outcome: "nothing_earned" });
            await expect(rows("referral_commissions")).resolves.toStrictEqual([]);
        });

        it.each([10.5, -1, 1001, Number.NaN])("refuses a rule that returns %s for a payment of 1000", async (result) => {
            expect.assertions(2);

            config.commission = () => result;

            await expect(pay("p1", 1000)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
            await expect(rows("referral_commissions")).resolves.toStrictEqual([]);
        });

        it("pages the caller's own rows, newest first, without the payment or the payer", async () => {
            expect.assertions(4);

            await pay("secret-1", 1000);
            await pay("secret-2", 3000);
            await refund("secret-3", "secret-1", 1000);

            const list = async (on: Harness): Promise<{ page: { balanceMinor: number }[] }> =>
                on.query(functions["listCommissions"] as never, { currency: "EUR", paginationOpts: { numItems: 10 } } as never);
            const { page } = await list(as("ada"));

            // Every row carries the same clock: the order is the ledger's own.
            expect(page.map((row) => row.balanceMinor)).toStrictEqual([300, 400, 100]);
            expect(JSON.stringify(page)).not.toMatch(/secret|carl/u);
            await expect(list(as("bob"))).resolves.toMatchObject({ page: [] });
            await expect(list(harness)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
        });

        it("keeps the ledger when either side is erased, books a late refund and no new payment", async () => {
            expect.assertions(4);

            await pay("p1", 1000);
            await trusted("erase", { subjectId: "carl" });

            await expect(pay("p2", 1000)).resolves.toStrictEqual({ outcome: "not_referred" });

            await trusted("erase", { subjectId: "ada" });

            await expect(refund("r1", "p1", 1000)).resolves.toStrictEqual({ outcome: "recorded" });

            const ledger = await rows("referral_commissions");

            expect(ledger.map((row) => row["balanceMinor"])).toStrictEqual([100, 0]);
            expect(JSON.stringify(ledger)).not.toContain("carl");
        });

        it("balances to the sum of its rows and never takes back more than was earned, over any history", async () => {
            expect.assertions(1);

            const event = record({
                amount: integer({ max: 5000, min: 1 }),
                key: constantFrom("e1", "e2", "e3", "e4"),
                payment: constantFrom("e1", "e2", "e3", "e4"),
                refund: boolean(),
            });
            const history = assertProperty(
                asyncProperty(array(event, { maxLength: 30 }), async (events) => {
                    harness.close();
                    harness = await openHarness();
                    await attribute("carl", await createCode(as("ada")));

                    for (const { amount, key, payment, refund: isRefund } of events) {
                        // eslint-disable-next-line no-await-in-loop -- a history is a sequence
                        await (isRefund ? refund(key, payment, amount) : pay(key, amount));
                    }

                    const ledger = await rows("referral_commissions");
                    const sum = (entries: Args[]): number => entries.reduce((total, row) => total + (row["amountMinor"] as number), 0);
                    const heldPerPayment = ledger
                        .filter((row) => row["kind"] === "earned")
                        .map((row) => sum(ledger.filter((entry) => entry === row || entry["reverses"] === row["eventKey"])));
                    const eventKeys = new Set(ledger.map((row) => `${String(row["kind"])}:${String(row["eventKey"])}`));

                    const held = (await balance()) as { balanceMinor: number };

                    return held.balanceMinor === sum(ledger) && heldPerPayment.every((left) => left >= 0) && eventKeys.size === ledger.length;
                }),
                { numRuns: 60 },
            );

            await expect(history).resolves.toBeUndefined();
        });
    });

    it("keeps the counts equal to the rows and rewards each referral at most once, over any history", async () => {
        expect.assertions(1);

        const subject = constantFrom("s1", "s2", "s3");
        const operation = oneof(
            record({ code: constantFrom("ada", "bob"), kind: constant("attribute" as const), subject }),
            record({ kind: constant("markStep" as const), step: constantFrom("a", "b"), subject }),
            record({ kind: constantFrom("setAside" as const, "bringBack" as const, "erase" as const, "complete" as const), subject }),
            record({ broken: boolean(), kind: constant("reward" as const) }),
        );

        config.steps = ["a", "b"];

        const history = assertProperty(
            asyncProperty(array(operation, { maxLength: 25 }), async (steps) => {
                harness.close();
                harness = await openHarness();

                const state = reward();
                const codes = { ada: await createCode(as("ada")), bob: await createCode(as("bob")) };

                for (const step of steps) {
                    if (step.kind === "reward") {
                        state.broken = step.broken;
                        continue;
                    }

                    const referredId = step.subject;
                    const calls = {
                        attribute: () => attribute(referredId, codes[(step as { code: "ada" | "bob" }).code]),
                        bringBack: () => trusted("bringBack", { referredId }),
                        complete: () => trusted("complete", { referredId }),
                        erase: () => trusted("erase", { subjectId: referredId }),
                        markStep: () => trusted("markStep", { referredId, step: (step as { step: string }).step }),
                        setAside: () => trusted("setAside", { referredId }),
                    };

                    // A broken reward and an unknown subject throw: what matters is the state they leave.
                    // eslint-disable-next-line no-await-in-loop -- a history is a sequence
                    await calls[step.kind]().catch(() => undefined);

                    // eslint-disable-next-line no-await-in-loop -- the invariant holds after every step
                    const attributions = await rows("referral_attributions");

                    for (const referrerId of ["ada", "bob"]) {
                        const held = ["pending", "completed", "set_aside"].map(
                            (status) => attributions.filter((row) => row["referrerId"] === referrerId && row["status"] === status).length,
                        );

                        // eslint-disable-next-line no-await-in-loop -- see above
                        if (JSON.stringify(await counts(as(referrerId))) !== JSON.stringify(held)) {
                            return false;
                        }
                    }

                    // eslint-disable-next-line no-await-in-loop -- see above
                    const credits = await rows("credits");
                    const rewarded = new Set(credits.map((row) => row["key"]));
                    const completed = attributions.filter((row) => typeof row["completedAt"] === "number");

                    // A completed row outlives every operation here, so the rewards are exactly the completed rows.
                    if (credits.length !== completed.length || !completed.every((row) => rewarded.has(row["_id"]))) {
                        return false;
                    }
                }

                return true;
            }),
            { numRuns: 60 },
        );

        await expect(history).resolves.toBeUndefined();
    });
});
