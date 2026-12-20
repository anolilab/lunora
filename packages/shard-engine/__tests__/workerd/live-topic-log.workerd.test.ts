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
});
