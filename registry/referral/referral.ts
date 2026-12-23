/**
 * Referral functions — added by `lunora registry add referral`.
 *
 * This file is YOURS: a normal Lunora module copied into your project. Codegen
 * surfaces the public functions as `api.referral.*` and the trusted ones as
 * `internal.referral.*`. What your programme does lives in `./config`.
 *
 * Three rules hold everywhere below:
 *
 *   1. **Everything runs on the root shard** (see `./schema` for why). A client passes no
 *      `shardKey`, Worker code calls through `createShardClient(env.SHARD, { shardKey: "__root__" })`,
 *      and a call on another shard is refused.
 *   2. **Only trusted server code says that something happened.** Attribution,
 *      steps, blocking and erasure are `internal*`; a client reads its own
 *      referrals, asks for its own code, and checks whether a code is usable.
 *   3. **What happened is committed before it is rewarded.** `attribute` and
 *      `markStep` record in one transaction and complete in a second, so an
 *      `onCompleted` that throws costs a retry and never the sign-up or the step.
 */
import { LunoraError } from "@lunora/errors";
import { createDbStore, rateLimit, RateLimiter } from "@lunora/ratelimit";
import { definePolicies, definePolicy, rls } from "@lunora/server";

import type { Id, MutationCtx, QueryCtx } from "#lunora/_generated/server.js";
import { internalAction, internalMutation, mutation, query, v } from "#lunora/_generated/server.js";

import { ratelimitPolicies } from "../ratelimit/policies";
import { referralConfig } from "./config";

/** The shard that holds the tables: where a call without a `shardKey` lands. */
const ROOT_SHARD = "__root__";

type Status = "completed" | "pending" | "set_aside";

/** A `referral_attributions` row. An empty optional column reads back as `null` or is absent. */
interface Attribution {
    _id: Id<"referral_attributions">;
    completedAt?: number | null;
    createdAt: number;
    referredId?: string | null;
    referrerId: string;
    status: Status;
    steps: Record<string, number>;
}

/** A `referral_codes` row. */
interface Code {
    _id: Id<"referral_codes">;
    blockedAt?: number | null;
    code: string;
    completed: number;
    erasingAt?: number | null;
    pending: number;
    referrerId: string;
    setAside: number;
}

/** A `referral_commissions` row. */
interface Commission {
    _id: Id<"referral_commissions">;
    amountMinor: number;
    at: number;
    attributionId: string;
    balanceMinor: number;
    currency: string;
    kind: "earned" | "reversed";
    paymentMinor?: number | null;
    referrerId: string;
    refundedMinor?: number | null;
    seq: number;
}

/** The count on the code's row that a status is counted in. */
const COUNT_OF = { completed: "completed", pending: "pending", set_aside: "setAside" } as const satisfies Record<Status, keyof Code>;

/*
 * Codes: 12 characters of 5 random bits each. Lower case without `i`, `l`, `o` and `u`, so a
 * code survives being read aloud or typed, and never ends in a character a mail client drops
 * from a link. 32 symbols divide 256, so every one is equally likely.
 */
const CODE_ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";
const CODE_LENGTH = 12;
const CODE_PATTERN = new RegExp(`^[${CODE_ALPHABET}]{${String(CODE_LENGTH)}}$`, "u");

const newCode = (): string =>
    Array.from(crypto.getRandomValues(new Uint8Array(CODE_LENGTH)), (byte) => CODE_ALPHABET.charAt(byte % CODE_ALPHABET.length)).join("");

/** The most referrals one page of `listMine` may ask for. */
const PAGE_MAX = 100;

/** How many referrals of an erased referrer one `erase` call removes. */
const ERASE_BATCH = 200;

const subjectId = v.string().max(256);

/** The caller's own subject inside a policy; `undefined` for an anonymous caller, who owns nothing. */
const ownSubject = (auth: { identity?: Record<string, unknown> | null; userId?: string | null }): string | undefined =>
    auth.userId ? referralConfig.referrer({ identity: auth.identity ?? null, userId: auth.userId }) : undefined;

/** The read predicate of every table: the caller's own rows, or none. */
const ownRows = (auth: Parameters<typeof ownSubject>[0]): { referrerId: string } | false => {
    const referrerId = ownSubject(auth);

    return referrerId === undefined ? false : { referrerId };
};

