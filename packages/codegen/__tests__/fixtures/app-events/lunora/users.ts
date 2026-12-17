import { v } from "@lunora/server";

import { internal } from "./_generated/internal.js";
import { action, internalMutation, mutation, query } from "./_generated/server.js";

// `fail` rolls the transaction back after the emit, which must take the emit with it.
export const signUp = mutation.input({ fail: v.optional(v.boolean()), name: v.string() }).mutation(async ({ args, ctx }) => {
    const userId = await ctx.db.insert("users", { name: args.name });

    await ctx.events.emit("userSignedUp", { name: args.name, userId });

    if (args.fail === true) {
        throw new Error("sign-up rolled back");
    }

    return userId;
});

// An action composing the mutation: the emit belongs to the composed transaction, not the action.
export const signUpFromAction = action.input({ fail: v.optional(v.boolean()), name: v.string() }).action(async ({ args, ctx }) =>
    ctx.runMutation(internal.users.signUpInternal, args),
);

export const signUpInternal = internalMutation.input({ fail: v.optional(v.boolean()), name: v.string() }).mutation(async ({ args, ctx }) => {
    const userId = await ctx.db.insert("users", { name: args.name });

    await ctx.events.emit("userSignedUp", { name: args.name, userId });

    if (args.fail === true) {
        throw new Error("sign-up rolled back");
    }

    return userId;
});

export const recordWelcome = internalMutation.input({ name: v.string(), userId: v.id("users") }).mutation(async ({ args, ctx }) =>
    ctx.db.insert("welcomes", { name: args.name, userId: args.userId }),
);

export const welcomes = query.input({}).query(async ({ ctx }) => ctx.db.query("welcomes").collect());
