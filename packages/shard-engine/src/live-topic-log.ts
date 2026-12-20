/**
 * The message log behind a live topic that declares `retain`.
 *
 * A live publish is fire-and-forget fan-out. A topic that keeps its recent messages gives a late or
 * reconnecting subscriber something to catch up from, and this is where they sit: two tables in the
 * shard's own SQLite, reached only through {@link SqlExec}, so every host that serves live streams has
 * the storage already.
 *
 * **Positions.** Each message gets `seq = max(previous + 1, now)`. It grows strictly within a topic,
 * and, because it follows the clock, a topic that went idle long enough to lose its head row never hands
 * out a number it used before. Each row also records `prev`, the position of the message before it. A
 * cursor is complete exactly when the oldest row after it names that cursor (or something older) as its
 * `prev` and every later row names the one before it: nothing in between was ever dropped. That test needs no stored floor, so a message that merely
 * aged out and is still on disk cannot make a stale cursor look current. A topic's first message names
 * itself as its `prev`, so a cursor from before the topic's head was swept is a gap, not a skip.
 *
 * **Bounds.** A topic keeps at most `maxMessages` rows. Each row expires `maxAgeMs` after it was written, and a
 * later change to `maxAgeMs` does not shorten rows already stored. Expiry and the count are enforced on
 * read, so a topic nobody has published to for a while does not replay what has already expired, and again
 * on every append, which prunes the topic it wrote to and sweeps a bounded number of rows from any topic.
 * Publish cost stays flat however many topics have gone quiet, the same shape as the rate limiter's sweep.
 * `head` rows outlive the messages (for the age ceiling), so a client that was away longer than the topic
 * keeps anything is told it missed messages, not that it is current.
 *
 * **Atomicity.** Every method here is synchronous. A Durable Object runs one event at a time, so the host
 * appends and fans out in one step and replays and registers a subscriber in one step: a publish lands
 * wholly before a subscribe (replayed, not delivered live) or wholly after (delivered live, not replayed).
 */

import { sql as dsql } from "drizzle-orm";

import type { ResolvedLiveRetention } from "../../../shared/live-stream";
import { MAX_LIVE_RETAIN_AGE_MS } from "../../../shared/live-stream";
import type { SqlExec } from "./ctx-db";
import { runDrizzle } from "./do-exec";

const LOG_TABLE = "__live_topic_log";
const HEADS_TABLE = "__live_topic_heads";

/** Rows one append may sweep from topics other than its own, so a publish never pays for the backlog of another topic. */
const SWEEP_LIMIT = 32;

/** One retained message. */
interface LiveTopicMessage {
    dataJson: string;
    seq: number;
}

/** What a subscriber is owed on joining. */
type LiveTopicReplay =
    /** `latest` is the newest position and the cursor to continue from; nothing is replayed. */
    | { latest: number; outcome: "gap" }
    /** `messages` are in order and complete after the cursor; `latest` is the newest position. */
    | { latest: number; messages: LiveTopicMessage[]; outcome: "ok" };

/** Create the two tables. Cheap to repeat, and run lazily so a shard whose topics keep nothing never touches SQL. */
const migrateLiveTopicLog = (sql: SqlExec): void => {
    runDrizzle(
        sql,
        dsql`CREATE TABLE IF NOT EXISTS ${dsql.identifier(LOG_TABLE)} (
            k TEXT NOT NULL,
            seq INTEGER NOT NULL,
            prev INTEGER NOT NULL,
            expires_at REAL NOT NULL,
            data_json TEXT NOT NULL,
            PRIMARY KEY (k, seq)
        )`,
    );
    runDrizzle(sql, dsql`CREATE INDEX IF NOT EXISTS ${dsql.identifier(`${LOG_TABLE}_expiry`)} ON ${dsql.identifier(LOG_TABLE)} (expires_at)`);
    runDrizzle(
        sql,
        dsql`CREATE TABLE IF NOT EXISTS ${dsql.identifier(HEADS_TABLE)} (
            k TEXT PRIMARY KEY,
            head INTEGER NOT NULL,
            expires_at REAL NOT NULL
        )`,
    );
    runDrizzle(sql, dsql`CREATE INDEX IF NOT EXISTS ${dsql.identifier(`${HEADS_TABLE}_expiry`)} ON ${dsql.identifier(HEADS_TABLE)} (expires_at)`);
};