/**
 * What a signed-in referrer may touch, so a `.rls("required")` schema serves the item. The
 * handlers check the same first, so these refuse only what an edit to one lets through.
 * Tables are spelled as literals: codegen reads policy tables from the AST.
 */
export const referralPolicies = definePolicies([
    definePolicy({ on: "read", table: "referral_codes", when: ({ auth }) => ownRows(auth) }),
    definePolicy({
        on: "insert",
        table: "referral_codes",
        when: ({ auth, row }) => ownSubject(auth) !== undefined && row?.["referrerId"] === ownSubject(auth),
    }),
    definePolicy({ on: "read", table: "referral_attributions", when: ({ auth }) => ownRows(auth) }),
    definePolicy({ on: "read", table: "referral_commissions", when: ({ auth }) => ownRows(auth) }),
]);

/** `checkCode`'s grant: it looks up a code nobody has signed in for, and answers yes or no. */
const lookupPolicies = definePolicies([definePolicy({ on: "read", table: "referral_codes", when: () => true })]);

/**
 * The trusted functions' grant. They are internal and act for no signed-in caller, about
 * whichever subject signed up, paid or was deleted, so there is nobody to scope to. No client
 * reaches them, which is what keeps this from being a public write.
 */
const trustedPolicies = definePolicies([
    definePolicy({ on: "read", table: "referral_codes", when: () => true }),
    definePolicy({ on: "update", table: "referral_codes", when: () => true }),
    definePolicy({ on: "delete", table: "referral_codes", when: () => true }),
    definePolicy({ on: "read", table: "referral_attributions", when: () => true }),
    definePolicy({ on: "insert", table: "referral_attributions", when: () => true }),
    definePolicy({ on: "update", table: "referral_attributions", when: () => true }),
    definePolicy({ on: "delete", table: "referral_attributions", when: () => true }),
    // No delete: nothing here takes a row out of the ledger.
    definePolicy({ on: "read", table: "referral_commissions", when: () => true }),
    definePolicy({ on: "insert", table: "referral_commissions", when: () => true }),
    definePolicy({ on: "update", table: "referral_commissions", when: () => true }),
]);

const limits = {
    checkCode: { kind: "token bucket", period: 60_000, rate: referralConfig.limits.checkCode },
    createCode: { kind: "token bucket", period: 60_000, rate: referralConfig.limits.createCode },
} as const;

/** Over the durable `ratelimit_buckets` table the `ratelimit` item declares. */
const limiter = (ctx: MutationCtx): RateLimiter<keyof typeof limits> =>
    new RateLimiter<keyof typeof limits>({ config: limits, store: createDbStore({ db: ctx.db as never, table: "ratelimit_buckets" }) });

const requireRoot = (ctx: MutationCtx | QueryCtx): void => {
    if (ctx.shardKey !== ROOT_SHARD) {
        throw new LunoraError("FORBIDDEN", 'referrals live on the root shard — call this without a shardKey, or with "__root__" from createShardClient');
    }
};

/** The subject the caller refers as, or a thrown error. */
const requireReferrer = async (ctx: MutationCtx | QueryCtx): Promise<string> => {
    requireRoot(ctx);

    const { userId } = ctx.auth;

    if (!userId) {
        throw new LunoraError("UNAUTHORIZED", "not signed in");
    }

    const referrerId = ownSubject({ identity: (await ctx.auth.getIdentity()) as Record<string, unknown> | null, userId });

    if (referrerId === undefined) {
        throw new LunoraError("FORBIDDEN", "this caller cannot refer");
    }

    return referrerId;
};

const codeOf = async (ctx: MutationCtx | QueryCtx, referrerId: string): Promise<Code | null> =>
    (await ctx.db
        .query("referral_codes")
        .withIndex("byReferrer", (q) => q.eq("referrerId", referrerId))
        .first()) as unknown as Code | null;

/** The row of a code that records referrals: known, not blocked and not being erased. Typed codes match whatever their case. */
const usableCode = async (ctx: MutationCtx | QueryCtx, given: string): Promise<Code | null> => {
    const code = given.trim().toLowerCase();

    if (!CODE_PATTERN.test(code)) {
        return null;
    }

    const row = (await ctx.db
        .query("referral_codes")
        .withIndex("byCode", (q) => q.eq("code", code))
        .first()) as unknown as Code | null;

    return row && !row.blockedAt && !row.erasingAt ? row : null;
};

