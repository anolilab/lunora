import { encodeWire } from "@lunora/wire";
import { describe, expect, it, vi } from "vitest";

import { LunoraClient } from "../src/lunora-client";
import { fnRef } from "./lib/harness";

/** A fetch whose answers the test gives, one request at a time, so the order requests go out in is observable. */
const controlledFetch = () => {
    const requests: Headers[] = [];
    const answers: ((response: Response) => void)[] = [];
    const fetchImpl = vi.fn<typeof fetch>(
        (_url, init) =>
            new Promise<Response>((resolve) => {
                requests.push(new Headers(init?.headers));
                answers.push(resolve);
            }),
    );

    return { answers, fetchImpl, requests };
};

/** A mutation's answer, naming `defaultShard` as the worker's default. */
const answerWith = (defaultShard: string) =>
    Response.json(
        { result: encodeWire(null), commitCursor: 0, lastMutationId: 0 },
        { headers: { "x-lunora-default-shard": defaultShard, "x-lunora-shard-key": defaultShard } },
    );

describe("default shard probe", () => {
    it("sends a named-only client's first named mutation alone, and orders the next one once the default is known", async () => {
        expect.hasAssertions();

        const { answers, fetchImpl, requests } = controlledFetch();
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        const probe = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "league-7" });
        const next = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "__root__" });

        await vi.waitFor(() => {
            expect(requests).toHaveLength(1);
        });

        // The probe takes no position, and the call behind it waits for the probe's answer.
        expect(requests[0]?.get("x-lunora-client-order")).toBeNull();

        // One macrotask lets every pending microtask run, so a request that was going to be sent has been.
        await new Promise<void>((resolve) => {
            setImmediate(resolve);
        });

        expect(requests).toHaveLength(1);

        answers[0]?.(answerWith("__root__"));
        await probe;

        await vi.waitFor(() => {
            expect(requests).toHaveLength(2);
        });

        // Named as the default, the call is ordered on the default's stream, from its first position.
        expect(requests[1]?.get("x-lunora-client-order")).toBe("1");

        answers[1]?.(answerWith("__root__"));
        await next;

        client.close();
    });
});
