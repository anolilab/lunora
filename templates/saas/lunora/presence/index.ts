/**
 * Presence functions — added by `lunora add presence`.
 *
 * This file is YOURS: it's a normal Lunora module, copied into your project so
 * you own and edit it. Re-export these from your `lunora/` entry (or rely on
 * file-based discovery) so codegen picks them up — they surface in the generated
 * `api` as `presence/heartbeat`, `presence/leave`, `presence/listPresent`, `presence/sweep`.
 *
 * Rooms are tenant-scoped: the client names a room, and the server files it under
 * the caller's tenant ({@link presenceTenant}), so the same `roomId` in two
 * organizations is two rooms and no argument reaches another tenant's.
 *
 *   - **heartbeat** (mutation) — upsert the caller's presence row for a room and
 *     stamp `lastSeen = now`. Keyed by `(tenant, roomId, sessionId)`, so a re-heartbeat
 *     *patches* the existing row: subscribers receive a single-row delta, not an
 *     insert/delete churn that would re-send the whole present list. A session
 *     that joins the room also reclaims a batch of its tenant's expired rows in that
 *     room, so closed tabs cannot pile up between sweeps nobody scheduled.
 *   - **leave** (mutation) — delete the signed-in caller's own row for a room at once,
 *     for a room the client leaves with its socket still open. Anonymous rows and rows
 *     owned by another identity are left to age out.
 *   - **listPresent** (query) — the non-expired members of the caller's room, newest
 *     heartbeat first. Subscribe to it for a reactive "who's here" list; the TTL
 *     filter ({@link PRESENCE_TTL_MS}) drops members that stopped heart-beating,
 *     so no client-side reaping is needed. It lists each member under its row `id`,
 *     never its `sessionId` (see {@link PresenceMember}).
 *   - **sweep** (internal mutation) — hard-delete expired rows in the shard it runs
 *     on, across every tenant by default or for one `(tenantId, roomId)` pair. Stale
 *     rows already vanish from `listPresent` via the read-time filter, and the
 *     table's `.ttl()` alarm deletes them in every shard — that is the scheduled
 *     cleanup, so this is an on-demand tool, not a cron target. It's *internal*
 *     (server-only) so a client can't trigger bulk deletes.
 *
 * The client half is `usePresence` in `@lunora/react`, which calls `heartbeat`
 * on an interval, subscribes to `listPresent`, and calls `leave` when given it.
 */
import { LunoraError } from "@lunora/errors";
import { RateLimiter, rateLimit, createMemoryStore } from "lunorash/ratelimit";
import type { RlsContextIn } from "lunorash/server";
import { definePolicies, definePolicy, rls } from "lunorash/server";

import type { MutationCtx } from "#lunora/_generated/server.js";
import { internalMutation, mutation, query, v } from "#lunora/_generated/server.js";

import { PRESENCE_TABLE, PRESENCE_TTL_MS } from "./schema";

export { presence } from "./schema";

/**
 * Per-session rate limit for the public `heartbeat` mutation — clients call it on
 * an interval, so cap the rate to defend against a runaway/forged loop. The
 * default store is in-memory (per-isolate, resets on eviction); run
 * `lunora add ratelimit` for a durable, `ctx.db`-backed store in production.
 */
const limiter = new RateLimiter({
    config: {
        heartbeat: { kind: "token bucket", period: 60_000, rate: 120 },
    },
    store: createMemoryStore(),
});

/**
 * Caps on the awareness payload. `listPresent` re-sends every member's `data` to
 * every room subscriber on each heartbeat, so one oversized blob is multiplied
 * by the room size and the heartbeat rate. The validator bounds each key and
 * value; these bound the record as a whole, which a per-value limit cannot.
 */
const PRESENCE_DATA_MAX_ENTRIES = 32;
const PRESENCE_DATA_MAX_BYTES = 4096;

/**
 * The tenant whose rooms the caller can reach, from the verified identity and
 * never from `args` — a client-chosen tenant is no boundary at all.
 *
 * `orgId` is the claim the `auth-*-jwt` presets and `@lunora/auth` (with the
 * organization plugin) put on the identity. It can lag a membership removal by
 * the identity cache window, and an open subscription keeps the claim it
 * connected with. Without the claim every caller shares the app-wide tenant
 * `""`, which is right for a single-tenant app and holds no organization's
 * rooms. Change this function to change the policy (a team, a workspace…).
 */
const presenceTenant = (identity: unknown): string => {
    const orgId = (identity as { orgId?: unknown } | null)?.orgId;

    return typeof orgId === "string" ? orgId : "";
};

/** What a policy reading the injected clock needs from the procedure context. */
type PresencePolicyContext = RlsContextIn & { now: number };

