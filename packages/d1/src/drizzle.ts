/**
 * The `@lunora/d1/drizzle` entry: drizzle-orm/d1 handles over a {@link D1Client}, for typed queries
 * against generated `sqliteTable` schemas instead of raw SQL strings.
 *
 * Kept off the root entry because its types import `drizzle-orm`, and the root's declarations are in
 * the TypeScript program of every app with a `.global()` table: one drizzle import there loads about
 * 407 declaration files.
 */
import type { BatchItem, BatchResponse } from "drizzle-orm/batch";
import type { AnyD1Database, DrizzleD1Database } from "drizzle-orm/d1";
import { drizzle as drizzleD1 } from "drizzle-orm/d1";

import type { D1Client } from "./d1-client";
import { D1_FIRST_UNCONSTRAINED } from "./d1-client";

/** One handle per client, so repeated calls reuse the same dialect/session machinery. */
const handles = new WeakMap<D1Client, DrizzleD1Database>();

/**
 * Drizzle handle over the client's bare `env.DB` binding, memoised per client. It does **not**
 * participate in the D1 Sessions API (no bookmark pinning); for bookmark-scoped reads, use
 * {@link d1DrizzleSession} instead. Not retried, like everything on `D1Client`.
 */
const d1Drizzle = (client: D1Client): DrizzleD1Database => {
    const cached = handles.get(client);

    if (cached) {
        return cached;
    }

    // Structural cast: `D1DatabaseLike` projects exactly the methods
    // `drizzle-orm/d1` introspects (`prepare`, `batch`). The runtime
    // binding ships the full D1 shape; tests pass doubles that match the
    // projection.
    //
    // Cast to drizzle's own `AnyD1Database` rather than to
    // `@cloudflare/workers-types`' `D1Database`: the cast only has to satisfy
    // the driver's parameter, and naming the provider type here was this
    // package's last Cloudflare import (plan 114 §5.1's ambient-types scrub).
    const handle = drizzleD1(client.raw as unknown as AnyD1Database, { logger: false });

    handles.set(client, handle);

    return handle;
};

/**
 * Drizzle handle scoped to a D1 Sessions-API session. The bookmark, when
 * supplied, opts into read-your-writes consistency for follow-up reads on
 * the same session.
 *
 * A `D1DatabaseSession` exposes the same `prepare` / `batch` surface
 * drizzle calls into, so a single `unknown` cast lets us hand the session to
 * the driver.
 */
const d1DrizzleSession = (client: D1Client, bookmark?: string): DrizzleD1Database => {
    const session = client.raw.withSession(bookmark ?? D1_FIRST_UNCONSTRAINED);

    return drizzleD1(session as unknown as AnyD1Database, { logger: false });
};

/**
 * Atomic batch over the drizzle d1 driver. Mirrors `db.batch([...])`
 * exactly, so callers don't need to hold a drizzle handle just to run a typed batch.
 */
const d1Batch = async <U extends BatchItem<"sqlite">, T extends Readonly<[U, ...U[]]>>(client: D1Client, items: T): Promise<BatchResponse<T>> =>
    d1Drizzle(client).batch(items);

export { d1Batch, d1Drizzle, d1DrizzleSession };
