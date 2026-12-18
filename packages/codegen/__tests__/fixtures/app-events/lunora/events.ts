import { defineEvents, v } from "@lunora/server";

export default defineEvents({
    userSignedUp: v.object({ name: v.string(), userId: v.id("users") }),
});
