/**
 * Node adapter: turn a `better-sqlite3` database into the provider-neutral
 * `@lunora/platform` `ShardHost` contract — single-writer serialization, local
 * SQL, durable transactions, alarms.
 *
 * This is the same contract `@lunora/platform-cloudflare`'s `createShardHost`
 * satisfies over `DurableObjectState.storage`, and the same shape
 * `@lunora/platform`'s `node:sqlite` reference host satisfies for the TCK.
 * This version hardens toward a real implementation: a `better-sqlite3`
 * database backed by a real file (not `:memory:`), so state survives a
 * `close()`/reopen against the same path — the closest a single Node process
 * gets to Cloudflare's Durable Object recycle-and-rehydrate cycle.
 */

import { AsyncLocalStorage } from "node:async_hooks";

import { LunoraError } from "@lunora/errors";
import type { ShardAlarms, ShardHost, ShardSqlCursor, ShardSqlExec, SqlRow } from "@lunora/platform";
import Database from "better-sqlite3";

import preparedStatement from "./prepared-statement";

/**
 * Largest delay `setTimeout` accepts as a 32-bit signed integer. Any delay
 * above this (~24.8 days) is clamped to 1 ms with a `TimeoutOverflowWarning`,
 * which would fire an alarm or job far ahead of its target timestamp.
 */
const MAX_TIMEOUT_MS = 2_147_483_647;

/**
 * How many times a throwing alarm handler is re-delivered, and how many times an
 * alarm claim that hits a locked database is retried, before the wakeup is
 * abandoned. workerd retries a Durable Object's `alarm()` with exponential
 * backoff and gives up after a bounded number of attempts; this host mirrors the
 * shape, not the constants — its backoff starts an order of magnitude shorter
 * because a redelivery here is a `setTimeout` in a process that is already warm,
 * not a cold object wake.
 */
const ALARM_RETRY_LIMIT = 6;
const ALARM_RETRY_BASE_MS = 100;
/** How many times a failed delivery's retry row is written before the alarm is given up: contention is usually brief. */
const RETRY_WRITE_ATTEMPTS = 4;

/**
 * How long an alarm timer waits before looking again when a transaction is open
 * on the connection. The timer is not a boundary, so its statements would join
 * that `BEGIN`, and a rollback would restore a row the alarm had already
 * consumed and delivered.
 */
const FOREIGN_TRANSACTION_RETRY_MS = 10;

/**
 * A `better-sqlite3` binding value. `null` (not `undefined`) is the native
 * binding's own spelling of SQL `NULL` — the one place in this file that has
 * to use it, since better-sqlite3's FFI has no other way to write one.
 */
type SqliteBindable = bigint | Buffer | number | string | null;

/**
 * `better-sqlite3` rejects `undefined` bindings outright (`TypeError: … is
 * not supported`); the engine routinely passes `undefined` for an omitted
 * column. Same normalization the reference host applies to `node:sqlite`.
 */
const normalizeBinding = (value: unknown): SqliteBindable =>
    // eslint-disable-next-line unicorn/no-null -- converting to better-sqlite3's NULL sentinel, not returning null from this package's own API
    value === undefined ? null : (value as SqliteBindable);

/**
 * Build the `ShardSqlExec` (sync) executor over one `better-sqlite3`
 * connection.
 *
 * Unlike the `node:sqlite` reference host — which sniffs `select` off the
 * trimmed, lowercased query text to decide `.all()` vs `.run()` — this uses
 * `Statement.reader`, better-sqlite3's own classification of whether a
 * prepared statement produces rows. That is more correct (a `WITH … INSERT`
 * CTE, or `RETURNING`, is a writer that still lacks a leading `select`) and it
 * is the kind of hardening a real implementation earns over its own reference
 * host — a text-sniffing heuristic was good enough to unblock a TCK run, not
 * to ship.
 */
const createSql = (database: Database.Database, assertOwnTurn: (action: string) => void): ShardSqlExec => {
    return {
        // A live getter: recomputed per read from PRAGMA, matching Cloudflare's
        // "recomputed on each read, do not cache" contract note.
        get databaseSize(): number | undefined {
            const pageCount = database.pragma("page_count", { simple: true }) as number;
            const pageSize = database.pragma("page_size", { simple: true }) as number;

            return pageCount * pageSize;
        },
        exec: <Row = SqlRow>(query: string, ...bindings: ReadonlyArray<unknown>): ShardSqlCursor<Row> => {
            assertOwnTurn("run SQL");

            const statement = preparedStatement(database, query);
            const normalized = bindings.map((value) => normalizeBinding(value));

            // A read-only statement is left unrun until `raw()` streams it, which the SQL console does so its row cap can stop a
            // large result early. Every other access buffers on first use: an iterator over a live better-sqlite3 statement would
            // keep the connection busy, so engine code that writes inside a loop over a read would fail. Writers (and `RETURNING`,
            // which must not be re-run) still execute now.
            const lazy = statement.reader && statement.readonly;
            let rows: Row[] | undefined;

            const materialize = (): Row[] => {
                if (rows === undefined) {
                    // A deferred read runs when the caller consumes it, which can be after another task opened a transaction.
                    assertOwnTurn("run SQL");

                    if (statement.reader) {
                        rows = statement.all(...normalized) as Row[];
                    } else {
                        statement.run(...normalized);
                        rows = [];
                    }
                }

                return rows;
            };

            if (!lazy) {
                materialize();
            }

            // The statement is shared through the cache, so positional mode lasts only as long as this read, and ends even when the caller
            // stops early.
            const positionalRows = function* (): Generator<unknown[]> {
                // Runs on the first `next()`, so the check applies to the consumer's turn, not the `exec` call.
                assertOwnTurn("run SQL");
                statement.raw(true);

                try {
                    yield* statement.iterate(...normalized) as Iterable<unknown[]>;
                } finally {
                    statement.raw(false);
                }
            };

            return {
                // Both optional cursor capabilities are answered only for a reader, since `columns()` throws on a statement that returns
                // no data. `columnNames` runs nothing; `raw` streams, and is offered only where it can run the statement once.
                get columnNames(): string[] | undefined {
                    return statement.reader ? statement.columns().map((column) => column.name) : undefined;
                },
                [Symbol.iterator]: () => materialize()[Symbol.iterator](),
                one: () => {
                    const all = materialize();

                    if (all.length !== 1) {
                        throw new Error(`expected exactly one row, got ${String(all.length)}`);
                    }

                    return all[0] as Row;
                },
                ...(lazy ? { raw: positionalRows } : {}),
                toArray: () => [...materialize()],
            };
        },
    };
};

