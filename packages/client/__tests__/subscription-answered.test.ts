import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LunoraClient } from "../src/lunora-client";
import type { SubscriptionAnswer } from "../src/subscription";
import type { FunctionReference } from "../src/types";
import type { ProvenanceFixture } from "./lib/provenance-fixture";
import { createProvenanceFixture, QUERY } from "./lib/provenance-fixture";

/**
 * `onAnswered`: one call per server answer, so a UI can tell a query has been confirmed again after a
 * reconnect even when the answer (`resume`, `settled`) changes no value.
 */

let fixture: ProvenanceFixture;

const watch = (client: LunoraClient): { answers: SubscriptionAnswer[]; stop: () => void; values: unknown[] } => {
    const answers: SubscriptionAnswer[] = [];
    const values: unknown[] = [];
    const stop = client.subscribe(
        QUERY,
        {},
        (value) => {
            values.push(value);
        },
        {
            onAnswered: (answer) => {
                answers.push(answer);
            },
        },
    );

    return { answers, stop, values };
};

/** A connected client whose query has had its first value. */
const answered = (): ReturnType<typeof watch> & { client: LunoraClient } => {
    const client = fixture.makeClient();
    const watched = watch(client);

    fixture.open();
    fixture.answer(["one"], 1);

    return { ...watched, client };
};

/** Drop the socket and open the one the reconnect makes. */
const reconnect = async (): Promise<void> => {
    const dropped = fixture.sockets.length;

    fixture.socket()?.triggerClose();
    // One backoff step at a time: a longer jump also trips the connect timeout and the polling fallback.
    await vi.waitUntil(async () => {
        await vi.advanceTimersByTimeAsync(100);

        return fixture.sockets.length > dropped;
    });
    fixture.open();
};

const refuse = (code = "FORBIDDEN", extra: Record<string, unknown> = {}): void => {
    fixture.socket()?.receive({ error: { code, message: "no", ...extra }, id: fixture.subscribeId(), type: "error" });
};

describe("subscribe onAnswered", () => {
    beforeEach(() => {
        fixture = createProvenanceFixture();
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("reports a data frame, and not the bare ack before it", () => {
        expect.hasAssertions();

        const client = fixture.makeClient();
        const { answers } = watch(client);

        fixture.open();
        fixture.socket()?.receive({ id: fixture.subscribeId(), type: "ack" });

        expect(answers).toStrictEqual([]);

        fixture.answer(["one"], 1);

        expect(answers).toStrictEqual([{ ok: true }]);

        client.close();
    });

    it("reports a resume after a reconnect, which fires no value callback", async () => {
        expect.hasAssertions();

        const { answers, client, values } = answered();

        await reconnect();

        expect(answers).toStrictEqual([{ ok: true }]);

        fixture.socket()?.receive({ cursor: 1, id: fixture.subscribeId(), type: "resume" });

        expect(answers).toStrictEqual([{ ok: true }, { ok: true }]);
        expect(values).toStrictEqual([["one"]]);

        client.close();
    });

    it("reports a settled frame", () => {
        expect.hasAssertions();

        const { answers, client } = answered();

        fixture.socket()?.receive({ cursor: 2, id: fixture.subscribeId(), type: "settled" });

        expect(answers).toStrictEqual([{ ok: true }, { ok: true }]);

        client.close();
    });

    it("reports a refusal as not ok", () => {
        expect.hasAssertions();

        const { answers, client } = answered();

        refuse();

        expect(answers).toStrictEqual([{ ok: true }, { ok: false }]);

        client.close();
    });

    it("says nothing about a rate-limit refusal that is about to be retried", () => {
        expect.hasAssertions();

        const { answers, client } = answered();

        refuse("TOO_MANY_FRAMES", { retryAfterMs: 1000 });

        expect(answers).toStrictEqual([{ ok: true }]);

        client.close();
    });

    it("tells a subscriber that joins an answered query, but not while the connection is down", () => {
        expect.hasAssertions();

        const { client } = answered();
        const joiner = watch(client);

        expect(joiner.answers).toStrictEqual([{ ok: true }]);

        fixture.socket()?.triggerClose();
        const late = watch(client);

        expect(late.answers).toStrictEqual([]);

        client.close();
    });

    it("tells a subscriber that joins a refused query", () => {
        expect.hasAssertions();

        const { client } = answered();

        refuse();

        expect(watch(client).answers).toStrictEqual([{ ok: false }]);

        client.close();
    });

    it("reports a cancellation to those subscribed, and not to one that subscribes afresh after it", () => {
        expect.hasAssertions();

        const { answers, client } = answered();

        fixture.socket()?.receive({ id: fixture.subscribeId(), type: "complete" });

        expect(answers).toStrictEqual([{ ok: true }, { ok: false }]);

        const late = watch(client);

        expect(late.answers).toStrictEqual([]);

        fixture.answer(["two"], 2);

        expect(late.answers).toStrictEqual([{ ok: true }]);

        client.close();
    });

    it("reports a batched answer after the values of the whole batch", () => {
        expect.hasAssertions();

        const client = fixture.makeClient();
        const other: FunctionReference = { __lunoraRef: "todos.count" };
        const log: string[] = [];

        client.subscribe(QUERY, {}, (value) => log.push(`list ${String(value)}`), { onAnswered: () => log.push("list answered") });
        client.subscribe(other, {}, (value) => log.push(`count ${String(value)}`), { onAnswered: () => log.push("count answered") });
        fixture.open();

        const [list, count] = (fixture.socket()?.frames() ?? []).filter((frame) => frame.type === "subscribe").map((frame) => frame.id);

        fixture.socket()?.receive({ type: "batchStart" });
        fixture.socket()?.receive({ cursor: 1, data: "a", id: list, type: "data" });
        fixture.socket()?.receive({ cursor: 1, data: "1", id: count, type: "data" });
        fixture.socket()?.receive({ type: "batchEnd" });

        expect(log).toStrictEqual(["list a", "count 1", "list answered", "count answered"]);

        client.close();
    });

    it("reports nothing for an answer whose own value callback signed the user out", () => {
        expect.hasAssertions();

        const client = fixture.makeClient();
        const answers: SubscriptionAnswer[] = [];

        client.setAuthToken("token-ada", "ada");
        client.subscribe(
            QUERY,
            {},
            (value) => {
                if (value !== undefined) {
                    client.setAuthToken(null, null);
                }
            },
            {
                onAnswered: (answer) => {
                    answers.push(answer);
                },
            },
        );
        fixture.open();
        fixture.answer(["ada's row"], 1);

        expect(client.currentIdentity()).toBeNull();
        expect(answers).toStrictEqual([]);
        expect(watch(client).answers).toStrictEqual([]);

        client.close();
    });

    it("stops reporting to a subscriber that left", () => {
        expect.hasAssertions();

        const { answers, client, stop } = answered();
        const other = watch(client);

        stop();
        fixture.answer(["two"], 2);

        expect(answers).toStrictEqual([{ ok: true }]);
        expect(other.answers).toStrictEqual([{ ok: true }, { ok: true }]);

        client.close();
    });
});