/** The row's owner, or `undefined` for an anonymous session (an absent column can read back as `null`). */
const ownerOf = (row: Record<string, unknown> | undefined): string | undefined => (typeof row?.["userId"] === "string" ? row["userId"] : undefined);

/**
 * Who may touch which presence rows, so a `.rls("required")` schema serves the table. Each
 * caller reaches only their tenant's rooms ({@link presenceTenant}); inside one, every member
 * sees the whole room, a session writes only rows it may own, and a delete removes the caller's
 * own row or one that has expired (the reclaim a joining session runs). The handlers enforce
 * the same rules first, so these refuse only what a handler edit would let through.
 *
 * The table is spelled as a literal: codegen reads policy tables from the AST and does not
 * resolve `PRESENCE_TABLE`.
 */
export const presencePolicies = definePolicies([
    definePolicy({ on: "read", table: "presence_present", when: ({ auth }) => ({ tenantId: presenceTenant(auth.identity) }) }),
    definePolicy({
        on: "insert",
        table: "presence_present",
        when: ({ auth, row }) => row?.["tenantId"] === presenceTenant(auth.identity) && ownerOf(row) === (auth.userId ?? undefined),
    }),
    // Checked on the stored row and on the replacement: an owned row stays with its owner, and an
    // anonymous row may be claimed by any signed-in caller of the tenant. The policy cannot tell
    // whose session it is; what limits the claim to the session's own client is that only that
    // client holds the `sessionId` the row is found by, because `listPresent` never returns it.
    definePolicy({
        on: "update",
        table: "presence_present",
        when: ({ auth, row }) => row?.["tenantId"] === presenceTenant(auth.identity) && (ownerOf(row) === undefined || ownerOf(row) === auth.userId),
    }),
    definePolicy<PresencePolicyContext>({
        on: "delete",
        table: "presence_present",
        when: ({ auth, ctx, row }) =>
            row?.["tenantId"] === presenceTenant(auth.identity) &&
            ((ownerOf(row) !== undefined && ownerOf(row) === auth.userId) || (row["lastSeen"] as number) <= ctx.now - PRESENCE_TTL_MS),
    }),
]);

/**
 * `sweep`'s grant: expired rows of every tenant, and nothing else. It is internal and acts for
 * no caller, so the only boundary left to draw is the one its job has.
 */
export const presenceSweepPolicies = definePolicies([
    definePolicy<PresencePolicyContext>({ on: "read", table: "presence_present", when: ({ ctx }) => ({ lastSeen: { lte: ctx.now - PRESENCE_TTL_MS } }) }),
    definePolicy<PresencePolicyContext>({
        on: "delete",
        table: "presence_present",
        when: ({ ctx, row }) => (row?.["lastSeen"] as number) <= ctx.now - PRESENCE_TTL_MS,
    }),
]);

/**
 * A single present member as returned by `listPresent`.
 *
 * The client's `sessionId` is deliberately absent. It is the only thing that ties an anonymous
 * row to the tab that created it: `heartbeat` finds a row by it, and a signed-in caller may claim
 * an anonymous row. Listed to the room, it would let any member heartbeat under a visitor's
 * session, take the row over and lock the visitor out. `id` is the row's handle for keys and rosters; no
 * function takes it.
 */
interface PresenceMember {
    /** Opaque awareness blob (selection, cursor, name, color…). */
    data?: Record<string, unknown>;
    /** The row's document id: stable for the session's lifetime, unique in the room. */
    id: string;
    /** Last heartbeat time (epoch ms). */
    lastSeen: number;
    /** The room / channel / document this presence is scoped to, as the client named it. */
    roomId: string;
    /** Authenticated user id, when known. */
    userId?: string;
}

/**
 * Expired rows a joining session reclaims at most. A room nobody swept can hold
 * far more than one mutation may read and delete, and a join that threw on that
 * backlog would never insert its own row. The rest go on later joins and `sweep`.
 */
const JOIN_CLEANUP_BATCH = 50;

/**
 * Expired rows one cross-tenant `sweep` deletes at most, so a backlog cannot push
 * the mutation past its read/write limits; the table's `.ttl()` alarm drains the
 * rest.
 */
const SWEEP_BATCH = 500;

/**
 * Hard-delete up to `limit` rows of `tenantId`'s `roomId` last seen at or before
 * `cutoff` (all of them without one). Rows sharing the mutation's snapshot, so
 * the deletes go out together.
 */