const attributionOf = async (ctx: MutationCtx | QueryCtx, referredId: string): Promise<Attribution | null> =>
    (await ctx.db
        .query("referral_attributions")
        .withIndex("byReferred", (q) => q.eq("referredId", referredId))
        .first()) as unknown as Attribution | null;

const requireAttribution = async (ctx: MutationCtx, referredId: string): Promise<Attribution> => {
    const row = await attributionOf(ctx, referredId);

    if (!row) {
        throw new LunoraError("NOT_FOUND", "nobody referred this subject");
    }

    return row;
};

/** Move one referral between the counts on its referrer's code: out of `from`, into `to`. */
const recount = async (ctx: MutationCtx, referrerId: string, from: Status | undefined, to: Status | undefined): Promise<void> => {
    const row = await codeOf(ctx, referrerId);

    if (!row) {
        return;
    }

    await ctx.db.patch("referral_codes", row._id, {
        ...(from === undefined ? {} : { [COUNT_OF[from]]: row[COUNT_OF[from]] - 1 }),
        ...(to === undefined ? {} : { [COUNT_OF[to]]: row[COUNT_OF[to]] + 1 }),
    });
};

/** When a step was first done. An own-property read: a step may be named like something every object inherits. */
const stepDoneAt = (row: Attribution, step: string): number | undefined => (Object.hasOwn(row.steps, step) ? row.steps[step] : undefined);

/** The step names of `names` that the programme lists; a name it does not list is logged and dropped. */
const listedSteps = (ctx: MutationCtx, names: ReadonlyArray<string>): string[] =>
    names.filter((name) => {
        const listed = referralConfig.steps.includes(name);

        if (!listed) {
            ctx.log.warn("referral.unknown_step", { step: name });
        }

        return listed;
    });

/**
 * Complete a pending referral whose steps are all done, and reward it. The ONE place that
 * writes `completedAt`: it is written with the reward in one transaction and never cleared,
 * which is what makes `onCompleted` run once however often a step is delivered.
 */
const completeIfDone = async (ctx: MutationCtx, row: Attribution): Promise<boolean> => {
    const { referredId, referrerId } = row;

    if (row.status !== "pending" || row.completedAt || !referredId || referralConfig.steps.some((step) => stepDoneAt(row, step) === undefined)) {
        return false;
    }

    // The referrer is being erased: their rows go in batches, and nothing is earned meanwhile.
    const code = await codeOf(ctx, referrerId);

    if (!code || code.erasingAt) {
        return false;
    }

    const completedAt = ctx.now;

    await ctx.db.patch("referral_attributions", row._id, { completedAt, status: "completed" });
    await recount(ctx, referrerId, "pending", "completed");
    await referralConfig.onCompleted?.(ctx, { attributionId: String(row._id), completedAt, referredId, referrerId });

    ctx.log.info("referral.completed", { attributionId: String(row._id) });

    return true;
};

/*
 * The two mutations the actions below compose, as the references `internal.referral.*` holds.
 * Spelled out because this file is one of the modules `_generated/internal` is typed from. The
 * `referral` in them is this file's place, `lunora/referral/index.ts`: change it if you move the file.
 */
interface MutationReference<TArgs, TResult> {
    readonly __lunoraPhantom?: { args: TArgs; kind: "mutation"; returns: TResult };
    readonly __lunoraRef: string;
}

const recordAttributionReference: MutationReference<{ code: string; referredId: string; selfIds?: string[]; steps?: string[] }, { attributed: boolean }> = {
    __lunoraRef: "referral:recordAttribution",
};
const recordStepReference: MutationReference<{ referredId: string; step: string }, { recorded: boolean }> = { __lunoraRef: "referral:recordStep" };
const completeReference: MutationReference<{ referredId: string }, { completed: boolean }> = { __lunoraRef: "referral:complete" };

