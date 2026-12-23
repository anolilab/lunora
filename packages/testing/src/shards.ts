import { LunoraError } from "@lunora/errors";
import type { EventDefinition, EventEmitter, Scheduler, Schema } from "@lunora/server";
import { createEvents, withDeferredSchedules } from "@lunora/server";
import type { InProcessRuntime, InProcessRuntimeOptions } from "@lunora/server/in-process";
import { createInProcessRuntime } from "@lunora/server/in-process";
import type { SchemaLike } from "@lunora/shard-engine";

import { createFakeGlobalDatabases } from "./fake-global-databases";
import { createSqlExec } from "./node-sqlite";

/** One shard of the harness: its own database and transactions, and the scheduler facade that stamps its key on a job. */
interface HarnessShard extends InProcessRuntime {
    close: () => void;
    eventSurfaces: { events?: EventEmitter };
    scheduler: Scheduler;
}

interface ShardsOptions extends Pick<InProcessRuntimeOptions, "enforceRls" | "headroomScope"> {
    events?: Readonly<Record<string, EventDefinition>>;
    /** The registered functions by path, which the event listeners are found in. */
    functions: Readonly<Record<string, unknown>>;
    /** Hears of each stored `.global()` row, which stays whether or not the entry that wrote it fails. */
    onGlobalWrite: () => void;
    /** The one scheduler every shard schedules through. */
    scheduler: Scheduler;
}

/** The shards of one harness, and the `.global()` databases they share. */
interface HarnessShards {
    /** Close every database once, whichever view asks. */
    close: () => void;
    /** The shard behind `shardKey`, opened on first use: a job may name one no test has touched. */
    shardFor: (shardKey: string) => HarnessShard;
}

/**
 * Each listener's path, by event, read off the registry the way codegen reads it off the
 * `defineListener` exports, so a listener missing from `functions` is never scheduled. One
 * path per registration, as codegen keeps: a listener under two paths still runs once. A Map,
 * so an event named `constructor` or `__proto__` starts empty and stays an own key.
 */
const listenerPaths = (functions: Readonly<Record<string, unknown>>): Map<string, string[]> => {
    const paths = new Map<string, string[]>();
    const seen = new Set<unknown>();

    for (const [path, registered] of Object.entries(functions)) {
        const event = (registered as { listener?: { event?: unknown } }).listener?.event;

        if (typeof event === "string" && !seen.has(registered)) {
            seen.add(registered);
            paths.set(event, [...(paths.get(event) ?? []), path]);
        }
    }

    return paths;
};

const createShards = (schema: Schema, options: ShardsOptions): HarnessShards => {
    const { enforceRls, events, functions, headroomScope, onGlobalWrite, scheduler: sharedScheduler } = options;
    const eventListeners = Object.fromEntries(listenerPaths(functions));
    const globalDatabases = createFakeGlobalDatabases(schema as unknown as SchemaLike, onGlobalWrite);
    const shards = new Map<string, HarnessShard>();
    let closed = false;

    const openShard = (shardKey: string): HarnessShard => {
        if (closed) {
            throw new LunoraError("INTERNAL", `cannot open shard "${shardKey}": this harness is closed`);
        }

        // The worker sends a job with an empty key to the default shard, so a shard under one would never see its own jobs.
        if (shardKey === "") {
            throw new LunoraError("INVALID_INPUT", 'a shard key must not be empty; the default shard is "__root__"');
        }

        const { close, sql } = createSqlExec();

        // `ctx.scheduler` as production installs it on a mutation/action ctx: the
        // deferral facade from `@lunora/server`, so a `runAfter`/`runAt` issued inside
        // a transaction is buffered and only reaches the scheduler once that
        // transaction commits (`runInTransaction` opens and settles the
        // window). Without it a rolled-back mutation still leaves its job pending, and
        // the harness would tell a test the opposite of what production does. It also
        // settles which shard a job runs on, so each shard has its own.
        const scheduler = withDeferredSchedules(sharedScheduler, undefined, undefined, shardKey);
        // A `.global()` table's triggers get a facade of their own, which no transaction opens a window on: the
        // global write stays when the mutation rolls back, and so does the job its trigger scheduled.
        const globalTriggerScheduler = withDeferredSchedules(sharedScheduler, undefined, undefined, shardKey);

        // Schema → migrations → `ctx.db` writers → mutation transactions: the
        // in-process core from `@lunora/server/in-process`, here over `node:sqlite`. Every
        // mutation entry (`t.mutation`, `t.run`, a scheduled mutation, an action's
        // `ctx.runMutation`) goes through its `runInTransaction`, so a
        // mid-handler throw rolls back every write it made and the jobs it scheduled,
        // matching production; a mutation's own `ctx.run*` composition rides the
        // already-open span instead.
        const runtime = createInProcessRuntime(schema, {
            enforceRls,
            globalDb: (identity) => globalDatabases.routerFor(identity, globalTriggerScheduler),
            headroomScope,
            scheduler,
            sql,
        });

        return {
            ...runtime,
            close,
            eventSurfaces: events === undefined ? {} : { events: createEvents(events, eventListeners, scheduler) },
            scheduler,
        };
    };

    return {
        close: () => {
            if (closed) {
                return;
            }

            closed = true;

            for (const shard of shards.values()) {
                shard.close();
            }

            globalDatabases.close();
        },
        shardFor: (shardKey) => {
            let shard = shards.get(shardKey);

            if (shard === undefined) {
                shard = openShard(shardKey);
                shards.set(shardKey, shard);
            }

            return shard;
        },
    };
};

// eslint-disable-next-line import/prefer-default-export -- named export: import sites stay uniform, per the repo's no-default-mixing convention
export { createShards };
