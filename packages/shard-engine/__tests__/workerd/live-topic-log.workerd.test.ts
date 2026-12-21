/**
 * The retained live-topic log over a real Durable Object's `state.storage.sql`. The append is a head upsert, an insert and a
 * prune, each its own commit, and the replay rules read them back with `LIMIT`/`OFFSET` and ordering the node suite only
 * approximates, so the order and the cursor rules are pinned on the engine that runs them.
 */
import { aroundEach, beforeEach, describe, expect, it } from "vitest";

import type { ResolvedLiveRetention } from "../../../../shared/live-stream";
import { LiveTopicLog } from "../../src/live-topic-log";
import type { SqlHarness } from "../_helpers/sql-harness";
import { createWorkerdExec, FRESH_DO_TIMEOUT, inFreshDurableObject } from "./_helpers/do-sqlite";

aroundEach(inFreshDurableObject, FRESH_DO_TIMEOUT);

const T0 = 1_700_000_000_000;
const MINUTE = 60_000;
const KEY = JSON.stringify(["posts", "feed"]);

const keep = (maxMessages: number, maxAgeMs = 60 * MINUTE): ResolvedLiveRetention => {
    return { maxAgeMs, maxMessages };
};

let harness: SqlHarness;
let clock: number;
let failOn: RegExp | undefined;
let log: LiveTopicLog;

const texts = (replay: ReturnType<LiveTopicLog["read"]>): string[] =>
    replay.outcome === "ok" ? replay.messages.map((message) => (JSON.parse(message.dataJson) as { text: string }).text) : [];

const publish = (text: string, retention: ResolvedLiveRetention): number => log.append(KEY, JSON.stringify({ text }), retention);

describe("live topic log on workerd SQLite", () => {
    beforeEach(() => {
        harness = createWorkerdExec();
        clock = T0;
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

    it("keeps exactly maxMessages, newest last, as the topic fills", () => {
        expect.assertions(1);

        const retention = keep(2);

        for (const text of ["a", "b", "c", "d"]) {
            publish(text, retention);
            clock += 1;
        }

        expect(texts(log.read(KEY, undefined, retention))).toStrictEqual(["c", "d"]);
    });

    it("tells a gap when the newest message expired before an older one", () => {
        expect.assertions(1);

        const long = keep(10, 10 * MINUTE);
        const held = publish("a", long);

        clock += 1;
        publish("b", long);
        clock += 1;
        publish("c", keep(10, 1));
        clock += 2;

        expect(log.read(KEY, held, long)).toMatchObject({ outcome: "gap" });
    });

    it("leaves no replayable message when the head cannot be written", () => {
        expect.assertions(2);

        const retention = keep(10);

        publish("a", retention);
        clock += 1;
        failOn = /INSERT INTO "__live_topic_heads"/u;

        expect(() => publish("b", retention)).toThrow("SQLITE_FULL");

        failOn = undefined;

        expect(texts(log.read(KEY, undefined, retention))).toStrictEqual(["a"]);
    });

    it("keeps the earlier messages of a full topic when the replacement cannot be stored", () => {
        expect.assertions(2);

        const retention = keep(2);

        publish("a", retention);
        clock += 1;
        publish("b", retention);
        clock += 1;
        failOn = /INSERT INTO "__live_topic_log"/u;

        expect(() => publish("c", retention)).toThrow("SQLITE_FULL");

        failOn = undefined;

        expect(texts(log.read(KEY, undefined, retention))).toStrictEqual(["a", "b"]);
    });

    it("tells a cursor a gap, not a skip, when a head moved on but its message was never stored", () => {
        expect.assertions(2);

        const retention = keep(10);
        const held = publish("a", retention);

        clock += 1;
        failOn = /INSERT INTO "__live_topic_log"/u;

        expect(() => publish("b", retention)).toThrow("SQLITE_FULL");

        failOn = undefined;
        clock += 1;
        publish("c", retention);

        expect(log.read(KEY, held, retention)).toMatchObject({ outcome: "gap" });
    });

    it("sweeps at most one bounded batch of another topic's expired rows per append, oldest first", () => {
        expect.assertions(3);

        const retention = keep(10, MINUTE);
        const quiet = (index: number): string => JSON.stringify(["posts", `quiet-${String(index)}`]);
        const rowsLeft = (): number => Number(harness.sql.exec(`SELECT COUNT(*) AS n FROM "__live_topic_log" WHERE k != ?`, KEY).toArray()[0]?.["n"]);

        for (let index = 0; index < 40; index += 1) {
            log.append(quiet(index), JSON.stringify({ text: "x" }), retention);
            clock += 1;
        }

        clock += 2 * MINUTE;
        publish("fresh", retention);

        // The sweep is `rowid IN (SELECT … ORDER BY expires_at LIMIT 32)`: a topic nobody publishes to is cleaned up without the
        // append that triggered it paying for the whole backlog.
        expect(rowsLeft()).toBe(8);

        // The oldest went first, so what is left is the newest of the quiet topics.
        expect(Number(harness.sql.exec(`SELECT MIN(seq) AS lowest FROM "__live_topic_log" WHERE k != ?`, KEY).toArray()[0]?.["lowest"])).toBeGreaterThan(
            T0 + 31,
        );

        publish("again", retention);

        expect(rowsLeft()).toBe(0);
    });

    it("forgets the head of a topic that stayed silent past the age ceiling, so a returning cursor is a gap", () => {
        expect.assertions(2);

        const retention = keep(10, MINUTE);
        const held = publish("a", retention);

        clock += 8 * 24 * 60 * MINUTE;
        log.append(JSON.stringify(["posts", "elsewhere"]), JSON.stringify({ text: "b" }), retention);

        // The topic's head row expired and was swept with its messages, so the old cursor can neither be current nor continued.
        expect(Number(harness.sql.exec(`SELECT COUNT(*) AS n FROM "__live_topic_heads"`).toArray()[0]?.["n"])).toBe(1);
        expect(log.read(KEY, held, retention)).toMatchObject({ outcome: "gap" });
    });
});