/**
 * Build the `ShardAlarms` surface: a timestamp persisted to SQLite, an
 * in-process `setTimeout` that delivers it, and — the part that makes the two
 * add up to the contract — a re-arm on construction.
 *
 * `ShardAlarms`'s docstring promises alarms "survive host recycling and fire at
 * the requested timestamp". Cloudflare gets both halves from the runtime: DO
 * storage holds the timestamp and workerd re-delivers `alarm()` to a freshly
 * woken object. A Node process has no runtime to lean on, so this host owns
 * both halves itself — the row in `_lunora_alarm` is the durable half, and
 * reading it back when a host is constructed over the same database file is the
 * delivery half. An alarm whose timestamp already elapsed while the process was
 * down fires immediately on the next construction rather than being dropped,
 * which is the at-least-once behavior a caller that scheduled it is owed.
 *
 * Delivery goes to `onAlarm`, because `ShardAlarms` deliberately has no
 * callback of its own — on Cloudflare the runtime invokes the DO's `alarm()`
 * method, so the contract models scheduling and leaves delivery to the host.
 * A caller that supplies no `onAlarm` still gets the durable timestamp and the
 * `get()`-clears-on-fire transition; it simply has nowhere for the wakeup to
 * land.
 *
 * Two things follow from owning delivery that a host leaning on a runtime gets
 * for free, and this one used to get wrong: a handler that throws is
 * re-delivered with backoff rather than dropped, and an alarm mutation made
 * inside a `transaction` lands with that transaction rather than ahead of it.
 */