/** The caller's referral code, made on the first call and the same one ever after. */
export const createCode = mutation
    // Before the limiter: its store writes `ratelimit_buckets` through whatever `ctx.db` it is handed.
    .use(rls(referralPolicies))
    .use(rls(ratelimitPolicies))
    .use(rateLimit(limiter, "createCode", { key: (ctx) => ctx.auth.userId ?? ctx.ip ?? "anon" }))
    .mutation(async ({ ctx }): Promise<{ code: string }> => {
        const referrerId = await requireReferrer(ctx);
        const existing = await codeOf(ctx, referrerId);

        if (existing) {
            return { code: existing.code };
        }

        // 60 random bits: a clash is not expected, and the unique index refuses one.
        const code = newCode();

        await ctx.db.insert("referral_codes", { code, completed: 0, createdAt: ctx.now, pending: 0, referrerId, setAside: 0 });

        return { code };
    });

/**
 * Whether a code records referrals, for the page a referral link opens. It never says whose
 * code it is. A mutation because the limiter counts every lookup, right or wrong.
 */
export const checkCode = mutation
    .input({ code: v.string().max(64) })
    .use(rls(lookupPolicies))
    .use(rls(ratelimitPolicies))
    .use(rateLimit(limiter, "checkCode", { key: (ctx) => ctx.ip ?? "anon" }))
    .mutation(async ({ args: { code }, ctx }): Promise<{ valid: boolean }> => {
        requireRoot(ctx);

        return { valid: (await usableCode(ctx, code)) !== null };
    });

/** The caller's code and how many referrals it brought; `null` before {@link createCode}. */
export const mine = query
    .use(rls(referralPolicies))
    .query(async ({ ctx }): Promise<{ blocked: boolean; code: string; completed: number; pending: number; setAside: number } | null> => {
        const row = await codeOf(ctx, await requireReferrer(ctx));

        return row && { blocked: Boolean(row.blockedAt), code: row.code, completed: row.completed, pending: row.pending, setAside: row.setAside };
    });

const requirePageSize = (numItems: number): void => {
    if (!Number.isInteger(numItems) || numItems < 1 || numItems > PAGE_MAX) {
        throw new LunoraError("VALIDATION_ERROR", `numItems must be a whole number from 1 to ${String(PAGE_MAX)}`);
    }
};

const pageCursor = v.optional(v.union(v.string(), v.null()));

/**
 * The caller's referrals, newest first, for `usePaginatedQuery`: when, how far, and nothing
 * about whom. `label` is there only when the app opts in with `describeReferred`.
 */
export const listMine = query
    .input({ paginationOpts: v.object({ cursor: pageCursor, endCursor: pageCursor, numItems: v.number() }) })
    .use(rls(referralPolicies))
    .query(
        async ({
            args: { paginationOpts },
            ctx,
        }): Promise<{
            continueCursor: string | null;
            isDone: boolean;
            page: {
                completedAt: number | null;
                createdAt: number;
                id: string;
                label?: string;
                status: "completed" | "pending" | "set_aside";
                steps: { doneAt: number | null; name: string }[];
            }[];
            splitCursor?: string | null;
            splitRequired?: boolean;
        }> => {
            const referrerId = await requireReferrer(ctx);

            requirePageSize(paginationOpts.numItems);

            const result = await ctx.db
                .query("referral_attributions")
                .withIndex("byReferrer", (q) => q.eq("referrerId", referrerId))
                .order("desc")
                .paginate(paginationOpts);

            const page = await Promise.all(
                (result.page as unknown as Attribution[]).map(async (row) => {
                    const label = row.referredId ? await referralConfig.describeReferred?.(ctx, row.referredId) : undefined;

                    return {
                        completedAt: row.completedAt ?? null,
                        createdAt: row.createdAt,
                        id: String(row._id),
                        ...(label === undefined ? {} : { label }),
                        status: row.status,
                        steps: referralConfig.steps.map((name) => {
                            return { doneAt: stepDoneAt(row, name) ?? null, name };
                        }),
                    };
                }),
            );

            return { ...result, page };
        },
    );

/**
 * Record who referred a new user or organisation. Call it once, when the subject is created.
 *
 * `selfIds` names other ids the referred subject stands for, so nobody refers themselves
 * across subjects: for a new organisation, its creator and the organisations they belong to.
 * `steps` are those already done at sign-up (an OAuth provider vouched for the e-mail).
 *
 * A code that is unknown, blocked or the subject's own records nothing, and a subject is
 * attributed once. It answers instead of throwing, and a failing `onCompleted` is logged
 * and leaves the referral pending for {@link complete}, because no sign-up is sent twice.
 */
