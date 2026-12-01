import type { DrizzleSqliteDODatabase } from "drizzle-orm/durable-sqlite";
import { drizzle } from "drizzle-orm/durable-sqlite";

import type { ShardDOState } from "./shard-do";

/**
 * A subpath of its own so that `@lunora/do`'s root declarations never name a drizzle type: one
 * drizzle import reachable from them puts every drizzle-orm declaration file (about 400) into the
 * program of every app, drizzle user or not.
 */
const handles = new WeakMap<object, DrizzleSqliteDODatabase>();

/**
 * Drizzle handle over a Durable Object's SQLite storage, for typed queries against the generated
 * `sqliteTable` schemas. Memoised per storage object, so a `ShardDO` subclass calling
 * `shardDrizzle(this.state.storage)` on every handler call reuses one handle.
 *
 * Inside `ShardDO#runInTransaction` its queries join the open transaction implicitly: drizzle
 * writes through the same connection-scoped `storage.sql` the transaction is opened on. Do not call
 * its `transaction(...)` from inside a handler; that would attempt a nested SQLite transaction.
 *
 * Built without a `relations` option, so `.query.*` is not available; use the query builder.
 * @param storage The Durable Object's storage. The driver reads only `storage.sql`.
 * @returns The handle, the same one for the same storage object.
 */
const shardDrizzle = (storage: ShardDOState["storage"]): DrizzleSqliteDODatabase => {
    let handle = handles.get(storage);

    if (handle === undefined) {
        // The ambient `DurableObjectStorage`, which drizzle's parameter names: the module export's
        // `SqlStorageCursor` extends that entry's own empty `Disposable`, so it lacks `[Symbol.dispose]`.
        handle = drizzle(storage as unknown as DurableObjectStorage, { logger: false });
        handles.set(storage, handle);
    }

    return handle;
};

export default shardDrizzle;
