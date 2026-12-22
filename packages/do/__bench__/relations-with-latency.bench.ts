import type { DatabaseWriterLike, SchemaLike, TableDefinitionLike } from "@lunora/shard-engine";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "@lunora/shard-engine";
import { beforeAll, describe, test } from "vitest";

import { createLatencyClock } from "../../../tools/bench-latency";
import createSqliteExec from "../__tests__/_helpers/node-sqlite";

/**
 * `findMany({ with })` where every relation targets a `.global()` table, so each relation's read is a round trip
 * to another backend (D1 in production). `relations-with.bench.ts` keeps every table shard-local, where a read
 * is synchronous SQLite and the order relations load in costs nothing; here it is the whole cost. The relations
 * of one `with`, and the relations of one `_count`, are independent reads and load concurrently, so four of them
 * cost about one round trip. Loaded one after another they cost four, and the four-relation benches slow by close
 * to that multiple while the one-relation bench stays put.
 *
 * The global store is a second shard `ctx.db` over its own SQLite whose reads wait out a virtual round trip
 * (`tools/bench-latency.ts`): deterministic, no timers.
 */

const MESSAGE_COUNT = 200;
const PAGE_SIZE = 50;
const PEOPLE = 10;
/** Virtual latency of one global read. Sized so the round trips, not the SQLite work, dominate the iteration. */
const ROUND_TRIP_TICKS = 1000;

const targets = ["authors", "editors", "owners", "reviewers"] as const;

const person: TableDefinitionLike = { indexes: [], shape: { name: { kind: "string" } } };
const globalPerson: TableDefinitionLike = { ...person, shardMode: { kind: "global" } };

const localSchema: SchemaLike = {
    tables: {
        authors: globalPerson,
        editors: globalPerson,
        messages: {
            indexes: [],
            relationMap: {
                author: { field: "authorId", kind: "one", references: "_id", table: "authors" },
                editor: { field: "editorId", kind: "one", references: "_id", table: "editors" },
                owner: { field: "ownerId", kind: "one", references: "_id", table: "owners" },
                reviewer: { field: "reviewerId", kind: "one", references: "_id", table: "reviewers" },
            },
            shape: {
                authorId: { kind: "string" },
                body: { kind: "string" },
                editorId: { kind: "string" },
                ownerId: { kind: "string" },
                reviewerId: { kind: "string" },
            },
        },
        owners: globalPerson,
        reviewers: globalPerson,
    },
};

/** The same people tables, as the backing store of the global writer sees them. */
const remoteSchema: SchemaLike = { tables: { authors: person, editors: person, owners: person, reviewers: person } };

const clock = createLatencyClock();

const remoteHarness = createSqliteExec();

runShardMigrations(remoteHarness.sql, remoteSchema);

const remote = createShardContextDatabase({ schema: remoteSchema, sql: remoteHarness.sql });

/** A global writer whose reads each cost one round trip. */
const globalWriter: DatabaseWriterLike = {
    ...remote,
    count: async (...arguments_) => {
        await clock.delay(ROUND_TRIP_TICKS);

        return remote.count(...arguments_);
    },
    findMany: async (...arguments_) => {
        await clock.delay(ROUND_TRIP_TICKS);

        return remote.findMany(...arguments_);
    },
    get: async (...arguments_) => {
        await clock.delay(ROUND_TRIP_TICKS);

        return remote.get(...arguments_);
    },
};

const localHarness = createSqliteExec();

runShardMigrations(localHarness.sql, localSchema);

const writer = createShardContextDatabase({ globalDb: { writerFor: () => globalWriter }, schema: localSchema, sql: localHarness.sql });

beforeAll(async () => {
    for (const table of targets) {
        for (let index = 0; index < PEOPLE; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- sequential seed writes into the same DB
            await remote.insert(table, { _id: `${table}-${String(index)}`, name: `${table} ${String(index)}` }, { allowExplicitId: true });
        }
    }

    for (let message = 0; message < MESSAGE_COUNT; message += 1) {
        const who = String(message % PEOPLE);

        // eslint-disable-next-line no-await-in-loop -- sequential seed writes into the same DB
        await writer.insert("messages", {
            authorId: `authors-${who}`,
            body: `msg ${String(message)}`,
            editorId: `editors-${who}`,
            ownerId: `owners-${who}`,
            reviewerId: `reviewers-${who}`,
        });
    }
});

const page = async (withInput: Record<string, Record<string, true> | true>): Promise<void> => {
    const result = await clock.run(async () => writer.findMany("messages", { limit: PAGE_SIZE, with: withInput }));

    if (result.page.length !== PAGE_SIZE) {
        throw new Error(`expected ${String(PAGE_SIZE)} messages, read ${String(result.page.length)}`);
    }
};

describe("findMany with: — relations on another backend", () => {
    test("one global relation (1 round trip)", async ({ bench }) => {
        await bench("one global relation (1 round trip)", async () => {
            await page({ author: true });
        }).run();
    });

    test("four global relations (1 round trip when overlapped)", async ({ bench }) => {
        await bench("four global relations (1 round trip when overlapped)", async () => {
            await page({ author: true, editor: true, owner: true, reviewer: true });
        }).run();
    });

    // A `_count` over a global table is one scalar count per distinct parent value, all in flight together; the
    // relations of one `_count` load concurrently too, so four cost about the round trip of one.
    test("four global counts (1 round trip when overlapped)", async ({ bench }) => {
        await bench("four global counts (1 round trip when overlapped)", async () => {
            await page({ _count: { author: true, editor: true, owner: true, reviewer: true } });
        }).run();
    });
});
