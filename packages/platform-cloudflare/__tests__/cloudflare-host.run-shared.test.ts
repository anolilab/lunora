import { describe, expect, it } from "vitest";

import { createShardHost } from "../src/cloudflare-host";

describe("createShardHost runShared", () => {
    it("passes through the runShared a Node DO-state projection carries", async () => {
        expect.assertions(2);

        const calls: string[] = [];
        const runShared = async <T>(function_: () => Promise<T>): Promise<T> => {
            calls.push("shared");

            return function_();
        };
        const host = createShardHost({ runShared, storage: {} } as never);

        await expect(host.runShared?.(async () => "read")).resolves.toBe("read");
        expect(calls).toStrictEqual(["shared"]);
    });

    it("leaves runShared absent for a Durable Object state, whose input gate already holds a read back", () => {
        expect.assertions(1);

        const host = createShardHost({ storage: {} } as never);

        expect(Object.hasOwn(host, "runShared")).toBe(false);
    });
});
