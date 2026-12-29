import type { BroadcastDelta, DatabaseWriterLike, SchemaLike } from "../../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../../src/ctx-db";
import { TransactionHeadroomTracker } from "../../src/transaction-headroom";
import createSqliteExec from "./node-sqlite";

const schema: SchemaLike = {
    tables: { profiles: { indexes: [], shape: { name: { _meta: { column: { notNull: true } }, kind: "string" } }, shardMode: { kind: "global" } } },
};

/** A shard writer whose `.global()` `profiles` table is served by `globalDb`, plus the deltas it broadcasts. */
const setup = (globalDb: Partial<DatabaseWriterLike>, maxWrittenRows?: number): { deltas: Parameters<BroadcastDelta>[0][]; writer: DatabaseWriterLike } => {
    const deltas: Parameters<BroadcastDelta>[0][] = [];
    const { sql } = createSqliteExec();

    runShardMigrations(sql, schema);

    const writer = createShardContextDatabase({
        broadcast: (delta) => deltas.push(delta),
        clock: () => 1_700_000_000_000,
        globalDb: { writerFor: () => globalDb as DatabaseWriterLike },
        ...(maxWrittenRows === undefined ? {} : { headroom: new TransactionHeadroomTracker({ maxWrittenRows }) }),
        schema,
        sql,
    });

    return { deltas, writer };
};

export default setup;
