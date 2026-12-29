import type { SqlExec } from "@lunora/shard-engine";

import type { SqlHarness } from "./sql-harness";

/**
 * A brand-new `SqlExec` object bound to the SAME underlying storage as
 * `harness` — simulating a fresh isolate reattaching to a durable shard after
 * hibernation. Object identity differs from `harness.sql`, so any
 * `WeakSet`/`WeakMap` memoization keyed on the handle starts cold, while the
 * SQL it runs lands in the same tables `harness.sql` already wrote.
 */
const freshHandleOver = (harness: SqlHarness): SqlExec => {
    return { exec: <Row>(query: string, ...parameters: unknown[]) => harness.sql.exec<Row>(query, ...parameters) };
};

export default freshHandleOver;
