import type { SchemaExtension, TableDefinition } from "@lunora/server";
import { defineSchemaExtension, defineTable, v } from "@lunora/server";

/**
 * One row per Cloudflare Access visitor, keyed by the `userId` the resolver gave them. Write it from a
 * mutation the page calls once the visitor is signed in: the probe answers reads only.
 *
 * Import it from `@lunora/cloudflare-access/visitors` and wire it into `lunora/schema.ts` with
 * `.extend(accessVisitors.extension)`. The table is merged as `access_users`.
 */
const accessVisitors: { extension: SchemaExtension<{ users: TableDefinition }, "access"> } = {
    extension: defineSchemaExtension("access", {
        tables: {
            users: defineTable({
                email: v.string(),
                firstSeen: v.number(),
                lastSeen: v.number(),
                userId: v.string(),
            }).index("by_user", ["userId"]),
        },
    }),
};

export default accessVisitors;
