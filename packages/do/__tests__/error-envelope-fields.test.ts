import { LunoraError } from "@lunora/errors";
import { afterEach, describe, expect, it } from "vitest";

import type { OptionalKey } from "../../errors/__tests__/helpers/error-envelope";
import { failureOf, FIELDS, KEYS } from "../../errors/__tests__/helpers/error-envelope";
import { errorFromShardAnswer, toErrorResponse } from "../../runtime/src/errors";
import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import { cleanupDatabases, setup } from "./_helpers/delivery-authorization";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * Every field of the client-facing error envelope has to reach the client through each transport a shard or the
 * worker builds one for: the single call, a batch entry, a subscription's error frame, and the worker's own error
 * answer. Each is read with an error that carries every optional field, and an internal error is read on each to
 * hold the redaction: it answers its code and a generic message, and none of the optional fields.
 */

type Answer = Record<string, unknown>;

const failure = (): LunoraError => failureOf(LunoraError);
const internal = (): LunoraError => new LunoraError("INTERNAL", "secret path /etc/passwd", { data: FIELDS.data, hint: FIELDS.hint, why: FIELDS.why });

interface Transport {
    /** The envelope the client reads for `error`. */
    answer: (error: Error) => Promise<Answer>;
    /** The keys this transport does not carry, each with the reason. */
    notCarried: Partial<Record<OptionalKey, string>>;
}

/** The `error` object of a JSON answer shaped `{ error }`. */
const errorOf = async (response: Response): Promise<Answer> => {
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- tsc sees Response.json() as `unknown`; the cast is load-bearing for lint:types
    const body = (await response.json()) as { error: Answer };

    return body.error;
};

/** A shard whose shape resolution throws what it is given, driven through the control channel a sibling relay posts to. */
class ThrowingShard extends ShardDO {
    public thrown = new Error("no error given");

    // eslint-disable-next-line class-methods-use-this -- abstract stub; this test never dispatches a user RPC
    public override handleRpc(): Promise<unknown> {
        return Promise.resolve({});
    }

    protected override resolveShape(): { table: string } | undefined {
        throw this.thrown;
    }
}

const NO_TRANSACTION = "a live subscription runs no transaction, so there is no commit for its frame to report";
const NO_DATA = "the client's SubscriptionError has no data field: a subscription's refusal is coded by `code` and `retryAfterMs`";

const TRANSPORTS: Readonly<Record<string, Transport>> = {
    "batch entry": {
        answer: async (error) => {
            const { shard } = setup();

            shard.rpcFailure = error;

            const response = await shard.fetch(
                new Request("https://shard.internal/rpc-batch", {
                    body: JSON.stringify({ calls: [{ args: {}, functionPath: "messages:write", id: 0 }] }),
                    headers: { "content-type": "application/json", "x-lunora-identity": JSON.stringify({ subject: "alice" }), "x-lunora-userid": "alice" },
                    method: "POST",
                }),
            );
            // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- tsc sees Response.json() as `unknown`; the cast is load-bearing for lint:types
            const { results } = (await response.json()) as { results: { body: { error: Answer } }[] };

            return results[0]?.body.error ?? {};
        },
        notCarried: {},
    },
    "relayed shape seed": {
        answer: async (error) => {
            const database = createSqliteExec();
            const shard = new ThrowingShard(
                { acceptWebSocket() {}, getWebSockets: () => [], id: { name: "room-1" }, storage: { sql: database.sql } } as unknown as ShardDOState,
                {},
            );

            shard.thrown = error;

            try {
                const response = await shard.fetch(
                    new Request("https://shard.internal/_lunora/relay", {
                        body: JSON.stringify({ args: {}, name: "any", subId: "sub-1", type: "relay_shape_subscribe" }),
                        headers: { "content-type": "application/json" },
                        method: "POST",
                    }),
                );

                return errorOf(response);
            } finally {
                database.close();
            }
        },
        notCarried: { committed: NO_TRANSACTION, data: NO_DATA },
    },
    "shard answer rebuilt by the worker": {
        answer: async (error) => {
            const { shard, write } = setup();

            shard.rpcFailure = error;

            const rebuilt = await errorFromShardAnswer(await write(), { failed: "the shard failed", refused: "the shard refused" });

            return errorOf(toErrorResponse(rebuilt));
        },
        notCarried: {},
    },
    "single call": {
        answer: async (error) => {
            const { shard, write } = setup();

            shard.rpcFailure = error;

            return errorOf(await write());
        },
        notCarried: {},
    },
    "subscription error frame": {
        answer: async (error) => {
            const { send, shard, socket } = setup();

            shard.queryFailure = error;
            await send();

            return (socket.frames.find((frame) => frame["type"] === "error")?.["error"] ?? {}) as Answer;
        },
        notCarried: { committed: NO_TRANSACTION, data: NO_DATA },
    },
    "worker error answer": {
        answer: async (error) => errorOf(toErrorResponse(error)),
        notCarried: {},
    },
};

describe("every ErrorBody field reaches the client on every shard and worker transport", () => {
    afterEach(cleanupDatabases);

    describe.each(Object.entries(TRANSPORTS))("%s", (_name, { answer, notCarried }) => {
        it.each(KEYS)("carries %s", async (key) => {
            expect.assertions(1);

            const carried = notCarried[key] === undefined;
            const sent = await answer(failure());

            expect(sent[key]).toStrictEqual(carried ? FIELDS[key] : undefined);
        });

        it("redacts an internal error to its code and a generic message", async () => {
            expect.assertions(2);

            const sent = await answer(internal());

            expect(sent["code"]).toBe("INTERNAL");
            expect(Object.keys(sent).filter((key) => KEYS.includes(key as OptionalKey) && key !== "committed")).toStrictEqual([]);
        });
    });
});