export const attribute = internalAction
    .input({ code: v.string(), referredId: subjectId, selfIds: v.optional(v.array(subjectId)), steps: v.optional(v.array(v.string())) })
    .action(async ({ args, ctx }): Promise<{ attributed: boolean; completed: boolean }> => {
        const { attributed } = await ctx.runMutation(recordAttributionReference, args);

        if (!attributed) {
            return { attributed, completed: false };
        }

        try {
            const { completed } = await ctx.runMutation(completeReference, { referredId: args.referredId });

            return { attributed, completed };
        } catch (error) {
            ctx.log.error("referral.complete_failed", { message: error instanceof Error ? error.message : String(error), referredId: args.referredId });

            return { attributed, completed: false };
        }
    });

/**
 * Mark a step of a referred subject as done. Safe to call for a subject nobody referred and
 * to call again: only the first delivery counts. It throws when `onCompleted` does, after the
 * step is recorded, so a webhook that is redelivered tries the reward again.
 */
export const markStep = internalAction
    .input({ referredId: subjectId, step: v.string() })
    .action(async ({ args, ctx }): Promise<{ completed: boolean; recorded: boolean }> => {
        const { recorded } = await ctx.runMutation(recordStepReference, args);
        const { completed } = await ctx.runMutation(completeReference, { referredId: args.referredId });

        return { completed, recorded };
    });

/** The recording half of {@link attribute}. Call it, then {@link complete}, from a mutation of your own that creates the subject. */
export const recordAttribution = internalMutation
    .input({ code: v.string(), referredId: subjectId, selfIds: v.optional(v.array(subjectId)), steps: v.optional(v.array(v.string())) })
    .use(rls(trustedPolicies))
    .mutation(async ({ args: { code, referredId, selfIds = [], steps = [] }, ctx }): Promise<{ attributed: boolean }> => {
        requireRoot(ctx);

        const referrer = await usableCode(ctx, code);

        if (!referrer || [referredId, ...selfIds].includes(referrer.referrerId) || (await attributionOf(ctx, referredId))) {
            return { attributed: false };
        }

        await ctx.db.insert("referral_attributions", {
            code: referrer.code,
            createdAt: ctx.now,
            referredId,
            referrerId: referrer.referrerId,
            status: "pending",
            steps: Object.fromEntries(listedSteps(ctx, steps).map((step) => [step, ctx.now])),
        });
        await recount(ctx, referrer.referrerId, undefined, "pending");

        return { attributed: true };
    });

/** The recording half of {@link markStep}. Call it, then {@link complete}, from a mutation of your own. */
export const recordStep = internalMutation
    .input({ referredId: subjectId, step: v.string() })
    .use(rls(trustedPolicies))
    .mutation(async ({ args: { referredId, step }, ctx }): Promise<{ recorded: boolean }> => {
        requireRoot(ctx);

        const row = await attributionOf(ctx, referredId);

        if (!row || listedSteps(ctx, [step]).length === 0 || stepDoneAt(row, step) !== undefined) {
            return { recorded: false };
        }

        await ctx.db.patch("referral_attributions", row._id, { steps: { ...row.steps, [step]: ctx.now } });

        return { recorded: true };
    });

/**
 * Complete a referral whose steps are all done and run `onCompleted`, once. {@link attribute}
 * and {@link markStep} call it for you. Call it yourself to retry a reward that threw, or for
 * a pending referral that a shorter `steps` list has made complete.
 */
export const complete = internalMutation
    .input({ referredId: subjectId })
    .use(rls(trustedPolicies))
    .mutation(async ({ args: { referredId }, ctx }): Promise<{ completed: boolean }> => {
        requireRoot(ctx);

        const row = await attributionOf(ctx, referredId);

        return { completed: row !== null && (await completeIfDone(ctx, row)) };
    });

