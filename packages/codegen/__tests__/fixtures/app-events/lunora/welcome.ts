import { internal } from "./_generated/internal.js";
import { defineListener } from "./_generated/server.js";
import events from "./events.js";

export const sendWelcome = defineListener(events.userSignedUp, {
    handler: async ({ ctx, payload }) => {
        await ctx.runMutation(internal.users.recordWelcome, { name: payload.name, userId: payload.userId });
    },
});

export const auditSignUp = defineListener(events.userSignedUp, {
    handler: ({ ctx, payload }) => {
        ctx.log.info("user signed up", { userId: payload.userId });
    },
});
