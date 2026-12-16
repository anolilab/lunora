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

/** A coded failure that still names the default. */
const failWith = (defaultShard: string) =>
    Response.json({ error: { code: "INTERNAL", message: "refused" } }, { headers: { "x-lunora-default-shard": defaultShard }, status: 400 });

/** Lets every pending continuation run: one macrotask drains the microtasks queued so far. */
const drain = () =>
    new Promise<void>((resolve) => {
        setImmediate(resolve);
    });

describe("default shard probe guards", () => {
    it("a probe that fails with a coded error still teaches the default, so the next named call is ordered", async () => {
        expect.hasAssertions();

        const { answers, fetchImpl, requests } = controlledFetch();
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        const probe = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "league-7" });
        const next = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "__root__" });

        await vi.waitFor(() => {
            expect(requests).toHaveLength(1);
        });

        answers[0]?.(failWith("__root__"));

        await expect(probe).rejects.toThrow("refused");

        await vi.waitFor(() => {
            expect(requests).toHaveLength(2);
        });

        expect(requests[1]?.get("x-lunora-client-order")).toBe("1");

        answers[1]?.(answerWith("__root__"));
        await next;

        client.close();
    });

    it("a send held behind the probe is not sent once the client has closed", async () => {
        expect.hasAssertions();

        const { answers, fetchImpl, requests } = controlledFetch();
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        const probe = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "league-7" }).catch(() => undefined);
        const held = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "__root__" });

        await vi.waitFor(() => {
            expect(requests).toHaveLength(1);
        });

        client.close();
        answers[0]?.(answerWith("__root__"));
        await probe;

        await expect(held).rejects.toThrow("closed");

        await drain();

        expect(requests).toHaveLength(1);
    });

    it("a send held behind the probe is refused when the bearer changed while it waited", async () => {
        expect.hasAssertions();

        const { answers, fetchImpl, requests } = controlledFetch();
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        client.setAuthToken("token-a");

        const probe = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "league-7" });
        const held = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "__root__" });

        await vi.waitFor(() => {
            expect(requests).toHaveLength(1);
        });

        client.setAuthToken("token-b");
        answers[0]?.(answerWith("__root__"));
        await probe;

        await expect(held).rejects.toThrow("session changed");

        await drain();

        expect(requests).toHaveLength(1);

        client.close();
    });

    it("a probe waits for an omitted-shard mutation that is still in flight", async () => {
        expect.hasAssertions();

        const { answers, fetchImpl, requests } = controlledFetch();
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        const omitted = client.mutation(fnRef("cursors.flush"), {});

        await vi.waitFor(() => {
            expect(requests).toHaveLength(1);
        });

        const probe = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "league-7" });

        await drain();

        expect(requests).toHaveLength(1);

        answers[0]?.(answerWith("__root__"));
        await omitted;

        await vi.waitFor(() => {
            expect(requests).toHaveLength(2);
        });

        answers[1]?.(answerWith("__root__"));
        await probe;

        client.close();
    });

    it("after a probe that got no response, the next named mutation probes again and the one after waits for it", async () => {
        expect.hasAssertions();

        const requests: Headers[] = [];
        const answers: ((response: Response) => void)[] = [];
        let calls = 0;
        const fetchImpl = vi.fn<typeof fetch>((_url, init) => {
            requests.push(new Headers(init?.headers));
            calls += 1;

            if (calls === 1) {
                return Promise.reject(new TypeError("network down"));
            }

            return new Promise<Response>((resolve) => {
                answers.push(resolve);
            });
        });
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        const probe = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "league-7" }).catch(() => undefined);
        const first = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "__root__" });
        const second = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "__root__" });

        await probe;

        // The failed probe taught nothing, so the first waiting call goes out as the new probe, alone.
        await vi.waitFor(() => {
            expect(requests).toHaveLength(2);
        });

        expect(requests[1]?.get("x-lunora-client-order")).toBeNull();

        await drain();

        expect(requests).toHaveLength(2);

        answers[0]?.(answerWith("__root__"));
        await first;

        await vi.waitFor(() => {
            expect(requests).toHaveLength(3);
        });

        expect(requests[2]?.get("x-lunora-client-order")).toBe("1");

        answers[1]?.(answerWith("__root__"));
        await second;

        client.close();
    });

    it("a refresh for the same named subject while a send waits is sent with the live token", async () => {
        expect.hasAssertions();

        const { answers, fetchImpl, requests } = controlledFetch();
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        client.setAuthToken("token-a", "user-1");

        const probe = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "league-7" });
        const held = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "__root__" });

        await vi.waitFor(() => {
            expect(requests).toHaveLength(1);
        });

        client.setAuthToken("token-b", "user-1");
        answers[0]?.(answerWith("__root__"));
        await probe;

        await vi.waitFor(() => {
            expect(requests).toHaveLength(2);
        });

        expect(requests[1]?.get("authorization")).toBe("Bearer token-b");

        answers[1]?.(answerWith("__root__"));
        await held;

        client.close();
    });

    it("a token installed without a subject while a send waits does not send that write as the new bearer", async () => {
        expect.hasAssertions();

        const { answers, fetchImpl, requests } = controlledFetch();
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        client.setAuthToken("token-a", "user-1");

        const probe = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "league-7" });
        const held = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "__root__" }).catch(() => undefined);

        await vi.waitFor(() => {
            expect(requests).toHaveLength(1);
        });

        client.setAuthToken("token-b");
        answers[0]?.(answerWith("__root__"));
        await probe;

        await drain();

        // Whether the write is sent or refused, it never goes out under the token that replaced its own.
        for (const answer of answers.slice(1)) {
            answer(answerWith("__root__"));
        }

        await held;

        for (const request of requests.slice(1)) {
            expect(request.get("authorization")).not.toBe("Bearer token-b");
        }

        client.close();
    });

    it("a refresh that names no subject while a send waits keeps the bearer the send was issued under", async () => {
        expect.hasAssertions();

        const { answers, fetchImpl, requests } = controlledFetch();
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        client.setAuthToken("token-a", "user-1");

        const probe = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "league-7" });
        const held = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "__root__" });

        await vi.waitFor(() => {
            expect(requests).toHaveLength(1);
        });

        client.setAuthToken("token-b");
        answers[0]?.(answerWith("__root__"));
        await probe;

        await vi.waitFor(() => {
            expect(requests).toHaveLength(2);
        });

        expect(requests[1]?.get("authorization")).toBe("Bearer token-a");

        answers[1]?.(answerWith("__root__"));
        await held;

        client.close();
    });
});
