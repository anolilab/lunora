import { describe, expect, it } from "vitest";

import { LunoraError } from "../src/errors";
import type { WorkerRuntimeContext } from "../src/worker/context";
import { authorizeRpcEnvelope } from "../src/worker/shard-authorization";

/** The `__lunora_admin__:` exemption skips the tenant policy, not the refusal of a reserved `::relay::` / `::replica::` shard name. */
const buildContext = (overrides: Partial<WorkerRuntimeContext> = {}): WorkerRuntimeContext => {
    return {
        assertAgentRunOnDefaultShard: () => undefined,
        defaultShard: "__root__",
        guardUnauthenticatedShardAccess: (kind) => {
            throw new LunoraError(`${kind} access is default-denied`, { code: kind === "fan-out" ? "FORBIDDEN_FANOUT" : "FORBIDDEN_SHARD", status: 403 });
        },
        omittedShardFor: () => Promise.resolve("__root__"),
        ...overrides,
    };
};

describe("admin-prefixed RPC and reserved shard names", () => {
    it("control: a user RPC naming a relay shard key is refused", async () => {
        expect.assertions(1);

        await expect(
            authorizeRpcEnvelope(buildContext({ authorizeShard: () => true }), { functionPath: "messages:list", shardKey: "tenant-a::relay::0" }, null),
        ).rejects.toMatchObject({
            code: "FORBIDDEN_SHARD",
        });
    });

    it("refuses an admin-prefixed RPC naming a relay shard key", async () => {
        expect.assertions(1);

        await expect(
            authorizeRpcEnvelope(
                buildContext({ authorizeShard: () => true }),
                { functionPath: "__lunora_admin__:getMetrics", shardKey: "tenant-a::relay::0" },
                null,
            ),
        ).rejects.toMatchObject({ code: "FORBIDDEN_SHARD" });
    });

    it("refuses an admin-prefixed RPC naming a replica shard key", async () => {
        expect.assertions(1);

        await expect(
            authorizeRpcEnvelope(buildContext(), { functionPath: "__lunora_admin__:getMetrics", shardKey: "tenant-a::replica::weur" }, null),
        ).rejects.toMatchObject({ code: "FORBIDDEN_SHARD" });
    });

    it("control: an admin-prefixed RPC on an ordinary shard still skips the tenant gate", async () => {
        expect.assertions(1);

        await expect(
            authorizeRpcEnvelope(buildContext({ authorizeShard: () => false }), { functionPath: "__lunora_admin__:getMetrics", shardKey: "tenant-a" }, null),
        ).resolves.toBeUndefined();
    });
});
