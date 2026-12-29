import type { DatabaseWriterLike, SchemaLike } from "@lunora/shard-engine";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "@lunora/shard-engine";
import { afterAll, vi } from "vitest";

import createSqliteExec from "../__tests__/_helpers/node-sqlite";
import type { ShardDOState } from "../src/shard-do";

/**
 * Shared bench fixtures (visulima `__bench__/shared.ts` convention).
 *
 * Each one-scenario-per-file bench owns its own writer/state via these
 * factories — CodSpeed's instrumented runner re-runs every bench body many times
 * and would otherwise let a fixture mutated by a sibling bench corrupt the
 * measurement.
 */

/** A `SqlExec` as `createShardCtxDb` takes it — the one place the harness's handle is named. */
type BenchSql = Parameters<typeof createShardContextDatabase>[0]["sql"];

/** Build a fresh, isolated `ShardCtxDb` writer over an in-memory SQLite. */
const makeWriter = (schema: SchemaLike): DatabaseWriterLike => {
    const harness = createSqliteExec();

    runShardMigrations(harness.sql, schema);

    return createShardContextDatabase({ schema, sql: harness.sql });
};

/**
 * A CDC-enabled shard fixture: migrated SQLite, a writer over it, and the
 * `ShardDOState` a `ShardDO` subclass needs.
 *
 * `sockets` is the live list a bench pushes its fakes into — `getWebSockets`
 * returns it by reference, so a bench can add subscribers after construction.
 * The state carries a name because several tiers (the relay role, the sibling
 * channel) resolve their role from it and behave differently unnamed.
 */
const makeCdcShardFixture = (schema: SchemaLike, sockets: unknown[] = []): { sql: BenchSql; state: ShardDOState; writer: DatabaseWriterLike } => {
    const harness = createSqliteExec();

    runShardMigrations(harness.sql, schema, { cdc: true });

    const writer = createShardContextDatabase({
        broadcast: () => undefined,
        cdc: true,
        clock: () => 1_700_000_000_000,
        schema,
        sql: harness.sql,
    });

    const state = {
        acceptWebSocket(ws: unknown) {
            sockets.push(ws);
        },
        getWebSockets() {
            return sockets;
        },
        id: { name: "bench-shard" },
        // No `waitUntil`: a flush (and with it any poke fan-out) is awaited
        // inline, so one `fetch` measures one complete pass.
        storage: { sql: harness.sql },
    } as unknown as ShardDOState;

    return { sql: harness.sql, state, writer };
};

/** The one-table `messages` schema the shape and RPC benches share. */
const messagesBenchSchema: SchemaLike = {
    tables: {
        messages: {
            indexes: [{ fields: ["channelId"], name: "by_channel" }],
            shape: { authorId: { kind: "string" }, channelId: { kind: "string" }, text: { kind: "string" } },
        },
    },
};

/**
 * Dispatches per sample for a bench that goes through `ShardDO.fetch`. A shard writes its
 * function metrics and request-log rows once every N dispatches, so a one-dispatch sample
 * measures that write or skips it depending on where in the cycle it lands; a whole cycle per
 * sample holds exactly one of each. Shorter than the default cycle, to keep a sample short:
 * pass {@link FLUSH_CYCLE_ENV} to the shard.
 */
const FLUSH_CYCLE = 8;

const FLUSH_CYCLE_ENV = { LUNORA_METRICS_FLUSH_EVERY: String(FLUSH_CYCLE) };

/**
 * Freezes `Date` for the calling bench file. A minute boundary also triggers the metrics write,
 * and under CodSpeed's instrumentation a minute passes during a file, which would move the flush
 * cycle by a runner-dependent amount. Timers stay real.
 */
const freezeDate = (): void => {
    vi.useFakeTimers({ now: new Date("2026-01-01T00:00:00Z"), toFake: ["Date"] });

    afterAll(() => {
        vi.useRealTimers();
    });
};

export { FLUSH_CYCLE, FLUSH_CYCLE_ENV, freezeDate, makeCdcShardFixture, makeWriter, messagesBenchSchema };
export type { BenchSql };
