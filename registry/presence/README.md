# presence

Collaborative-awareness presence for Lunora — the "who's here" + cursors primitive (Convex [`@convex-dev/presence`](https://www.npmjs.com/package/@convex-dev/presence) parity). A room (a document, board, or channel) and the set of users/sessions currently looking at it, each carrying an optional awareness `data` blob (cursor, selection, name, color…).

Built entirely from primitives Lunora already has — a live-query table, a read-time TTL filter and a table `.ttl()` — so there's no new package to install.

## Install

```bash
lunora registry add presence
```

This:

1. Adds `@lunora/server` to your `package.json` (run `pnpm install` afterwards).
2. Copies `lunora/presence/schema.ts` (the `present` table + the plugin) and `lunora/presence/index.ts` (the `heartbeat` / `leave` / `listPresent` / `sweep` functions) into your project — these are **yours** to edit.
3. Splices a managed `.extend(presence.extension)` into `lunora/schema.ts`, merging the `present` table in as **`presence_present`** (extension tables are auto-prefixed with the plugin key).

Then regenerate types:

```bash
lunora codegen
```

The functions surface in the generated `api` as `presence/heartbeat`, `presence/leave`, `presence/listPresent`, and `presence/sweep` — i.e. `api.presence.heartbeat` and friends.

## How it works

- **heartbeat** (mutation) upserts the caller's row for `(tenant, roomId, sessionId)` and stamps `lastSeen = now`. Re-heartbeats _patch_ the existing row, so subscribers receive a single-row delta rather than an insert/delete churn.
- **leave** (mutation) deletes the signed-in caller's own row for a room at once, so a room switch or an unmount does not leave the session listed until the TTL. A row owned by another identity, or an anonymous row (it has no owner to match), is left to age out.
- **listPresent** (query) returns the non-expired members of the caller's room, newest first. It filters `lastSeen > now - PRESENCE_TTL_MS` at read time, so a client that stops heart-beating silently drops out — **no reaper needed**. Each member carries its row `id`, never its `sessionId` (see [Sessions](#sessions)).
- **sweep** (internal mutation) hard-deletes expired rows to reclaim storage. It's _internal_ (server-only) so clients can't trigger bulk deletes; the table's `.ttl()` already deletes expired rows in every shard, so it is an on-demand tool, not something to schedule (see [Expired rows](#expired-rows)).

## Sessions

An anonymous row has no owner, so the `sessionId` its tab chose is the only thing that ties the row to that tab: a heartbeat with that `sessionId` refreshes the row, and a signed-in one claims it, which is how a tab's anonymous session becomes the user's after sign-in. `listPresent` therefore never returns a `sessionId`. Returned to the room, it would let any signed-in member heartbeat under a visitor's session, take the row over (name, cursor, colour) and lock the visitor's own heartbeats out. A signed-in row is guarded by its `userId` as well, and a heartbeat from anyone else is refused.

Keep an anonymous session's `sessionId` unguessable. `usePresence` mints a random one per tab; if you pass your own, derive it from something only that tab knows, never from a user id or a counter.

## Rooms are scoped to the caller's tenant

A client names only the room. The server files it under the tenant it derives from the caller's verified identity (`presenceTenant` in `lunora/presence/index.ts`), so `roomId: "lobby"` in organization A and in organization B are two separate rooms, and no argument reaches another tenant's. The tenant is stored in its own `tenantId` column and never returned to clients.

The tenant is the identity's `orgId` claim — the one the `auth-auth0-jwt`, `auth-clerk-jwt` and `auth-workos-jwt` presets emit. Callers without one (anonymous, or an app with no organizations) share the app-wide tenant `""`, which is right for a single-tenant app and holds no organization's rooms.

With `@lunora/auth`, the built-in identity carries `orgId` whenever the organization plugin is on: the caller's active organization, emitted only while their membership still exists. A removal can lag by up to the identity cache window (60 s by default; immediate with the `strict` preset), and an open subscription keeps the claim it connected with until it reconnects, so a removed member can stay in a room's member list until then. A `resolveIdentity` of your own replaces the built-in one, so forward the membership-checked organization as `orgId` from it.

To scope by something else (a team, a workspace), change `presenceTenant` — it is the one place the policy lives. Read the tenant from the identity, never from `args`: a tenant the client chooses is no boundary.

Tune the time-to-live by editing `PRESENCE_TTL_MS` in `lunora/presence/schema.ts` (default 30s), and the `.ttl()` `after` beside it to match. Keep your client heartbeat cadence well under it.

## Row-level security

Each function carries `.use(rls(...))`, so presence works on a `.rls("required")` schema (the mode
`lunora init --here` scaffolds) as well as without one. `presencePolicies` in
`lunora/presence/index.ts` states the rules above as policies: a caller reads only their tenant's
rows, writes only a row they may own (an anonymous row can be claimed by any signed-in caller of
the tenant who holds its `sessionId`; the policy cannot tell whose session it is, and keeping the
`sessionId` out of `listPresent` is what leaves it to the session's own tab), and deletes their
own row or an expired one. `sweep` gets `presenceSweepPolicies`, which reaches expired rows of any
tenant and nothing live. Change `presenceTenant` and the policies
follow, since they call it.

## Use it from React

The client half ships in `@lunora/react` as the `usePresence` hook — it calls `heartbeat` on an interval (and on tab-visibility changes), subscribes to `listPresent`, and calls `leave` when the room changes or the component unmounts:

```tsx
import { usePresence } from "@lunora/react";

import { api } from "../lunora/_generated/api";

function Room({ roomId }: { roomId: string }) {
    const { present, setData } = usePresence(roomId, {
        heartbeat: api.presence.heartbeat,
        leave: api.presence.leave,
        listPresent: api.presence.listPresent,
        data: { name: "Ada", color: "#7c3aed" },
    });

    return (
        <ul>
            {present?.map((m) => (
                <li key={m.id} style={{ color: (m.data?.color as string) ?? "inherit" }}>
                    {(m.data?.name as string) ?? m.userId ?? "Guest"}
                </li>
            ))}
        </ul>
    );
}
```

`setData(next)` replaces the awareness blob sent with subsequent heartbeats (and heartbeats once immediately) — use it to publish a moving cursor or a changed selection. `sessionId` defaults to one random id per tab (one row per tab); pass your own to dedupe across tabs by user, keeping it unguessable for an anonymous session (see [Sessions](#sessions)).

## Expired rows

`listPresent` never returns stale rows, so deleting them is purely about reclaiming storage, and the table does it on its own: `.ttl("lastSeen", { after: 30_000 })` in `lunora/presence/schema.ts` has every Durable Object's alarm delete its own expired rows. That matters in a sharded app — an organization's rooms live in its own shard, and nothing else reaches all of them. Keep that `after` equal to `PRESENCE_TTL_MS` when you change the TTL; codegen reads the literal, not the constant.

There is nothing to schedule. The internal `sweep` mutation is an on-demand tool — run it from another server function (`ctx.runMutation(internal.presence.sweep, …)`) when you want rows gone before the alarm gets to them — and it only reaches **the shard it runs on**:

- `{ roomId, tenantId }` — every expired row of that one room (`""` is the app-wide tenant), read through the `byTenantRoomSession` index.
- `{ roomId }` — up to 500 expired rows of that room in every tenant; the shape crons written before rooms were tenant-scoped pass, so they keep working until you remove them.
- `{}` — up to 500 expired rows of every tenant and room.

The last two filter a scan of the whole table (the TTL's `lastSeen` index is the engine's own, which a query cannot name), so neither belongs on a schedule. A `tenantId` without a `roomId` is refused.

### Upgrading from untenanted rooms

If your `lunora/crons.ts` schedules `internal.presence.sweep`, delete that entry: the table's `.ttl()` replaces it, in every shard, without scanning the table.

Rows written before rooms were tenant-scoped have no `tenantId` — which is why the column is optional. Every heartbeat, `listPresent` and join-time cleanup looks rows up by tenant, so those rows are invisible to them: members re-appear with their next heartbeat as new rows, and the old ones sit in storage. The table's `.ttl()` alarm deletes them once they are past the TTL, in every shard.

The deploy's schema-drift gate reports two changes for this upgrade. The `byRoomSession` index is replaced by `byTenantRoomSession`; a dropped index only blocks while a function still names it, and the upgrade replaces the only one that did, so it passes. The new `.ttl()` deletes every row already past the cutoff on its first alarm, so the gate blocks it until it is acknowledged (and tells you how many stored rows the sweep would delete when `lunora deploy` can read the worker). For presence that only enforces the expiry `listPresent` already applies at read time, so there is nothing to back-fill: pass `--allow-schema-drift` on that one `lunora deploy`, or declare a migration with `covers: { table: "present", ttl: { after: 30_000, field: "lastSeen" } }` and an `up` that rewrites rows.

## What you own

Everything under `lunora/presence/` is copied into your repo — change the TTL, the tenant policy, the table columns (add a `name`/`color` column instead of stuffing them in `data`), the sort order, or the functions however you like. This component is the idiomatic Lunora glue; once added, it's just your code.