/** ISO 4217 as the ledger stores it, so `usd` and `USD` are one balance. */
const toCurrency = (given: string): string => {
    const currency = given.trim().toUpperCase();

    if (!/^[A-Z]{3}$/u.test(currency)) {
        throw new LunoraError("VALIDATION_ERROR", "currency must be a three-letter ISO 4217 code");
    }

    return currency;
};

const requireAmount = (amountMinor: number): void => {
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
        throw new LunoraError("VALIDATION_ERROR", "amountMinor must be a whole number of minor units above 0");
    }
};

const commissionOfEvent = async (ctx: MutationCtx, kind: "earned" | "reversed", eventKey: string): Promise<Commission | null> =>
    (await ctx.db
        .query("referral_commissions")
        .withIndex("byEvent", (q) => q.eq("kind", kind).eq("eventKey", eventKey))
        .first()) as unknown as Commission | null;

/** The newest ledger row of a referrer in one currency: the one that holds the balance. */
const latestCommission = async (ctx: MutationCtx | QueryCtx, referrerId: string, currency: string): Promise<Commission | null> =>
    (await ctx.db
        .query("referral_commissions")
        .withIndex("byReferrer", (q) => q.eq("referrerId", referrerId).eq("currency", currency))
        .order("desc")
        .first()) as unknown as Commission | null;

/** Where the next ledger row goes, and the balance it leaves. */
const nextEntry = async (ctx: MutationCtx, referrerId: string, currency: string, amountMinor: number): Promise<{ balanceMinor: number; seq: number }> => {
    const latest = await latestCommission(ctx, referrerId, currency);

    return { balanceMinor: (latest?.balanceMinor ?? 0) + amountMinor, seq: (latest?.seq ?? 0) + 1 };
};

/**
 * Book what a payment of a referred subject earns its referrer, once per `eventKey` (the
 * payment's own id). Call it for every payment, AFTER the {@link markStep} it stands for: a
 * referral that is not completed earns nothing, and the outcome says so.
 */
export const recordPayment = internalMutation
    .input({
        amountMinor: v.number(),
        currency: v.string().max(8),
        eventKey: v.string().max(256),
        paidAt: v.optional(v.number()),
        referredId: subjectId,
    })
    .use(rls(trustedPolicies))
    .mutation(async ({ args, ctx }): Promise<{ outcome: "duplicate" | "not_completed" | "not_referred" | "nothing_earned" | "recorded" }> => {
        requireRoot(ctx);
        requireAmount(args.amountMinor);

        const currency = toCurrency(args.currency);
        const { amountMinor: paymentMinor, eventKey, paidAt = ctx.now, referredId } = args;

        if (await commissionOfEvent(ctx, "earned", eventKey)) {
            return { outcome: "duplicate" };
        }

        const row = await attributionOf(ctx, referredId);
        const code = row && (await codeOf(ctx, row.referrerId));

        // No code, or one being erased: the referrer is gone and earns nothing more.
        if (!row || !code || code.erasingAt) {
            return { outcome: "not_referred" };
        }

        if (row.status !== "completed" || !row.completedAt) {
            return { outcome: "not_completed" };
        }

        const attributionId = String(row._id);
        const first = (await ctx.db
            .query("referral_commissions")
            .withIndex("byAttribution", (q) => q.eq("attributionId", attributionId).eq("kind", "earned"))
            .first()) as unknown as Commission | null;
        const amountMinor =
            referralConfig.commission?.(
                { amountMinor: paymentMinor, currency, firstEarnedAt: Math.min(first?.at ?? paidAt, paidAt), paidAt },
                { attributionId, completedAt: row.completedAt, referredId, referrerId: row.referrerId },
            ) ?? 0;

        if (!Number.isSafeInteger(amountMinor) || amountMinor < 0 || amountMinor > paymentMinor) {
            throw new LunoraError("VALIDATION_ERROR", "commission() must return a whole number from 0 to the payment");
        }

        if (amountMinor === 0) {
            return { outcome: "nothing_earned" };
        }

        await ctx.db.insert("referral_commissions", {
            ...(await nextEntry(ctx, row.referrerId, currency, amountMinor)),
            amountMinor,
            at: paidAt,
            attributionId,
            currency,
            eventKey,
            kind: "earned",
            paymentMinor,
            referrerId: row.referrerId,
            refundedMinor: 0,
        });

        return { outcome: "recorded" };
    });