/** The newest position published to `key`, or `0` for a topic that has none. */
const readHead = (sql: SqlExec, key: string): number =>
    runDrizzle<{ head: number }>(sql, dsql`SELECT head FROM ${dsql.identifier(HEADS_TABLE)} WHERE k = ${key} LIMIT 1`).toArray()[0]?.head ?? 0;

/**
 * The newest `limit` unexpired messages after `since`, oldest first, and whether they follow `since` without a hole:
 * the oldest names `since` (or less) as its predecessor and each later one names the message before it.
 */
const readMessages = (sql: SqlExec, key: string, since: number, now: number, limit: number): { complete: boolean; messages: LiveTopicMessage[] } => {
    const rows = runDrizzle<{ data_json: string; prev: number; seq: number }>(
        sql,
        dsql`SELECT seq, prev, data_json FROM ${dsql.identifier(LOG_TABLE)}
             WHERE k = ${key} AND seq > ${since} AND expires_at > ${now} ORDER BY seq DESC LIMIT ${limit}`,
    )
        .toArray()
        .toReversed();

    return {
        // Every row, not just the oldest: a row's expiry is fixed when it is written, so a declaration whose `maxAgeMs` was lowered
        // since can have a newer row expire before an older one, which leaves a hole in the middle of the chain.
        complete: rows.length > 0 && rows.every((row, index) => row.prev <= (rows[index - 1]?.seq ?? since)),
        messages: rows.map((row) => {
            return { dataJson: row.data_json, seq: row.seq };
        }),
    };
};

/** Drop what `key` may no longer keep (all but its newest `keep` messages), then a bounded number of expired rows from any topic. */
const pruneLog = (sql: SqlExec, key: string, now: number, keep: number): void => {
    // The position of the oldest message this topic may keep; everything at or below the one past it goes.
    const beyond = runDrizzle<{ seq: number }>(
        sql,
        dsql`SELECT seq FROM ${dsql.identifier(LOG_TABLE)} WHERE k = ${key} ORDER BY seq DESC LIMIT 1 OFFSET ${keep}`,
    ).toArray()[0]?.seq;

    runDrizzle(
        sql,
        dsql`DELETE FROM ${dsql.identifier(LOG_TABLE)} WHERE k = ${key} AND (expires_at <= ${now}${beyond === undefined ? dsql`` : dsql` OR seq <= ${beyond}`})`,
    );
    // Whichever topics have gone quiet: the oldest expired rows first, a bounded handful per append.
    runDrizzle(
        sql,
        dsql`DELETE FROM ${dsql.identifier(LOG_TABLE)} WHERE rowid IN (SELECT rowid FROM ${dsql.identifier(LOG_TABLE)} WHERE expires_at <= ${now} ORDER BY expires_at LIMIT ${SWEEP_LIMIT})`,
    );
    runDrizzle(
        sql,
        dsql`DELETE FROM ${dsql.identifier(HEADS_TABLE)} WHERE k IN (SELECT k FROM ${dsql.identifier(HEADS_TABLE)} WHERE expires_at <= ${now} ORDER BY expires_at LIMIT ${SWEEP_LIMIT})`,
    );
};

/**
 * The retained messages of the topics a shard serves, keyed by the `(stream, topic)` subscription key.
 * The key already carries the stream, so a message kept for one stream's topic is never read for the same
 * topic string on another.
 */
class LiveTopicLog {
    private migrated = false;