const createAlarms = (
    database: Database.Database,
    transaction: { assertOwnTurn: (action: string) => void; inside: () => boolean },
    onAlarm?: () => Promise<void> | void,
    shardKey?: string,
    trackDelivery: (delivery: Promise<void>) => void = () => {},
    onFailure: (label: string) => void = () => {},
): { alarms: ShardAlarms; commit: () => void; dispose: () => void; rollback: () => void; suspend: () => void } => {
    let alarmAt: number | undefined;
    let alarmTimeout: ReturnType<typeof setTimeout> | undefined;
    /** Set by {@link suspend}: nothing is armed or claimed any more, so the durable row outlives this process for a restart. */
    let suspended = false;
    let attempts = 0;

    /**
     * An alarm mutation made inside a `transaction`, held until it commits.
     *
     * The durable row is written through the caller's open transaction and
     * rolls back with it, but the in-memory timestamp and the `setTimeout` are
     * process state with no rollback of their own — arming them eagerly left a
     * shard that fired an alarm this process still believed in and no restart
     * would ever re-deliver. Deferring the arm to commit makes the two halves
     * agree; `get()` still reads the pending value, because a transaction must
     * observe its own writes.
     */
    let pending: undefined | { at: number | undefined };

    database.exec("CREATE TABLE IF NOT EXISTS _lunora_alarm (id INTEGER PRIMARY KEY CHECK (id = 0), scheduled_for INTEGER NOT NULL)");

    // Prepared after the `CREATE TABLE` above, which they need to compile against.
    const deleteAlarm = database.prepare("DELETE FROM _lunora_alarm WHERE id = 0");
    const upsertAlarm = database.prepare<[number]>(
        "INSERT INTO _lunora_alarm (id, scheduled_for) VALUES (0, ?) ON CONFLICT (id) DO UPDATE SET scheduled_for = excluded.scheduled_for",
    );
    const insertAlarmIfEmpty = database.prepare<[number]>("INSERT INTO _lunora_alarm (id, scheduled_for) VALUES (0, ?) ON CONFLICT (id) DO NOTHING");
    const selectAlarm = database.prepare<[], { scheduled_for: number }>("SELECT scheduled_for FROM _lunora_alarm WHERE id = 0");
    const deleteFiredAlarm = database.prepare<[number]>("DELETE FROM _lunora_alarm WHERE id = 0 AND scheduled_for = ?");

    const persist = (timestamp: number | undefined): void => {
        if (timestamp === undefined) {
            deleteAlarm.run();
        } else {
            upsertAlarm.run(timestamp);
        }
    };

    const persistIfEmpty = (timestamp: number): boolean => insertAlarmIfEmpty.run(timestamp).changes > 0;

    /**
     * Claim the alarm that just fired by deleting its row, and report whether
     * this call is the one that did. The delete is conditional on the timestamp
     * and atomic in SQLite, so when two processes share one database file and
     * both re-armed the same row, exactly one sees `changes === 1` and delivers.
     */
    const consume = (firedAt: number): boolean => deleteFiredAlarm.run(firedAt).changes > 0;

    /**
     * Set while the armed timer is only waiting for another task's transaction to
     * end, so a rollback can deliver straight away instead of waiting it out.
     */
    let waitingOnTransaction = false;
    let resyncTimeout: ReturnType<typeof setTimeout> | undefined;

    /**
     * Failed deliveries whose retry row waits for another task's transaction to end, each with the call that settles its
     * tracked delivery. A queue of their own, polled on their own timer: in the alarm timer slot, a re-arm (a set, a commit,
     * a resync) cancelled the wait and left the delivery pending forever, holding every drain until its deadline.
     */
    const waitingRetries = new Set<{ retry: () => void; settle: () => void }>();
    let retryTimeout: ReturnType<typeof setTimeout> | undefined;

    /**
     * Bumped whenever a `set` or `delete` is applied. A retry still waiting from before it is superseded: that call owns the
     * next wakeup (or its absence), as it did when the wait shared the timer slot.
     */
    let alarmGeneration = 0;

    const clearAlarmTimeout = (): void => {
        if (alarmTimeout !== undefined) {
            clearTimeout(alarmTimeout);
            alarmTimeout = undefined;
        }

        waitingOnTransaction = false;
    };

    /**
     * Hold `step` in the alarm timer slot until the open transaction ends. A
     * fresh `set` or `delete` replaces the wait, and either one owns the next
     * wakeup instead.
     */
    const afterTransaction = (step: () => void): void => {
        alarmTimeout = setTimeout(() => {
            alarmTimeout = undefined;
            waitingOnTransaction = false;
            step();
        }, FOREIGN_TRANSACTION_RETRY_MS);
        waitingOnTransaction = true;
    };

    /** Arm the timer for whatever alarm the durable row holds, if it holds one. */
    const armFromRow = (): void => {
        const durable = selectAlarm.get();

        if (durable !== undefined) {
            alarmAt = durable.scheduled_for;
            // eslint-disable-next-line @typescript-eslint/no-use-before-define -- `arm` and the delivery steps are mutually recursive (a delivery re-arms, an arm delivers)
            arm(durable.scheduled_for);
        }
    };

    /**
     * Re-arm a consumed alarm whose handler threw, with backoff. A throwing
     * handler must not become an unhandled rejection that takes the process
     * down, but it must not lose the wakeup either. workerd isolates a throwing
     * `alarm()` AND re-delivers it with backoff; a host that only isolated it
     * deleted the row before delivery and then swallowed the rejection, so
     * nothing re-armed and the loop that alarm drives (a TTL sweep, a
     * global-shape poll, a scheduler GC) stopped for good.
     */
    // `onSettled` runs once the retry is decided and, when there is one, written: a drain waits for it, so a shutdown cannot
    // close the database between a failed delivery (whose row was already consumed) and the row that retries it.
    const retryFailedDelivery = (onSettled: () => void, firedAt: number, generation = alarmGeneration): void => {
        if (!database.open || alarmAt !== undefined || generation !== alarmGeneration) {
            // Nothing to retry against, or the handler rescheduled before it failed, or a set or delete came after it — that
            // alarm owns the next wakeup.
            onSettled();

            return;
        }

        // A retry row written inside another task's transaction would vanish
        // with its rollback, and the wakeup with it.
        if (database.inTransaction) {
            waitingRetries.add({
                retry: () => {
                    // eslint-disable-next-line @typescript-eslint/no-use-before-define -- the guarded writer wraps this function
                    writeRetry(onSettled, firedAt, generation);
                },
                settle: onSettled,
            });
            // eslint-disable-next-line @typescript-eslint/no-use-before-define -- the poll and the retry call each other until the transaction ends
            retryTimeout ??= setTimeout(pollWaitingRetries, FOREIGN_TRANSACTION_RETRY_MS);

            return;
        }

        attempts += 1;

        if (attempts > ALARM_RETRY_LIMIT) {
            attempts = 0;
            onSettled();

            return;
        }

        const retryAt = Date.now() + ALARM_RETRY_BASE_MS * 2 ** (attempts - 1);

        // Only into an empty slot: another process over this file may have
        // scheduled a newer alarm since this one was consumed, and its timer
        // delivers only while the row still holds its timestamp. That alarm
        // owns the next wakeup, so follow it instead of overwriting it.
        if (persistIfEmpty(retryAt)) {
            alarmAt = retryAt;
            // eslint-disable-next-line @typescript-eslint/no-use-before-define -- `arm` and the delivery steps are mutually recursive (a delivery re-arms, an arm delivers)
            arm(retryAt);
            onSettled();

            return;
        }

        attempts = 0;
        armFromRow();
        onSettled();
    };

    /**
     * Write a failed delivery's retry, guarded: the write itself can throw (`SQLITE_BUSY` from another process on the file,
     * a broken table). Such a failure is logged with its cause and recorded for the drain's result, and the delivery still
     * settles, so it never leaves a drain waiting, never rejects one, and is never dropped without a trace.
     */
    const writeRetry = (onSettled: () => void, firedAt: number, generation = alarmGeneration, writeAttempt = 0): void => {
        const attemptsBefore = attempts;

        try {
            retryFailedDelivery(onSettled, firedAt, generation);
        } catch (error: unknown) {
            // The write did not happen, so it does not spend the alarm's own retry budget.
            attempts = attemptsBefore;

            // Contention passes (another process's lock, a checkpoint): try the write again with backoff before giving up,
            // with the delivery still tracked, so a drain waits for the outcome rather than closing over a lost alarm.
            if (database.open && writeAttempt + 1 < RETRY_WRITE_ATTEMPTS) {
                waitingRetries.add({
                    retry: () => {
                        writeRetry(onSettled, firedAt, generation, writeAttempt + 1);
                    },
                    settle: onSettled,
                });
                // eslint-disable-next-line @typescript-eslint/no-use-before-define -- the poll and the retry call each other until the write lands
                retryTimeout ??= setTimeout(pollWaitingRetries, ALARM_RETRY_BASE_MS * 2 ** writeAttempt);

                return;
            }

            const due = new Date(firedAt).toISOString();

            // eslint-disable-next-line no-console -- the alarm is lost here, so the log is the only record of it and of why
            console.error(
                "[@lunora/platform-node] the retry of the alarm due %s on shard %s could not be written after %d attempts, so that alarm is lost",
                due,
                shardKey ?? "(unnamed)",
                writeAttempt + 1,
                error,
            );
            onFailure(`shard ${shardKey ?? "(unnamed)"}: the retry of the alarm due ${due} could not be written`);
            onSettled();
        }
    };

    /** Run the waiting retries once the transaction they wait for has ended; until then, look again shortly. */
    const pollWaitingRetries = (): void => {
        retryTimeout = undefined;

        if (database.open && database.inTransaction) {
            retryTimeout = setTimeout(pollWaitingRetries, FOREIGN_TRANSACTION_RETRY_MS);

            return;
        }

        // A snapshot, cleared first: a retry that meets a new transaction queues itself again, and iterating the live set
        // would visit that new entry in the same loop, forever.
        const due = [...waitingRetries];

        waitingRetries.clear();

        for (const waiting of due) {
            waiting.retry();
        }
    };

    /**
     * Deliver the alarm armed for `ms`, once no other task holds a transaction
     * open. `claimFailures` counts claims of this same timestamp that threw.
     */
    const fire = (ms: number, claimFailures = 0): void => {
        if (suspended) {
            return;
        }

        // Captured before the handler runs: a handler that deletes (or resets) its own alarm and then throws has decided the
        // next wakeup, so the retry for this delivery is superseded, not written over that decision.
        const generation = alarmGeneration;

        // The timer is not a boundary, so the consume below would join an open
        // `BEGIN`: delivered now, then restored by that transaction's rollback
        // and delivered again.
        if (database.open && database.inTransaction) {
            afterTransaction(() => {
                fire(ms, claimFailures);
            });

            return;
        }

        alarmAt = undefined;

        // A caller may close the database before this timer fires — e.g.
        // it set a future alarm, then tore the platform down (process
        // shutdown, test cleanup). `persist` runs a prepared statement
        // against `database`; on a closed better-sqlite3 connection that
        // throws synchronously *inside* the `setTimeout` callback, which
        // is an uncaught exception Node has no way to route back to a
        // caller's try/catch — it crashes the process. Guard on the
        // connection's own open/closed state rather than trying to track
        // "did dispose() already run" separately, since `close()` is the
        // one fact that actually determines whether `.run()` is safe.
        if (!database.open) {
            return;
        }

        // Clear the durable row BEFORE delivering. An `onAlarm` that throws
        // (or that itself schedules the next alarm, which is the normal
        // pattern) must not race a stale row: the timestamp this timer just
        // consumed is spent either way, and leaving it behind would re-fire
        // it on the next construction over this database. Conditional on
        // the timestamp: a transaction may have persisted a newer alarm
        // while this timer was still armed, and that row is not ours.
        try {
            if (!consume(ms)) {
                // Another process over this file claimed the row first (or a
                // newer alarm replaced it); delivering again would fire it twice.
                // A replacing alarm is armed by its own commit, but a timer that
                // was armed for it may have been dropped, so re-arm from the row.
                armFromRow();

                return;
            }
        } catch {
            // Another process holds the file's lock (`SQLITE_BUSY`) during the
            // claim or the row lookup. A throw here is uncaught in a timer
            // callback and ends the process.
            // The failed delete left the row in place, so back off and claim it
            // again; past the limit the row stays for the next construction.
            alarmAt = ms;

            if (claimFailures < ALARM_RETRY_LIMIT) {
                alarmTimeout = setTimeout(
                    () => {
                        alarmTimeout = undefined;
                        fire(ms, claimFailures + 1);
                    },
                    ALARM_RETRY_BASE_MS * 2 ** claimFailures,
                );
            }

            return;
        }

        // The whole delivery is one tracked unit, the retry write included, so a drain sees the alarm busy until it is. Tracked
        // before `onAlarm` starts: its synchronous part runs with the alarm already cleared, and a registry asking whether this
        // shard is idle then (the handler opening another shard) must see the delivery, or it closes the shard under it.
        let deliver: (run: Promise<void>) => void = () => {};

        trackDelivery(
            new Promise<void>((resolve) => {
                deliver = resolve;
            }),
        );
        deliver(
            (async (): Promise<void> => {
                await onAlarm?.();
                attempts = 0;
            })().catch(async (error: unknown) => {
                // eslint-disable-next-line no-console -- the alarm is retried silently, so the log is the only trace of why it failed
                console.error("[@lunora/platform-node] alarm handler on shard %s threw; retrying with backoff", shardKey ?? "(unnamed)", error);
                await new Promise<void>((resolve) => {
                    writeRetry(resolve, ms, generation);
                });
            }),
        );
    };

    /**
     * Arm the in-process timer for `ms`. Shared by `set` and by the
     * construction-time re-arm below, so a restored alarm fires through exactly
     * the same path as a freshly scheduled one.
     */
    const arm = (ms: number): void => {
        clearAlarmTimeout();

        if (suspended) {
            return;
        }

        const delay = Math.max(0, ms - Date.now());

        // `setTimeout` clamps any delay above 2^31 - 1 ms (~24.8 days) down to
        // 1 ms and warns (`TimeoutOverflowWarning`), so an alarm set further
        // out would fire immediately — the durable row deleted, the wakeup
        // weeks early, the original timestamp unrecoverable. Re-arm in
        // maximum-sized chunks until the target is close enough to pass whole.
        if (delay > MAX_TIMEOUT_MS) {
            alarmTimeout = setTimeout(() => {
                arm(ms);
            }, MAX_TIMEOUT_MS);

            return;
        }

        alarmTimeout = setTimeout(() => {
            alarmTimeout = undefined;
            fire(ms);
        }, delay);
    };

    const alarms: ShardAlarms = {
        delete: () => {
            // The connection's own open state IS closed-ness (see the module
            // docstring below and `dispose`'s callback comment) — checked
            // BEFORE any mutation, so a closed platform's alarm state is never
            // touched by a call that is about to throw.
            if (!database.open) {
                throw new Error("platform closed: cannot delete an alarm");
            }

            transaction.assertOwnTurn("delete an alarm");

            attempts = 0;
            persist(undefined);

            if (transaction.inside()) {
                pending = { at: undefined };

                return;
            }

            alarmGeneration += 1;
            alarmAt = undefined;
            clearAlarmTimeout();
        },
        // The contract's `get` returns `number | null`, not `number | undefined`
        // — the one place this file's internal `undefined` convention has to
        // cross back over the contract boundary.
        // eslint-disable-next-line unicorn/no-null -- platform contract uses null
        get: () => (pending === undefined ? alarmAt : pending.at) ?? null,
        set: (timestamp: number | Date) => {
            if (!database.open) {
                throw new Error("platform closed: cannot set an alarm");
            }

            transaction.assertOwnTurn("set an alarm");

            const ms = typeof timestamp === "number" ? timestamp : timestamp.getTime();

            attempts = 0;
            persist(ms);

            if (transaction.inside()) {
                pending = { at: ms };

                return;
            }

            alarmGeneration += 1;
            alarmAt = ms;
            arm(ms);
        },
    };

    /** Apply an alarm mutation the enclosing transaction just committed. */
    const commit = (): void => {
        if (pending === undefined) {
            return;
        }

        const { at } = pending;

        pending = undefined;
        alarmGeneration += 1;

        if (at === undefined) {
            alarmAt = undefined;
            clearAlarmTimeout();

            return;
        }

        alarmAt = at;
        arm(at);
    };

    /**
     * Re-sync the timer with the durable row a rollback restored. A timer that
     * came due while the transaction was open is waiting it out, and only the
     * restored row says whether the alarm is still due.
     */
    const resync = (): void => {
        resyncTimeout = undefined;

        if (!database.open) {
            return;
        }

        // Still inside a transaction (a failed `ROLLBACK`, or another `BEGIN` on
        // the connection): the row read here would be its uncommitted view.
        if (database.inTransaction) {
            resyncTimeout = setTimeout(resync, FOREIGN_TRANSACTION_RETRY_MS);

            return;
        }

        const durable = selectAlarm.get();

        // A timer waiting out the transaction is re-armed too, so the alarm is delivered now that it has ended.
        if (durable !== undefined && (alarmTimeout === undefined || waitingOnTransaction || alarmAt !== durable.scheduled_for)) {
            alarmAt = durable.scheduled_for;
            arm(durable.scheduled_for);
        }
    };

    /** Discard an alarm mutation whose transaction rolled back. Called after the `ROLLBACK`. */
    const rollback = (): void => {
        pending = undefined;

        if (resyncTimeout !== undefined) {
            clearTimeout(resyncTimeout);
        }

        resync();
    };

    const dispose = (): void => {
        clearAlarmTimeout();

        if (resyncTimeout !== undefined) {
            clearTimeout(resyncTimeout);
            resyncTimeout = undefined;
        }

        if (retryTimeout !== undefined) {
            clearTimeout(retryTimeout);
            retryTimeout = undefined;
        }

        // Settled, never dropped: a delivery left waiting would hold its drain until the deadline. Logged, since its retry is lost.
        for (const waiting of waitingRetries) {
            // eslint-disable-next-line no-console -- the retry is given up here, so the log is the only record of it
            console.error(
                "[@lunora/platform-node] alarm retry on shard %s given up: the database closed while it waited for another transaction to end",
                shardKey ?? "(unnamed)",
            );
            waiting.settle();
        }

        waitingRetries.clear();
    };

    // Re-arm whatever the last process left behind. `Math.max(0, …)` inside
    // `arm` means an alarm whose time passed while nothing was running fires on
    // the next tick rather than never — late, but delivered.
    armFromRow();

    // Stop arming and claiming, without touching the row: a closing registry must not start a delivery its dispose would cut
    // short, and the alarm then fires after a restart instead. A delivery already running finishes, retry write included.
    const suspend = (): void => {
        suspended = true;
        clearAlarmTimeout();

        if (resyncTimeout !== undefined) {
            clearTimeout(resyncTimeout);
            resyncTimeout = undefined;
        }
    };

    return { alarms, commit, dispose, rollback, suspend };
};

