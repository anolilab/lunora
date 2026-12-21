import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { ResolvedLiveRetention } from "../../../shared/live-stream";
import { LiveTopicLog } from "../src/live-topic-log";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * The retained-message log, driven through a real SQLite engine with an injected clock. The cursor rules
 * (complete, or a gap) are what a reconnecting subscriber depends on, so they are pinned case by case.
 */

const T0 = 1_700_000_000_000;
const MINUTE = 60_000;
const KEY = JSON.stringify(["posts", "feed"]);
const OTHER_STREAM = JSON.stringify(["admin", "feed"]);

let harness: ReturnType<typeof createSqliteExec>;
let clock: number;
let log: LiveTopicLog;

const keep = (maxMessages: number, maxAgeMs = 60 * MINUTE): ResolvedLiveRetention => {
    return { maxAgeMs, maxMessages };
};

const publish = (text: string, retention: ResolvedLiveRetention, key = KEY): number => log.append(key, JSON.stringify({ text }), retention);

/** Rows in the log, optionally only those not under `key`. */
const rowCount = (excluding?: string): number =>
    (
        (excluding === undefined
            ? harness.sql.exec(`SELECT count(*) AS n FROM __live_topic_log`)
            : harness.sql.exec(`SELECT count(*) AS n FROM __live_topic_log WHERE k != ?`, excluding)
        ).toArray()[0] as { n: number }
    ).n;

const texts = (replay: ReturnType<LiveTopicLog["read"]>): string[] =>
    replay.outcome === "ok" ? replay.messages.map((message) => (JSON.parse(message.dataJson) as { text: string }).text) : [];

