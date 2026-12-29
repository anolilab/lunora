import { describe, expect, it, vi } from "vitest";

import type { EventLogDOClient } from "../src/index";
import { eventsContext } from "../src/index";

describe("eventsContext middleware", () => {
    it("passes the given client on as ctx.events and returns what next returns", async () => {
        expect.assertions(3);

        const client = {} as EventLogDOClient;
        const downstream = {};
        const next = vi.fn<(options?: { ctx: object }) => Promise<object>>().mockResolvedValue(downstream);

        const result = await eventsContext(client)({ ctx: {}, next });

        expect(next).toHaveBeenCalledExactlyOnceWith({ ctx: { events: client } });
        expect((next.mock.calls[0]![0]!.ctx as { events: unknown }).events).toBe(client);
        expect(result).toBe(downstream);
    });
});