/**
 * Take back the share of a commission that a refund or a chargeback took of its payment, once
 * per `eventKey` (the refund's own id). `paymentKey` is the `eventKey` the payment was recorded
 * with. It finds the payment by that alone, so it works after either side was erased.
 *
 * Shares add up over all refunds of a payment, rounded in the referrer's favour until the
 * payment is refunded in full, and never take back more than it earned.
 */
export const recordRefund = internalMutation
    .input({ amountMinor: v.number(), eventKey: v.string().max(256), paymentKey: v.string().max(256), refundedAt: v.optional(v.number()) })
    .use(rls(trustedPolicies))
    .mutation(
        async ({
            args: { amountMinor, eventKey, paymentKey, refundedAt },
            ctx,
        }): Promise<{ outcome: "duplicate" | "nothing_reversed" | "recorded" | "unknown_payment" }> => {
            requireRoot(ctx);
            requireAmount(amountMinor);

            if (await commissionOfEvent(ctx, "reversed", eventKey)) {
                return { outcome: "duplicate" };
            }

            const earned = await commissionOfEvent(ctx, "earned", paymentKey);

            if (!earned?.paymentMinor) {
                return { outcome: "unknown_payment" };
            }

            const { paymentMinor, referrerId } = earned;
            const before = earned.refundedMinor ?? 0;
            const after = Math.min(paymentMinor, before + amountMinor);
            // BigInt: the product of two amounts can pass what a double holds exactly.
            const shareOf = (refunded: number): number => Number((BigInt(earned.amountMinor) * BigInt(refunded)) / BigInt(paymentMinor));
            const reversed = shareOf(after) - shareOf(before);

            // The row is written for a share of 0 too: it is what makes this refund's second delivery a duplicate.
            await ctx.db.patch("referral_commissions", earned._id, { refundedMinor: after });
            await ctx.db.insert("referral_commissions", {
                ...(await nextEntry(ctx, referrerId, earned.currency, -reversed)),
                // Not `-reversed`: that is -0 for a share of 0.
                amountMinor: 0 - reversed,
                at: refundedAt ?? ctx.now,
                attributionId: earned.attributionId,
                currency: earned.currency,
                eventKey,
                kind: "reversed",
                referrerId,
                reverses: paymentKey,
            });

            return { outcome: reversed === 0 ? "nothing_reversed" : "recorded" };
        },
    );

/** What the caller earned in one currency, less what refunds took back. */
export const earnings = query
    .input({ currency: v.string().max(8) })
    .use(rls(referralPolicies))
    .query(async ({ args, ctx }): Promise<{ balanceMinor: number; currency: string }> => {
        const referrerId = await requireReferrer(ctx);
        const currency = toCurrency(args.currency);
        const latest = await latestCommission(ctx, referrerId, currency);

        return { balanceMinor: latest?.balanceMinor ?? 0, currency };
    });

/** The caller's ledger in one currency, newest first, for `usePaginatedQuery`. It names neither the payer nor the payment. */
export const listCommissions = query
    .input({ currency: v.string().max(8), paginationOpts: v.object({ cursor: pageCursor, endCursor: pageCursor, numItems: v.number() }) })
    .use(rls(referralPolicies))
    .query(
        async ({
            args: { currency, paginationOpts },
            ctx,
        }): Promise<{
            continueCursor: string | null;
            isDone: boolean;
            page: { amountMinor: number; at: number; attributionId: string; balanceMinor: number; id: string; kind: "earned" | "reversed" }[];
            splitCursor?: string | null;
            splitRequired?: boolean;
        }> => {
            const referrerId = await requireReferrer(ctx);

            requirePageSize(paginationOpts.numItems);

            const result = await ctx.db
                .query("referral_commissions")
                .withIndex("byReferrer", (q) => q.eq("referrerId", referrerId).eq("currency", toCurrency(currency)))
                .order("desc")
                .paginate(paginationOpts);

            return {
                ...result,
                page: (result.page as unknown as Commission[]).map(({ _id, amountMinor, at, attributionId, balanceMinor, kind }) => {
                    return { amountMinor, at, attributionId, balanceMinor, id: String(_id), kind };
                }),
            };
        },
    );