const deleteExpired = async (ctx: MutationCtx, tenantId: string, roomId: string, cutoff: number, limit?: number): Promise<number> => {
    const expired = ctx.db
        .query(PRESENCE_TABLE)
        .withIndex("byTenantRoomSession", (q) => q.eq("tenantId", tenantId).eq("roomId", roomId))
        .filter((row) => (row["lastSeen"] as number) <= cutoff);
    const stale = limit === undefined ? await expired.collect() : await expired.take(limit);

    await Promise.all(stale.map((row) => ctx.db.delete(PRESENCE_TABLE, row["_id"] as never)));

    return stale.length;
};

/**
 * Upsert the caller's presence row for `roomId` in their tenant and stamp
 * `lastSeen = now`. Patches the existing `(tenant, roomId, sessionId)` row on
 * re-heartbeat so subscribers get a single-row delta.
 */
export const heartbeat = mutation
    .input({
        // Awareness payload (cursor, status, color, …) — a map of scalar values
        // rather than `v.any()`. The validator bounds each key and value; the
        // entry count and total size are checked in the handler below
        // (PRESENCE_DATA_MAX_ENTRIES / PRESENCE_DATA_MAX_BYTES). Widen the value
        // union or the caps if you need more.
        data: v.optional(v.record(v.string().max(64), v.union(v.string().max(1024), v.number(), v.boolean()))),
        roomId: v.string().max(256),
        sessionId: v.string().max(256),
    })
    // Keyed by the authenticated caller, falling back to the server-trusted
    // `ctx.ip` (Cloudflare's `CF-Connecting-IP`, forwarded server-side, never read
    // from a client header). Without the `ctx.ip` hop every anonymous client
    // shares one `"anon"` bucket, so a single one exhausts the limit for all of
    // them — see the `ratelimit_key_spoofable_or_global` advisor lint.
    .use(rls(presencePolicies))
    .use(rateLimit(limiter, "heartbeat", { key: (ctx) => ctx.auth.userId ?? ctx.ip ?? "anon" }))
    .mutation(async ({ args: { data, roomId, sessionId }, ctx }): Promise<{ lastSeen: number }> => {
        if (data !== undefined) {
            const entries = Object.keys(data).length;
            const bytes = new TextEncoder().encode(JSON.stringify(data)).byteLength;

            if (entries > PRESENCE_DATA_MAX_ENTRIES || bytes > PRESENCE_DATA_MAX_BYTES) {
                throw new LunoraError(
                    "BAD_REQUEST",
                    `presence/heartbeat: data has ${String(entries)} entries / ${String(bytes)} bytes; the limit is ${String(PRESENCE_DATA_MAX_ENTRIES)} entries / ${String(PRESENCE_DATA_MAX_BYTES)} bytes.`,
                );
            }
        }

        const lastSeen = ctx.now;
        const userId = ctx.auth.userId ?? undefined;
        const tenantId = presenceTenant(await ctx.auth.getIdentity());

        const existing = await ctx.db
            .query(PRESENCE_TABLE)
            .withIndex("byTenantRoomSession", (q) => q.eq("tenantId", tenantId).eq("roomId", roomId).eq("sessionId", sessionId))
            .first();

        // Ownership guard. A signed-in user's row stays theirs: a heartbeat
        // that targets a row owned by a *different* user, or an anonymous
        // heartbeat on an owned row, is refused. An anonymous row has no owner
        // to compare, so the client-held `sessionId` is its only key; any caller
        // holding it may refresh the row, and a signed-in one claims it, which is
        // how a tab's anonymous session becomes the user's after sign-in. That is
        // sound only while `listPresent` keeps the `sessionId` to itself.
        if (existing && existing["userId"] !== undefined && existing["userId"] !== userId) {
            // Coded, not a bare `Error`: an uncoded throw is redacted to a
            // generic 500, so the caller sees a server fault instead of the
            // ownership refusal.
            throw new LunoraError(
                "FORBIDDEN",
                "presence/heartbeat: sessionId belongs to a different user — refusing to overwrite another participant's presence.",
            );
        }

        const row: Record<string, unknown> = {
            lastSeen,
            roomId,
            sessionId,
            tenantId,
            ...(data === undefined ? {} : { data }),
            ...(userId === undefined ? {} : { userId }),
        };

        if (existing) {
            // A replace, not a patch: a heartbeat without `data` clears it, and a
            // patch can only leave an omitted field as it was.
            await ctx.db.replace(PRESENCE_TABLE, existing["_id"] as never, row);
        } else {
            // A new session is the one moment the room grows, and the only write
            // that is certain to happen: reclaim what the room has outgrown first.
            await deleteExpired(ctx, tenantId, roomId, ctx.now - PRESENCE_TTL_MS, JOIN_CLEANUP_BATCH);
            await ctx.db.insert(PRESENCE_TABLE, row);
        }

        return { lastSeen };
    });

