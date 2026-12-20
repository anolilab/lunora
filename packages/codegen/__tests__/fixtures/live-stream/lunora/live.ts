// The declaration flips codegen's `liveStreams` signal, which puts `ctx.live` on the
// action ctx. The test drives the shard's own connect and control routes, so the
// stream's authorization handler is never consulted here.
import type { ActionCtx } from "@lunora/server";
import { defineLiveStream } from "@lunora/server";

import { live } from "./_generated/live.js";
import { internalAction, v } from "./_generated/server.js";

export const feed = defineLiveStream({ id: "feed", onSubscribe: () => true, topics: {
        // Keyed: the wire topic is `item:<id>:<kind>`, with the key fields in this order whatever order a caller writes them.
        item: { key: { id: v.id("notes"), kind: v.string() }, payload: v.object({ done: v.boolean() }) },
        // Keeps its recent messages: codegen reads topics from their literals and must not choke on, or change its output for, `retain`.
        news: { payload: v.object({ text: v.string() }), retain: { maxAgeMs: 60_000, maxMessages: 20 } },
    },
});

// A scheduled job's action. The scheduler dispatches it to its shard as a trusted
// system call, and the publish lands on that shard's own subscribers.
export const announce = internalAction.input({ text: v.string() }).action(async ({ args, ctx }) => {
    // `ctx.live` is typed optional: codegen omits it on a target without live streams.
    if (!ctx.live) {
        throw new Error("ctx.live is not wired on this shard");
    }

    await ctx.live.publish(live.feed.news(), { text: args.text });
});

// Publishes a payload the `news` topic never declared. The shard checks every publish against the
// declaration, so this surfaces as a refused publish rather than a frame no subscriber can parse.
export const announceBroken = internalAction.input({}).action(async ({ ctx }) => {
    if (!ctx.live) {
        throw new Error("ctx.live is not wired on this shard");
    }

    // @ts-expect-error -- the payload is deliberately wrong; the types would refuse it, the shard must too
    await ctx.live.publish(live.feed.news(), { text: 1 });
});

// A member removal's follow-up job: ends the removed user's open subscriptions on this shard once the removal has committed.
export const removeMember = internalAction.input({ userId: v.string() }).action(async ({ args, ctx }) => {
    if (!ctx.live) {
        throw new Error("ctx.live is not wired on this shard");
    }

    return ctx.live.revoke(live.feed.news(), { reason: "removed from the project", userId: args.userId });
});

// Compile-time checks that run under `lint:types`: the generated references refuse a payload or key the stream never declared.
export const typeChecks = async (ctx: NonNullable<ActionCtx["live"]>): Promise<void> => {
    await ctx.publish(live.feed.item({ id: "n1" as never, kind: "a" }), { done: true });
    // @ts-expect-error -- the `done` payload field is a boolean
    await ctx.publish(live.feed.item({ id: "n1" as never, kind: "a" }), { done: "yes" });
    // @ts-expect-error -- `kind` is part of the key
    live.feed.item({ id: "n1" as never });
    // @ts-expect-error -- `kind` is a string
    live.feed.item({ id: "n1" as never, kind: 1 });
    // @ts-expect-error -- a plain string is not an `Id<"notes">`
    live.feed.item({ id: "n1", kind: "a" });
    // @ts-expect-error -- a keyless topic takes no key
    live.feed.news({ id: "x" });

    const ended: number = await ctx.revoke(live.feed.item({ id: "n1" as never, kind: "a" }), { userId: "u1" });

    // @ts-expect-error -- a revoke names whose subscriptions end
    await ctx.revoke(live.feed.news(), {});

    void ended;
};