    private readonly now: () => number;

    private readonly sql: () => SqlExec;

    public constructor(dependencies: { now?: () => number; sql: () => SqlExec }) {
        this.sql = dependencies.sql;
        // Read through a function, not `Date.now` itself, so a test that fakes the clock after construction still moves it.
        this.now = dependencies.now ?? (() => Date.now());
    }

    /**
     * Prune and store one message. Called before the message is delivered to anyone, so nothing a subscriber
     * saw is missing from the log: a failed write fails the publish, and leaves no message behind to replay.
     * @returns the message's position
     */
    public append(key: string, dataJson: string, retention: ResolvedLiveRetention): number {
        const sql = this.ready();
        const now = Math.floor(this.now());
        const previous = readHead(sql, key);
        const seq = Math.max(previous + 1, now);
        // A topic with no head row is new, or its head was swept after a week of silence. Either way no cursor from an earlier life
        // may read as complete, so the first message names itself as its predecessor: no cursor older than it can satisfy that.
        const predecessor = previous === 0 ? seq : previous;

        // Each statement commits alone (the host has no synchronous transaction), so the order is what keeps a failure harmless:
        // move the head, store the message, and only then evict. A head with no message behind it reads as a gap, never a skip, and
        // a failed publish has evicted nothing a retry could not restore; a message stored before the head could fail would be
        // replayed though no one was ever sent it.
        runDrizzle(
            sql,
            dsql`INSERT INTO ${dsql.identifier(HEADS_TABLE)} (k, head, expires_at) VALUES (${key}, ${seq}, ${now + MAX_LIVE_RETAIN_AGE_MS})
                 ON CONFLICT (k) DO UPDATE SET head = excluded.head, expires_at = excluded.expires_at`,
        );
        runDrizzle(
            sql,
            dsql`INSERT INTO ${dsql.identifier(LOG_TABLE)} (k, seq, prev, expires_at, data_json) VALUES (${key}, ${seq}, ${predecessor}, ${now + retention.maxAgeMs}, ${dataJson})`,
        );

        try {
            pruneLog(sql, key, now, retention.maxMessages);
        } catch {
            // Housekeeping after the message is stored: a failure here must not fail a publish that is already durable (and would
            // then be replayed though never delivered). Reads cap a topic at `maxMessages` and skip expired rows, and the next append prunes again.
        }

        return seq;
    }

    /**
     * What a subscriber with the cursor `since` is owed, or the whole retained window when it has none.
     * A cursor the log cannot continue from (older than what is kept, newer than anything published, or on a
     * topic whose history is gone) is a gap rather than a partial replay.
     */
    public read(key: string, since: number | undefined, retention: ResolvedLiveRetention): LiveTopicReplay {
        const sql = this.ready();
        const now = Math.floor(this.now());
        const latest = readHead(sql, key);

        if (since === undefined) {
            return { latest, messages: readMessages(sql, key, 0, now, retention.maxMessages).messages, outcome: "ok" };
        }

        if (since > latest) {
            return { latest, outcome: "gap" };
        }

        if (since === latest) {
            return { latest, messages: [], outcome: "ok" };
        }

        const { complete, messages } = readMessages(sql, key, since, now, retention.maxMessages);

        // Something after the cursor is gone: it expired, or the window moved past it. What is still held has to follow the
        // cursor, and itself, without a hole, and reach the topic's newest position: a newest message that expired before an older
        // one leaves a prefix that is chained but short.
        if (!complete || messages.at(-1)?.seq !== latest) {
            return { latest, outcome: "gap" };
        }

        return { latest, messages, outcome: "ok" };
    }

    private ready(): SqlExec {
        const sql = this.sql();

        if (!this.migrated) {
            migrateLiveTopicLog(sql);
            this.migrated = true;
        }

        return sql;
    }
}

export type { LiveTopicMessage, LiveTopicReplay };
export { LiveTopicLog };
