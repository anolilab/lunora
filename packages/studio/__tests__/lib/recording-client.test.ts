import { describe, expect, it } from "vitest";

import { operationLogOf } from "../../src/lib/operation-log";
import { operationSeqOf, withOperationRecording } from "../../src/lib/recording-client";

const REFERENCE = { __lunoraRef: "__lunora_admin__:aiChat" };

describe("withOperationRecording", () => {
    it("records a streamed call against the shard named in its args, not the options", async () => {
        expect.assertions(1);

        const client = withOperationRecording({ streamRpc: () => Promise.resolve({}) } as never) as unknown as {
            streamRpc: (reference: unknown, args: unknown, options: unknown) => Promise<unknown>;
        };

        // A streamed call's options hold the frame callback and abort signal; the
        // shard its tools read rides in the args.
        await client.streamRpc(REFERENCE, { shardKey: "channel:demo" }, { onFrame: () => undefined });

        expect(
            operationLogOf(client)
                .getSnapshot()
                .map((entry) => entry.shardKey),
        ).toStrictEqual(["channel:demo"]);
    });

    type Dispatch = (reference: unknown, args?: unknown, options?: unknown) => Promise<unknown>;

    const wrap = (methods: Record<string, Dispatch>): Record<string, Dispatch> =>
        withOperationRecording(methods as never) as unknown as Record<string, Dispatch>;

    it("prefers the options' shard over the args' for a streamed call", async () => {
        expect.assertions(1);

        const client = wrap({ streamRpc: () => Promise.resolve({}) });

        await client.streamRpc?.(REFERENCE, { shardKey: "from-args" }, { shardKey: "from-options" });

        expect(
            operationLogOf(client)
                .getSnapshot()
                .map((entry) => entry.shardKey),
        ).toStrictEqual(["from-options"]);
    });

    it("does not read the shard out of the args for a plain query", async () => {
        expect.assertions(1);

        const client = wrap({ query: () => Promise.resolve({}) });

        await client.query?.(REFERENCE, { shardKey: "from-args" });

        expect(
            operationLogOf(client)
                .getSnapshot()
                .map((entry) => entry.shardKey),
        ).toStrictEqual([""]);
    });

    it("lands a streamed call with no shard anywhere on the root shard", async () => {
        expect.assertions(1);

        const client = wrap({ streamRpc: () => Promise.resolve({}) });

        await client.streamRpc?.(REFERENCE, { shardKey: 7 });

        expect(
            operationLogOf(client)
                .getSnapshot()
                .map((entry) => entry.shardKey),
        ).toStrictEqual([""]);
    });

    it("keeps each client's calls on its own tape, so a late call never lands on the next one's", async () => {
        expect.assertions(2);

        const first = wrap({ query: () => Promise.resolve({}) });
        const second = wrap({ query: () => Promise.resolve({}) });

        await first.query?.(REFERENCE, {});
        await second.query?.(REFERENCE, {});
        await first.query?.(REFERENCE, {});
        operationLogOf(second).clear();

        expect(operationLogOf(first).getSnapshot()).toHaveLength(2);
        expect(operationLogOf(second).getSnapshot()).toHaveLength(0);
    });

    it("passes a path that is not a Studio admin op straight through, unrecorded", async () => {
        expect.assertions(2);

        const client = wrap({ query: () => Promise.resolve("user-data") });
        const result = await client.query?.({ __lunoraRef: "messages:list" }, {});

        expect(result).toBe("user-data");
        expect(operationLogOf(client).getSnapshot()).toHaveLength(0);
    });

    it("tags a rejected streamed call with its tape entry and rethrows the original error", async () => {
        expect.assertions(3);

        const failure = new Error("stream cut");
        const client = wrap({ streamRpc: () => Promise.reject(failure) });

        await expect(client.streamRpc?.(REFERENCE, {})).rejects.toBe(failure);

        expect(operationLogOf(client).getSnapshot()[0]?.error).toBe("stream cut");
        expect(operationSeqOf(failure)).toBe(operationLogOf(client).getSnapshot()[0]?.seq);
    });

    it("rethrows a frozen rejection unchanged rather than failing to tag it", async () => {
        expect.assertions(2);

        const failure = Object.freeze(new Error("frozen"));

        await expect(wrap({ query: () => Promise.reject(failure) }).query?.(REFERENCE, {})).rejects.toBe(failure);

        expect(operationSeqOf(failure)).toBeUndefined();
    });

    it("records a non-Error rejection by its string form", async () => {
        expect.assertions(1);

        // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the case under test: a non-Error rejection
        const client = wrap({ mutation: () => Promise.reject("plain string") });

        await client.mutation?.(REFERENCE, {}).catch(() => undefined);

        expect(operationLogOf(client).getSnapshot()[0]?.error).toBe("plain string");
    });
});