/** Options for {@link createNodeShardHost}. */
interface NodeShardHostOptions {
    /**
     * Called when a durable alarm comes due — this host's stand-in for the
     * `alarm()` method workerd invokes on a Durable Object. Fires for alarms
     * set during this process's lifetime AND for one restored from
     * `_lunora_alarm` when the host is constructed over an existing database,
     * including an alarm whose time elapsed while nothing was running.
     *
     * A handler that throws is isolated to its own delivery — it never reaches
     * the caller that set the alarm, because by then that call has long
     * returned — and the wakeup is then re-delivered with backoff up to
     * {@link ALARM_RETRY_LIMIT} times, the way workerd retries a throwing
     * `alarm()`. Delivery is at-least-once, so the handler must tolerate
     * running twice for one scheduled timestamp.
     */
    onAlarm?: () => Promise<void> | void;

    /**
     * SQLite database file. Defaults to `:memory:` (matching the reference
     * host) — pass a real path to exercise cross-process persistence, the one
     * axis the in-memory reference host cannot.
     */
    path?: string;

    /**
     * The shard key this host serves, threaded through to `ShardHost.shardKey`.
     * Cloudflare derives this from `state.id.name`; a Node host has no
     * equivalent addressing scheme, so the caller supplies it.
     */
    shardKey?: string;
}

