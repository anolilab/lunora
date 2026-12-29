/**
 * The receiver-side in-flight dispatch claim on a real Durable Object. The states are driven against a double in
 * `__tests__/shard-do.dispatch-claim.test.ts`; the property under test is that the UNGATED path takes no gate, and a
 * double that models the gate wrongly would prove nothing about which path production takes.
 *
 * Eviction is not modelled here: `cloudflare:test` hands back the same instance, so "a fresh instance over the same
 * storage" stays in the mock suite, as does the fifteen-minute staleness ceiling.
 *
 * The platform fact the claim's release rests on: workerd keeps running the handler after the caller's fetch is
 * aborted, so its `finally` still runs, writes the dedup row, and releases.
 */
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import type { TestCounterDO } from "./test-worker";

const newStub = (name: string): DurableObjectStub<TestCounterDO> => env.COUNTER.get(env.COUNTER.idFromName(name));

/** The shape `dispatchToShard` sends for a scheduled action: the record id as the dedup id, under the `"system:"` namespace. */
const scheduled = (functionPath: string, recordId: string, signal?: AbortSignal): Request =>
    new Request("https://shard.internal/rpc", {
        body: JSON.stringify({ args: {}, functionPath }),
        headers: { "content-type": "application/json", "x-lunora-mutation-id": recordId, "x-lunora-system": "1" },
        method: "POST",
        signal,
    });

/** A plain, id-less dispatch — never claims, never declines. */
const plain = (functionPath: string): Request =>
    new Request("https://shard.internal/rpc", {
        body: JSON.stringify({ args: {}, functionPath }),
        headers: { "content-type": "application/json", "x-lunora-system": "1" },
        method: "POST",
    });

const hangStats = async (stub: DurableObjectStub<TestCounterDO>): Promise<{ finished: number; runs: number }> => {
    const response = await stub.fetch(plain("counter:hangStats"));
    const body = await response.json<{ result: { finished: number; runs: number } }>();

    return body.result;
};

const errorRows = async (stub: DurableObjectStub<TestCounterDO>): Promise<number> => {
    const response = await stub.fetch(plain("counter:reqlog"));
    const body = await response.json<{ result: { outcome: string }[] }>();

    return body.result.filter((row) => row.outcome === "error").length;
};

const slowRuns = async (stub: DurableObjectStub<TestCounterDO>): Promise<number> => {
    const response = await stub.fetch(plain("counter:slowRuns"));
    const body = await response.json<{ result: { runs: number } }>();

    return body.result.runs;
};

describe("shardDO in-flight dispatch claim under real workerd", () => {
    it("declines a re-delivery whose handler is still running, and runs it exactly once", async () => {
        expect.assertions(6);

        const stub = newStub("claim-overlap");

        // The first attempt. Its dispatcher dies while this is parked, which is
        // what mints the second delivery below.
        const first = stub.fetch(scheduled("counter:slow", "job-1"));

        // Let it reach the park before the re-delivery lands. An id-less
        // dispatch is a real round-trip through the DO, so it is a sequencing
        // point rather than a timer guess.
        await expect(slowRuns(stub)).resolves.toBe(1);

        const second = await stub.fetch(scheduled("counter:slow", "job-1"));

        // COUNT, not presence, and asserted FIRST: without the claim the second
        // delivery has already entered the handler by now and this reads 2.
        await expect(slowRuns(stub)).resolves.toBe(1);
        expect(second.status).toBe(409);
        await expect(second.json()).resolves.toMatchObject({ error: { code: "DISPATCH_IN_PROGRESS" } });
        // The marker a caller keys on: only the claim path sets it, so a handler
        // that throws the same code cannot pass for a decline.
        expect(second.headers.get("x-lunora-dispatch-declined")).toBe("1");
        // The decline is an expected re-delivery, not a failed call: it files no
        // error row in the durable request log the studio's Issues view reads.
        await expect(errorRows(stub)).resolves.toBe(0);

        await stub.fetch(plain("counter:slowRelease"));
        await first;
    }, 10_000);

    it("a caller that disconnects mid-dispatch does not strand the claim: the handler finishes and the next delivery is served", async () => {
        expect.assertions(5);

        const stub = newStub("claim-caller-disconnects");
        const caller = new AbortController();

        // Parked on request-owned timer I/O, the shape of an outbound call.
        // repo-rule-disable-next-line test-accepts-any-rejection -- the test aborts this request itself, so the abort is the only rejection it can see
        const first = stub.fetch(scheduled("counter:hang", "job-1", caller.signal)).then(
            () => "answered",
            () => "aborted",
        );

        await expect.poll(async () => hangStats(stub)).toMatchObject({ runs: 1 });

        caller.abort();

        await expect(first).resolves.toBe("aborted");

        // Still held while the handler keeps running with nobody listening.
        const whileRunning = await stub.fetch(scheduled("counter:hang", "job-1"));

        expect(whileRunning.status).toBe(409);

        await stub.fetch(plain("counter:hangRelease"));

        // The abandoned handler ran to completion — and its `finally` with it.
        await expect.poll(async () => hangStats(stub)).toMatchObject({ finished: 1 });

        // So the dedup row was written and the claim released: served, not 409,
        // and the handler was not entered a second time.
        const retry = await stub.fetch(scheduled("counter:hang", "job-1"));

        await expect(retry.json()).resolves.toEqual({ result: { run: 1 } });
    }, 10_000);

    it("serves the first attempt's cached result once it settles, so the decline is only ever temporary", async () => {
        expect.assertions(3);

        const stub = newStub("claim-settles");

        const first = stub.fetch(scheduled("counter:slow", "job-1"));

        await expect(slowRuns(stub)).resolves.toBe(1);

        await stub.fetch(plain("counter:slowRelease"));
        await first;

        // The scheduler's `recordRetry` re-fires the same record id after the
        // decline. The first attempt has settled, so the dedup row answers.
        const retry = await stub.fetch(scheduled("counter:slow", "job-1"));

        await expect(retry.json()).resolves.toEqual({ result: { run: 1 } });
        await expect(slowRuns(stub)).resolves.toBe(1);
    }, 10_000);

    it("does not decline a DIFFERENT id dispatched while one is in flight", async () => {
        expect.assertions(3);

        const stub = newStub("claim-distinct-ids");

        const first = stub.fetch(scheduled("counter:slow", "job-1"));

        await expect(slowRuns(stub)).resolves.toBe(1);

        const sibling = await stub.fetch(scheduled("counter:slow", "job-2"));

        expect(sibling.status).toBe(200);

        await stub.fetch(plain("counter:slowRelease"));
        await first;

        await expect(slowRuns(stub)).resolves.toBe(2);
    }, 10_000);
});