/**
 * Drop the caller's own presence row for `roomId` now, instead of letting it age out. Pass it as
 * `usePresence`'s `leave` option: the hook calls it as a room is left with the socket still open (a
 * room switch, an unmount), which no disconnect sees. Only the signed-in user who owns the row may
 * remove it. An anonymous row ages out instead: the delete grant is drawn by owner, and an
 * anonymous row has none to match.
 */
export const leave = mutation
    .input({ roomId: v.string().max(256), sessionId: v.string().max(256) })
    .use(rls(presencePolicies))
    .mutation(async ({ args: { roomId, sessionId }, ctx }): Promise<{ left: boolean }> => {
        const tenantId = presenceTenant(await ctx.auth.getIdentity());
        const existing = await ctx.db
            .query(PRESENCE_TABLE)
            .withIndex("byTenantRoomSession", (q) => q.eq("tenantId", tenantId).eq("roomId", roomId).eq("sessionId", sessionId))
            .first();

        if (!existing || existing["userId"] === undefined || existing["userId"] !== ctx.auth.userId) {
            return { left: false };
        }

        await ctx.db.delete(PRESENCE_TABLE, existing["_id"] as never);

        return { left: true };
    });

/**
 * Live query: the non-expired members of `roomId` in the caller's tenant, newest
 * heartbeat first. Subscribe to it for a reactive present-list.
 */
export const listPresent = query
    .input({ roomId: v.string().max(256) })
    .use(rls(presencePolicies))
    .query(async ({ args: { roomId }, ctx }): Promise<PresenceMember[]> => {
        const cutoff = ctx.now - PRESENCE_TTL_MS;
        const tenantId = presenceTenant(await ctx.auth.getIdentity());

        const rows = await ctx.db
            .query(PRESENCE_TABLE)
            .withIndex("byTenantRoomSession", (q) => q.eq("tenantId", tenantId).eq("roomId", roomId))
            .collect();

        return rows
            .filter((row) => (row["lastSeen"] as number) > cutoff)
            .map((row) => {
                const member: PresenceMember = {
                    id: row["_id"] as string,
                    lastSeen: row["lastSeen"] as number,
                    roomId: row["roomId"] as string,
                };

                if (row["userId"] !== undefined) {
                    member.userId = row["userId"] as string;
                }

                if (row["data"] !== undefined) {
                    member.data = row["data"] as Record<string, unknown>;
                }

                return member;
            })
            .toSorted((a, b) => b.lastSeen - a.lastSeen);
    });

/**
 * Hard-delete expired rows in the shard this runs on, on demand. The table's
 * `.ttl()` alarm is the scheduled cleanup and reaches every shard; a cron would
 * reach only the root one, and the first two forms below scan the table.
 *
 *   - `{}` — up to {@link SWEEP_BATCH} expired rows of every tenant and room.
 *   - `{ roomId }` — up to {@link SWEEP_BATCH} expired rows of that room in every
 *     tenant: the shape crons written before rooms were tenant-scoped pass, so
 *     they keep working until they are removed.
 *   - `{ roomId, tenantId }` — every expired row of that one room (`""` is the
 *     app-wide tenant).
 *
 * Being internal (server-only), the first two may cross tenants. They match rows
 * by `lastSeen` (and `roomId`) rather than through the tenant index, so they also
 * reclaim rows written before rooms were tenant-scoped, which no `(tenantId,
 * roomId)` lookup can reach. They filter a table scan rather than declare a
 * `lastSeen` index: the `.ttl()` already makes the engine keep one, which
 * `withIndex` cannot name, and a second would cost every heartbeat a second
 * index write for a path that runs on demand.
 */
export const sweep = internalMutation
    .input({ roomId: v.optional(v.string()), tenantId: v.optional(v.string()) })
    .use(rls(presenceSweepPolicies))
    .mutation(async ({ args: { roomId, tenantId }, ctx }): Promise<{ deleted: number }> => {
        const cutoff = ctx.now - PRESENCE_TTL_MS;

        // `""` is the app-wide tenant, so presence is tested against `undefined`, never truthiness.
        if (tenantId !== undefined && roomId !== undefined) {
            return { deleted: await deleteExpired(ctx, tenantId, roomId, cutoff) };
        }

        if (tenantId !== undefined) {
            throw new LunoraError("BAD_REQUEST", "presence/sweep: a tenantId needs its roomId; pass neither, a roomId, or both.");
        }

        const stale = await ctx.db
            .query(PRESENCE_TABLE)
            .filter((row) => (row["lastSeen"] as number) <= cutoff && (roomId === undefined || row["roomId"] === roomId))
            .take(SWEEP_BATCH);

        await Promise.all(stale.map((row) => ctx.db.delete(PRESENCE_TABLE, row["_id"] as never)));

        return { deleted: stale.length };
    });

export type { PresenceMember };