/**
 * Build a `ShardHost` over a real `better-sqlite3` database.
 *
 * `runSerialized` and `transaction` share **one** boundary lock, because they
 * write **one** `better-sqlite3` connection. `transaction` issues raw
 * `BEGIN`/`COMMIT`/`ROLLBACK` — legal here (unlike inside a Cloudflare Durable
 * Object, where the runtime forbids it and callers must use
 * `storage.transaction`) because better-sqlite3 is a plain embedded database
 * with no platform-level transaction primitive layered over it.
 *
 * ## Why one lane and not two
 *
 * This host shipped with two private tail chains, one per entry point, so each
 * serialized against itself and neither against the other. `runSerialized`
 * issues no `BEGIN` of its own, so one of its closures overlapping a bare
 * `transaction()` wrote straight into that transaction's span. `assertOwnTurn`
 * below catches the write — it is the only reason this host never silently lost
 * one the way an unguarded connection would — but catching it is not the same
 * as preventing it, and the refusal lands in the wrong place:
 *
 * 1. A `runSerialized` closure writes a row. Nothing is open, so it commits.
 * 2. It awaits (a scheduler hop, an `onShardInit` read, any real I/O).
 * 3. A bare `transaction()` runs `BEGIN` while it is parked. `transaction` is
 * a public contract surface, and `./node-shard-state` re-exports it as the
 * `storage.transaction` member `ShardDO` documents as "the platform
 * primitive", so a subclass reaches one without going through the engine.
 * 4. The closure resumes and its next write is refused with
 * `SHARD_UNAVAILABLE`, so `runSerialized` **rejects** — with step 1 already
 * durable.
 *
 * The boundary the contract promises is atomic-or-nothing to its caller tore in
 * half: a rejection the caller will retry, on top of a write the retry now
 * re-applies. That is `runSerialized`'s "no two closures interleave" guarantee
 * broken by a `transaction` it was never serialized against.
 *
 * ## Why the lock is re-entrant, and why `AsyncLocalStorage` is what makes it so
 *
 * The engine composes the two, and stacks them: `ShardRunner.runInTransaction`
 * is `runSerialized(() => transaction(work))` (`@lunora/shard-engine`), and
 * `ShardDO.fetch` widens a mutation dispatch carrying `x-lunora-mutation-id`
 * into a *further* `runSerialized` span around it (`@lunora/do`). Under two
 * plain FIFO chains that outer span is already fatal on this host — the inner
 * `runSerialized` waits on a `tail` that only settles when the outer closure it
 * is running inside resolves, and because nothing ever resets that `tail`, the
 * shard's write lane is wedged for the life of the process rather than for the
 * life of the request.
 *
 * So the lock is skipped for a boundary opened from inside a boundary, and
 * `AsyncLocalStorage` is the only thing that can tell that case from the one
 * that must queue: its store follows a single call's own await chain without
 * leaking into a sibling chain. A held boolean cannot — it reads `true` for an
 * unrelated *second top-level* `transaction()` too, which would then nest a raw
 * `BEGIN` on a connection already inside one. This is the same distinction
 * workerd's `blockConcurrencyWhile` draws natively with "does not queue events
 * initiated as part of the callback itself", which is what
 * `@lunora/platform-cloudflare` leans on for the identical composition.
 *
 * The returned `dispose()` is this host's lifecycle owner: it clears the
 * pending alarm `setTimeout` (so it can never fire against a connection this
 * call is about to close) and then closes the database. Call it whenever a
 * caller is done with the host — composition roots (`createNodePlatform`,
 * the conformance host) route their own `close()`/`cleanup()` through it
 * rather than closing `database` directly, so the alarm timer and the
 * connection are always retired together.
 */
