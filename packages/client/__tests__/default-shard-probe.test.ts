import { describe, expect, it } from "vitest";

import { LunoraClient } from "../src/lunora-client";
import { answerWith, controlledFetch, drain } from "./lib/controlled-fetch";
import { fnRef } from "./lib/harness";

describe("default shard probe", () => {
    it("sends a named-only client's first named mutation alone, and orders the next one once the default is known", async () => {
        expect.hasAssertions();

        const { answers, fetchImpl, requested, requests } = controlledFetch();
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        const probe = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "league-7" });
        const next = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "__root__" });

        await requested(1);

        // The probe takes no position, and the call behind it waits for the probe's answer.
        expect(requests[0]?.get("x-lunora-client-order")).toBeNull();

        // Absence is the claim here: the call behind the probe must not go out while the probe is unanswered.
        await drain();

        expect(requests).toHaveLength(1);

        answers[0]?.(answerWith("__root__"));
        await probe;

        await requested(2);

        // Named as the default, the call is ordered on the default's stream, from its first position.
        expect(requests[1]?.get("x-lunora-client-order")).toBe("1");

        answers[1]?.(answerWith("__root__"));
        await next;

        client.close();
    });
});