describe("liveTopicLog", () => {
    beforeEach(() => {
        harness = createSqliteExec();
        clock = T0;
        log = new LiveTopicLog({ now: () => clock, sql: () => harness.sql });
    });

    afterEach(() => {
        harness.close();
    });

    it("replays the retained window in order to a subscriber with no cursor", () => {
        expect.assertions(2);

        const retention = keep(10);

        publish("a", retention);
        clock += 1;
        publish("b", retention);
        clock += 1;
        publish("c", retention);

        const replay = log.read(KEY, undefined, retention);

        expect(texts(replay)).toStrictEqual(["a", "b", "c"]);
        expect(replay.latest).toBe(T0 + 2);
    });

    it("replays only the messages after a cursor", () => {
        expect.assertions(1);

        const retention = keep(10);
        const first = publish("a", retention);

        publish("b", retention);
        publish("c", retention);

        expect(texts(log.read(KEY, first, retention))).toStrictEqual(["b", "c"]);
    });

    it("gives every message a strictly greater position, even within one millisecond", () => {
        expect.assertions(1);

        const retention = keep(10);
        const positions = [publish("a", retention), publish("b", retention), publish("c", retention)];

        expect(positions).toStrictEqual([T0, T0 + 1, T0 + 2]);
    });

    it("answers a subscriber that is current with nothing to replay and the same position", () => {
        expect.assertions(1);

        const retention = keep(10);
        const latest = publish("a", retention);

        expect(log.read(KEY, latest, retention)).toStrictEqual({ latest, messages: [], outcome: "ok" });
    });

    it("keeps at most maxMessages, pruning the oldest on append", () => {
        expect.assertions(2);

        const retention = keep(3);

        for (const text of ["a", "b", "c", "d", "e"]) {
            clock += 1;
            publish(text, retention);
        }

        expect(texts(log.read(KEY, undefined, retention))).toStrictEqual(["c", "d", "e"]);
        expect(rowCount()).toBe(3);
    });

    it("tells a cursor older than the window it missed messages, and replays none of them", () => {
        expect.assertions(1);

        const retention = keep(2);
        const first = publish("a", retention);

        for (const text of ["b", "c", "d"]) {
            clock += 1;
            publish(text, retention);
        }

        expect(log.read(KEY, first, retention)).toStrictEqual({ latest: T0 + 3, outcome: "gap" });
    });

    it("does not call a cursor a gap when the only message it lacks is the oldest one still held", () => {
        expect.assertions(1);

        const retention = keep(2);

        publish("a", retention);

        const second = publish("b", retention);

        publish("c", retention);

        // `a` was pruned, but the cursor already holds `b`: nothing it has not seen was dropped.
        expect(texts(log.read(KEY, second, retention))).toStrictEqual(["c"]);
    });

    it("stops replaying a message once it is older than maxAgeMs, without any publish to prune it", () => {
        expect.assertions(1);

        const retention = keep(10, 10 * MINUTE);

        publish("old", retention);
        clock += 6 * MINUTE;
        publish("new", retention);
        clock += 6 * MINUTE;

        // Twelve minutes in: `old` is past its age, `new` is not. No append has run since.
        expect(texts(log.read(KEY, undefined, retention))).toStrictEqual(["new"]);
    });

    it("tells a cursor from before an expiry a gap, even while the expired row is still on disk", () => {
        expect.assertions(1);

        const retention = keep(10, 10 * MINUTE);
        const held = publish("z", retention);

        clock += MINUTE;
        publish("a", retention);
        clock += 7 * MINUTE;
        publish("b", retention);
        clock += 4 * MINUTE;

        // `z` and `a` are past their age, `b` is not, and no append has pruned them. The cursor holds `z`, so `a` was never
        // delivered to it: replaying `b` alone would skip `a`. Reading expired rows back in would make this `ok`.
        expect(log.read(KEY, held, retention)).toMatchObject({ outcome: "gap" });
    });

    it("tells a gap when a message in the middle of the window expired before an older one", () => {
        expect.assertions(2);

        const hour = keep(10, 60 * MINUTE);
        const minute = keep(10, MINUTE);
        const held = publish("m0", hour);

        clock += 1;
        publish("m1", hour);
        // The declaration's age was lowered by a deploy: from here a message outlives its predecessors for less time.
        clock += 1;
        publish("m2", minute);
        clock += 30_000;
        publish("m3", minute);
        clock += 31_000;

        // `m2` is past its minute; `m1` (an hour) and `m3` are not. A cursor at `m0` is owed `m2`, which is gone.
        expect(log.read(KEY, held, hour)).toMatchObject({ outcome: "gap" });
        expect(texts(log.read(KEY, undefined, hour))).toStrictEqual(["m0", "m1", "m3"]);
    });

    it("tells a gap when the newest message expired before an older one, instead of replaying the surviving prefix", () => {
        expect.assertions(1);

        const long = keep(10, 10 * MINUTE);
        const short = keep(10, 1);
        const held = publish("a", long);

        clock += 1;
        publish("b", long);
        clock += 1;
        // The declaration's age was lowered by a deploy: `c` is the newest and the first to go.
        publish("c", short);
        clock += 2;

        // `b` is all that survives after the cursor, and it is not where the topic stands: `c` was published and is gone.
        expect(log.read(KEY, held, long)).toMatchObject({ outcome: "gap" });
    });

    it("answers a cursor of zero as current on a topic with no messages, and as a gap once one was published", () => {
        expect.assertions(2);

        const retention = keep(10);

        expect(log.read(KEY, 0, retention)).toMatchObject({ latest: 0, outcome: "ok" });

        publish("a", retention);

        // A subscriber that joined the empty topic holds zero: it was never sent `a`, and a gap is how it learns that.
        expect(log.read(KEY, 0, retention)).toMatchObject({ outcome: "gap" });
    });

    it("reports a gap, not a current subscriber, once everything has expired", () => {
        expect.assertions(1);

        const retention = keep(10, 10 * MINUTE);
        const first = publish("a", retention);

        publish("b", retention);
        clock += 11 * MINUTE;

        expect(log.read(KEY, first, retention)).toMatchObject({ latest: T0 + 1, outcome: "gap" });
    });

    it("reports a cursor newer than anything published as a gap", () => {
        expect.assertions(1);

        const retention = keep(10);

        publish("a", retention);

        expect(log.read(KEY, T0 + 500, retention)).toStrictEqual({ latest: T0, outcome: "gap" });
    });

    it("gives a topic nobody has published to an empty replay and a zero position", () => {
        expect.assertions(1);

        expect(log.read(KEY, undefined, keep(10))).toStrictEqual({ latest: 0, messages: [], outcome: "ok" });
    });

    it("sweeps a bounded number of expired rows from other topics on each append", () => {
        expect.assertions(2);

        const retention = keep(10, MINUTE);

        for (let index = 0; index < 40; index += 1) {
            publish("x", retention, JSON.stringify(["posts", `quiet-${String(index)}`]));
        }

        clock += 2 * MINUTE;
        publish("fresh", retention);

        // 32 swept, plus the topic's own (none expired): 8 quiet rows survive this one append.
        expect(rowCount(KEY)).toBe(8);

        publish("fresh again", retention);

        expect(rowCount(KEY)).toBe(0);
    });

    it("keeps one stream's messages apart from the same topic name on another stream", () => {
        expect.assertions(2);

        const retention = keep(10);

        publish("public", retention);
        publish("private", retention, OTHER_STREAM);

        expect(texts(log.read(KEY, undefined, retention))).toStrictEqual(["public"]);
        expect(texts(log.read(OTHER_STREAM, undefined, retention))).toStrictEqual(["private"]);
    });

    it("tells a cursor from before a swept head it missed messages, instead of skipping them", () => {
        expect.assertions(1);

        const retention = keep(10, MINUTE);
        const held = publish("a", retention);

        publish("b", retention);
        clock += 8 * 24 * 60 * MINUTE;
        // Another topic's append sweeps this topic's head row (and its expired messages).
        publish("elsewhere", retention, JSON.stringify(["posts", "other"]));
        publish("c", retention);

        // `b` was published after the cursor and is gone for good: a replay of just `c` would skip it.
        expect(log.read(KEY, held, retention)).toMatchObject({ outcome: "gap" });
    });

    describe("a write that fails part way through an append", () => {
        let failOn: RegExp | undefined;

        beforeEach(() => {
            failOn = undefined;
            log = new LiveTopicLog({
                now: () => clock,
                sql: () => {
                    return {
                        exec: (text: string, ...params: unknown[]) => {
                            if (failOn?.test(text) === true) {
                                throw new Error("SQLITE_FULL");
                            }

                            return harness.sql.exec(text, ...params);
                        },
                    };
                },
            });
        });

        it("leaves no replayable message when the head cannot be written", () => {
            expect.assertions(2);

            const retention = keep(10);

            publish("a", retention);
            clock += 1;
            failOn = /INSERT INTO "__live_topic_heads"/u;

            expect(() => publish("b", retention)).toThrow("SQLITE_FULL");

            failOn = undefined;

            // `b` was never delivered to anyone, so a late subscriber must not be handed it.
            expect(texts(log.read(KEY, undefined, retention))).toStrictEqual(["a"]);
        });

        it("keeps the earlier messages of a full topic when the replacement cannot be stored", () => {
            expect.assertions(3);

            const retention = keep(2);

            publish("a", retention);
            clock += 1;
            publish("b", retention);
            clock += 1;
            failOn = /INSERT INTO "__live_topic_log"/u;

            expect(() => publish("c", retention)).toThrow("SQLITE_FULL");

            failOn = undefined;

            // The failed publish evicted nothing: a retry has to be able to restore a full window, not a shortened one.
            expect(texts(log.read(KEY, undefined, retention))).toStrictEqual(["a", "b"]);
            expect(rowCount()).toBe(2);
        });

        it("keeps the earlier messages of a full topic when the head cannot be moved", () => {
            expect.assertions(2);

            const retention = keep(2);

            publish("a", retention);
            clock += 1;
            publish("b", retention);
            clock += 1;
            failOn = /INSERT INTO "__live_topic_heads"/u;

            expect(() => publish("c", retention)).toThrow("SQLITE_FULL");

            failOn = undefined;

            expect(texts(log.read(KEY, undefined, retention))).toStrictEqual(["a", "b"]);
        });

        it("still publishes, and still reads no more than maxMessages, when a prune cannot run", () => {
            expect.assertions(2);

            const retention = keep(2);

            publish("a", retention);
            clock += 1;
            publish("b", retention);
            clock += 1;
            failOn = /DELETE FROM "__live_topic_log"/u;

            // Pruning is housekeeping: the bounds are enforced on read as well, so the message is stored and delivered.
            expect(() => publish("c", retention)).not.toThrow();

            failOn = undefined;

            expect(texts(log.read(KEY, undefined, retention))).toStrictEqual(["b", "c"]);
        });

        it("tells a cursor a gap, not a skip, when a head moved on but its message was never stored", () => {
            expect.assertions(3);

            const retention = keep(10);
            const held = publish("a", retention);

            clock += 1;
            failOn = /INSERT INTO "__live_topic_log"/u;

            expect(() => publish("b", retention)).toThrow("SQLITE_FULL");

            failOn = undefined;
            clock += 1;
            publish("c", retention);

            // The position the failed publish took is not a message anyone held: the log cannot prove `c` follows the cursor.
            expect(log.read(KEY, held, retention)).toMatchObject({ outcome: "gap" });
            expect(texts(log.read(KEY, undefined, retention))).toStrictEqual(["a", "c"]);
        });

        it("still keeps exactly maxMessages when the topic is full", () => {
            expect.assertions(2);

            const retention = keep(2);

            for (const text of ["a", "b", "c", "d"]) {
                publish(text, retention);
                clock += 1;
            }

            expect(texts(log.read(KEY, undefined, retention))).toStrictEqual(["c", "d"]);
            // `read` caps its own result, so only the row count shows that the older messages were deleted.
            expect(rowCount()).toBe(2);
        });

        it("keeps the one message a topic that keeps one holds", () => {
            expect.assertions(2);

            const retention = keep(1);

            publish("a", retention);
            clock += 1;
            publish("b", retention);

            expect(texts(log.read(KEY, undefined, retention))).toStrictEqual(["b"]);
            expect(rowCount()).toBe(1);
        });
    });

    it("does not reuse a position after the topic's head has been swept", () => {
        expect.assertions(1);

        const retention = keep(10, MINUTE);
        const before = publish("a", retention);

        clock += 8 * 24 * 60 * MINUTE;
        publish("trigger sweep", retention, JSON.stringify(["posts", "other"]));

        expect(publish("b", retention)).toBeGreaterThan(before);
    });
});