/** What {@link createNodeShardHost} returns. */
interface NodeShardHostParts {
    /** Settles once every alarm delivery running now (its handler and any retry write) has; `undefined` when none is. */
    alarmsSettled: () => Promise<unknown> | undefined;
    database: Database.Database;
    dispose: () => void;
    drain: () => Promise<void>;
    host: ShardHost;
    pendingAlarms: () => number;
    pendingBackground: () => number;
    /** Stop arming and claiming alarms, leaving the durable row for a restart. One-way: a closing registry calls it. */
    suspendAlarms: () => void;
    /** The failures recorded since the last call, which a drain reports in its result; each is also logged when it happens. */
    takeFailures: () => string[];
}

/** Everything {@link createNodeShardHost} builds over an open `database`. It may throw partway; the caller then closes it. */
const composeNodeShardHost = (database: Database.Database, options: NodeShardHostOptions): NodeShardHostParts => {
    database.pragma("journal_mode = WAL");

    /**
     * Whether the caller is running inside this host's own `transaction`.
     *
     * Cloudflare's isolation here is the input gate: while a mutation holds
     * `blockConcurrencyWhile`, no other event is delivered to the object, so
     * nothing else can read the transaction's uncommitted rows. A Node process
     * has no such gate — dispatch never enters this host — and every caller
     * shares one `better-sqlite3` connection, on which an open `BEGIN`'s writes
     * are visible to any read issued from another task while the mutation
     * awaits real I/O. `ShardSqlExec.exec` is synchronous and so cannot be
     * queued behind the closure the way Cloudflare queues the whole dispatch;
     * what it CAN do is refuse, which keeps `ShardHost`'s "no partial writes are
     * observable" true instead of answering with rows that are about to roll
     * back.
     *
     * A query dispatch, a subscription seed and a subscription refresh never get
     * here: `ShardDO` runs them through `runShared` below, which holds them
     * until the transaction commits. The refusal is the backstop for everything
     * that does not take that lock (an alarm, the request-log write).
     *
     * The refusal is `SHARD_UNAVAILABLE`/503 — catalogued and retryable —
     * rather than a bare `Error`; an uncatalogued throw is redacted to an
     * `INTERNAL` 500 by `toErrorBody`, which no client retries, turning an
     * ordinary "not this instant" into a hard failure. `SHARD_UNAVAILABLE` is
     * already in the runtime's and the client's transient set.
     */
    const transactionScope = new AsyncLocalStorage<true>();
    let transactionOpen = false;

    const assertOwnTurn = (action: string): void => {
        if (transactionOpen && transactionScope.getStore() !== true) {
            throw new LunoraError("SHARD_UNAVAILABLE", `shard busy: cannot ${action} while another task holds this shard's transaction`);
        }
    };

    const sql = createSql(database, assertOwnTurn);
    /** Alarm deliveries still running, each until its retry (if any) is written; `drain()` waits for them. */
    const deliveries = new Set<Promise<void>>();
    /** Work that failed where nobody could be told: reported, then cleared, by the next drain's result. */
    const failures: string[] = [];
    const {
        alarms,
        commit: commitAlarms,
        dispose: disposeAlarms,
        suspend: suspendAlarms,
        rollback: rollbackAlarms,
    } = createAlarms(
        database,
        { assertOwnTurn, inside: () => transactionScope.getStore() === true },
        options.onAlarm,
        options.shardKey,
        (delivery) => {
            deliveries.add(delivery);
            delivery
                .then(() => deliveries.delete(delivery))
                .catch((error: unknown) => {
                    // Unreachable by construction (every failure path above is caught), so reaching it is a bug worth a record.
                    deliveries.delete(delivery);
                    // eslint-disable-next-line no-console -- an alarm delivery failed outside its own handling; this is its only record
                    console.error(
                        "[@lunora/platform-node] an alarm delivery on shard %s failed outside its retry handling",
                        options.shardKey ?? "(unnamed)",
                        error,
                    );
                    failures.push(`shard ${options.shardKey ?? "(unnamed)"}: an alarm delivery failed outside its retry handling`);
                });
        },
        (label) => {
            failures.push(label);
        },
    );

    /**
     * Background work handed to `waitUntil`, held until it settles.
     *
     * Retaining the promise is the whole job: a Node process has no
     * request/response boundary to extend past, so the only thing the contract's
     * `waitUntil` can meaningfully do here is make sure the work is not
     * dropped*. A bare no-op left a rejected background promise with no
     * handler attached, which Node surfaces as an unhandled rejection and — on
     * the default `--unhandled-rejections=throw` — kills the process. The set
     * also gives `drain()` something to await on shutdown.
     */
    const background = new Set<Promise<unknown>>();

    /**
     * Set for the duration of a boundary's closure, and readable only from that
     * closure's own await chain. See this module's `createNodeShardHost`
     * docstring for why a plain boolean would be wrong here.
     *
     * Deliberately NOT `transactionScope`, which is a different question with a
     * different answer. `transactionScope` means "my chain owns the open
     * `BEGIN`", and two things read it: `assertOwnTurn`, to decide whether SQL
     * is refused, and `createAlarms`' `inside`, to decide whether an alarm
     * mutation is held until commit. Widening it to every `runSerialized`
     * closure would re-open the hazard this fix closes from the other side — a
     * plain serialized closure would be waved through `assertOwnTurn` while an
     * unrelated transaction is open — and would strand every alarm it set in
     * `pending`, since nothing commits a transaction that was never begun.
     * `transactionScope` is a strict subset of this store, not a synonym for it.
     */
    const insideBoundary = new AsyncLocalStorage<true>();

    /**
     * The shared holder whose chain the caller is on. An object per holder, not
     * `true`: work a read started can outlive it (a `waitUntil` promise), and
     * a stale store must not pass for a live holder, or a boundary requested
     * from it would wait to upgrade a holder that has already left.
     */
    const sharedScope = new AsyncLocalStorage<{ active: boolean }>();

    /**
     * A reader/writer lock: `runShared` closures are the readers, boundaries
     * the writer. Queued requests are admitted in call order, readers in a run
     * together, a writer only once no reader is running, and a reader that
     * arrives while a writer waits queues behind it, so a stream of reads
     * cannot starve a mutation.
     */
    const waiting: { admit: () => void; exclusive: boolean }[] = [];
    let readers = 0;
    let writing = false;
    /** A reader waiting to take the writer lock, with the holder it upgrades; it goes before everything queued. */
    let upgrading: { admit: () => void; holder: { active: boolean } } | undefined;

    /**
     * An upgrade whose read returned without awaiting the operation it started has no reader left to wait for: it
     * becomes an ordinary writer at the head of the queue, where it would have run anyway.
     */
    const dropOrphanedUpgrade = (): void => {
        if (upgrading?.holder.active === false) {
            waiting.unshift({ admit: upgrading.admit, exclusive: true });
            upgrading = undefined;
        }
    };

    const admitWaiting = (): void => {
        dropOrphanedUpgrade();

        if (writing) {
            return;
        }

        if (upgrading !== undefined) {
            // The upgrader is itself a reader, so it runs once it is the only one.
            if (readers === 1) {
                const { admit } = upgrading;

                upgrading = undefined;
                writing = true;
                admit();
            }

            return;
        }

        while (waiting.length > 0) {
            const next = waiting[0] as { admit: () => void; exclusive: boolean };

            if (next.exclusive) {
                if (readers === 0) {
                    waiting.shift();
                    writing = true;
                    next.admit();
                }

                return;
            }

            waiting.shift();
            readers += 1;
            next.admit();
        }
    };

    const enqueue = (exclusive: boolean): Promise<void> =>
        new Promise<void>((resolve) => {
            waiting.push({ admit: resolve, exclusive });
            admitWaiting();
        });

    const releaseWriter = (): void => {
        writing = false;
        admitWaiting();
    };

    /**
     * Take the writer lock from inside a reader's chain (a query path that
     * reaches `runSerialized`, such as a cold module load): wait until this
     * reader is the only one, then run. Only one reader may wait to upgrade at a
     * time: two would each wait for the other to leave, forever, so the second
     * is refused with the same retryable error `assertOwnTurn` throws.
     */
    const upgrade = async (holder: { active: boolean }): Promise<void> => {
        dropOrphanedUpgrade();

        if (upgrading !== undefined) {
            throw new LunoraError("SHARD_UNAVAILABLE", "shard busy: another read on this shard is already waiting to take its writer lock");
        }

        await new Promise<void>((resolve) => {
            upgrading = { admit: resolve, holder };
            admitWaiting();
        });
    };

    /**
     * Hold the shard's single-writer lock for `function_`, or run it in place
     * when the caller's own chain already holds it.
     *
     * The re-entrant branch takes no queue slot at all, so it cannot deadlock on
     * the lock its own caller is holding. The queueing branch claims its slot
     * synchronously, inside `enqueue`, so boundaries are admitted in call order.
     */
    const withBoundary = async <T>(function_: () => Promise<T>): Promise<T> => {
        if (insideBoundary.getStore() === true) {
            return await function_();
        }

        const holder = sharedScope.getStore();

        await (holder?.active === true ? upgrade(holder) : enqueue(true));

        try {
            // `return await`, not a bare `return`: the rejection has to reach
            // the `finally`, or a boundary whose closure threw never releases
            // the lock and the shard wedges for good. `await` re-throws by
            // identity, which `ShardHost`'s error-identity requirement pins.
            return await insideBoundary.run(true, function_);
        } finally {
            releaseWriter();
        }
    };

    /**
     * Run a read under the shared side of the lock. In place on a chain that
     * already holds either side: inside a boundary it may read the
     * transaction's own rows, as the mutation itself can.
     */
    const runShared = async <T>(function_: () => Promise<T>): Promise<T> => {
        if (insideBoundary.getStore() === true || sharedScope.getStore()?.active === true) {
            return await function_();
        }

        // Uncontended reads take the lock synchronously, so an idle shard pays no extra tick per query.
        if (writing || upgrading !== undefined || waiting.length > 0) {
            await enqueue(false);
        } else {
            readers += 1;
        }

        const holder = { active: true };

        try {
            return await sharedScope.run(holder, function_);
        } finally {
            holder.active = false;
            readers -= 1;
            admitWaiting();
        }
    };

    const runSerialized: ShardHost["runSerialized"] = <T>(function_: () => Promise<T>): Promise<T> => withBoundary(function_);

    const runTransaction = async <T>(function_: () => Promise<T>): Promise<T> => {
        database.exec("BEGIN");
        transactionOpen = true;

        try {
            const result = await transactionScope.run(true, function_);

            database.exec("COMMIT");
            transactionOpen = false;
            commitAlarms();

            return result;
        } catch (error) {
            transactionOpen = false;

            try {
                database.exec("ROLLBACK");
            } catch {
                // A failed rollback (a handle closed mid-transaction by a teardown
                // racing an in-flight mutation, or inner work that already ended
                // the transaction) must not mask the original throw — the caller
                // needs the real failure, not the cleanup's. `@lunora/testing`'s
                // harness copy of this guards it; the two host copies did not.
            }

            // After the ROLLBACK, so it re-syncs the timer with the restored row.
            rollbackAlarms();

            throw error;
        }
    };

    const transaction: ShardHost["transaction"] = <T>(function_: () => Promise<T>): Promise<T> => withBoundary(async () => runTransaction(function_));

    const host: ShardHost = {
        alarms,
        runSerialized,
        runShared,
        shardKey: options.shardKey,
        sql,
        transaction,
        waitUntil: (promise) => {
            const tracked = promise
                .catch((error: unknown) => {
                    // Background work that fails has no caller left to tell, so the log is the only place it surfaces;
                    // the error object carries its stack and cause.
                    // eslint-disable-next-line no-console -- background work has no caller left to tell, so the log is the only trace of its failure
                    console.error("[@lunora/platform-node] work handed to waitUntil on shard %s failed", options.shardKey ?? "(unnamed)", error);
                })
                .finally(() => {
                    background.delete(tracked);
                });

            background.add(tracked);
        },
    };

    /**
     * Wait for every promise handed to `waitUntil` to settle.
     *
     * Kept separate from `dispose()` because the two answer different
     * questions: `dispose()` releases handles and must stay synchronous (it
     * backs `Symbol.dispose`), while draining is inherently awaitable. A
     * graceful shutdown does `await drain()` then `dispose()`; a test that only
     * needs the file handle back calls `dispose()` alone. Re-entrant by
     * construction: each pass awaits the set as it stood, and background work
     * that spawns more background work is picked up by the next loop.
     */
    const drain = async (): Promise<void> => {
        while (background.size > 0 || deliveries.size > 0) {
            // Settled, not all-or-nothing: one failed task must not stop the drain from waiting for the rest.
            // eslint-disable-next-line no-await-in-loop -- sequential is the point: each pass drains the set as it stood, and background work that spawned more background work is picked up by the next iteration. Hoisting the await out would settle only the first generation.
            await Promise.allSettled([...background, ...deliveries]);
        }
    };

    const dispose = (): void => {
        disposeAlarms();

        if (database.open) {
            database.close();
        }
    };

    // How many `waitUntil` promises are unsettled, so a registry drain can tell an idle shard from one that gained work after
    // its own drain resolved.
    return {
        alarmsSettled: () => (deliveries.size === 0 ? undefined : Promise.allSettled(deliveries)),
        database,
        dispose,
        drain,
        host,
        pendingAlarms: () => deliveries.size,
        pendingBackground: () => background.size,
        suspendAlarms,
        takeFailures: () => failures.splice(0),
    };
};

const createNodeShardHost = (options: NodeShardHostOptions = {}): NodeShardHostParts => {
    const database = new Database(options.path ?? ":memory:");

    // Write-mode setup (the WAL switch, the schema) can fail on a database that opened fine, such as a read-only file. The
    // handle is released then, so a shard that cannot be opened leaves nothing behind for its caller to leak.
    try {
        return composeNodeShardHost(database, options);
    } catch (error: unknown) {
        database.close();

        throw error;
    }
};

export type { NodeShardHostOptions };
export { createNodeShardHost };