/** Block a referrer's code, or unblock it. A blocked code records no new referral; the ones it has go on. */
export const setCodeBlocked = internalMutation
    .input({ blocked: v.boolean(), referrerId: subjectId })
    .use(rls(trustedPolicies))
    .mutation(async ({ args: { blocked, referrerId }, ctx }): Promise<void> => {
        requireRoot(ctx);

        const row = await codeOf(ctx, referrerId);

        if (!row) {
            throw new LunoraError("NOT_FOUND", "this subject has no referral code");
        }

        await ctx.db.patch("referral_codes", row._id, { blockedAt: blocked ? (row.blockedAt ?? ctx.now) : null });
    });

/**
 * Set a referral aside: it no longer counts and cannot complete. Steps are still recorded, so
 * {@link bringBack} loses nothing. Payments made meanwhile earn nothing. A reward already given
 * is yours to take back, and commission already booked stays until it is refunded.
 */
export const setAside = internalMutation
    .input({ reason: v.optional(v.string().max(500)), referredId: subjectId })
    .use(rls(trustedPolicies))
    .mutation(async ({ args: { reason, referredId }, ctx }): Promise<void> => {
        requireRoot(ctx);

        const row = await requireAttribution(ctx, referredId);

        if (row.status === "set_aside") {
            return;
        }

        await ctx.db.patch("referral_attributions", row._id, { setAsideAt: ctx.now, setAsideReason: reason ?? null, status: "set_aside" });
        await recount(ctx, row.referrerId, row.status, "set_aside");
    });

/**
 * Bring back a referral that was set aside. One completed before is completed again, without
 * a second reward; one whose steps were finished meanwhile completes now, in this transaction, so
 * an `onCompleted` that throws leaves it set aside.
 */
export const bringBack = internalMutation
    .input({ referredId: subjectId })
    .use(rls(trustedPolicies))
    .mutation(async ({ args: { referredId }, ctx }): Promise<{ completed: boolean }> => {
        requireRoot(ctx);

        const row = await requireAttribution(ctx, referredId);

        if (row.status !== "set_aside") {
            return { completed: false };
        }

        const status = row.completedAt ? "completed" : "pending";

        await ctx.db.patch("referral_attributions", row._id, { setAsideAt: null, setAsideReason: null, status });
        await recount(ctx, row.referrerId, "set_aside", status);

        return { completed: await completeIfDone(ctx, { ...row, status }) };
    });

/**
 * Forget a deleted user or organisation, on both sides. Call it from your deletion path until
 * it returns `done: true`; every call removes at most {@link ERASE_BATCH} referrals.
 *
 *   - **Referred:** a referral that never completed is deleted. A completed one stays for the
 *     referrer's count and loses the id of the referred subject.
 *   - **Referrer:** the code stops working at once, then every referral made with it goes, and
 *     the code last, so it cannot be made anew while its referrals are still there.
 *
 * The commission ledger stays, with the referrer's id: it is bookkeeping. See the README.
 */
export const erase = internalMutation
    .input({ subjectId })
    .use(rls(trustedPolicies))
    .mutation(async ({ args, ctx }): Promise<{ done: boolean }> => {
        requireRoot(ctx);

        const referred = await attributionOf(ctx, args.subjectId);

        if (referred?.completedAt) {
            await ctx.db.patch("referral_attributions", referred._id, { referredId: null, setAsideReason: null });
        } else if (referred) {
            await ctx.db.delete("referral_attributions", referred._id);
            await recount(ctx, referred.referrerId, referred.status, undefined);
        }

        const code = await codeOf(ctx, args.subjectId);

        if (code && !code.erasingAt) {
            await ctx.db.patch("referral_codes", code._id, { erasingAt: ctx.now });
        }

        const rows = (await ctx.db
            .query("referral_attributions")
            .withIndex("byReferrer", (q) => q.eq("referrerId", args.subjectId))
            .take(ERASE_BATCH)) as unknown as Attribution[];

        for (const row of rows) {
            // eslint-disable-next-line no-await-in-loop -- one transaction on one shard: there is nothing to run in parallel
            await ctx.db.delete("referral_attributions", row._id);
        }

        const done = rows.length < ERASE_BATCH;

        if (done && code) {
            await ctx.db.delete("referral_codes", code._id);
        }

        return { done };
    });
