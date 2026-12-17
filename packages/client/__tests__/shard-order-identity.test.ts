import { describe, expect, it, vi } from "vitest";

import { LunoraClient } from "../src/lunora-client";
import { answerWith, controlledFetch } from "./lib/controlled-fetch";
import { fnRef } from "./lib/harness";

describe("shard order positions across identity changes", () => {
    it("a write still in flight when the same account returns keeps its position in the next write's base", async () => {
        expect.hasAssertions();

        const { answers, fetchImpl, requested, requests } = controlledFetch();
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        client.setAuthToken("token-a", "user-1");

        const first = client.mutation(fnRef("cursors.flush"), {}).catch(() => undefined);

        await requested(1);

        client.setAuthToken("token-b", "user-2");

        const other = client.mutation(fnRef("cursors.flush"), {}).catch(() => undefined);

        await requested(2);

        client.setAuthToken("token-a", "user-1");

        const back = client.mutation(fnRef("cursors.flush"), {}).catch(() => undefined);

        await requested(3);

        // Position 1 is still open for user-1, and user-1's own numbers run on with no gap: the shard holds this write behind it.
        expect(requests[2]?.get("x-lunora-client-order")).toBe("2");
        expect(requests[2]?.get("x-lunora-client-order-base")).toBe("1");

        answers[0]?.(answerWith("__root__"));
        answers[1]?.(answerWith("__root__"));
        answers[2]?.(answerWith("__root__"));
        await Promise.all([first, other, back]);

        client.close();
    });

    it("a same-credential subject relabel keeps the positions in flight under the new label", async () => {
        expect.hasAssertions();

        const { answers, fetchImpl, requested, requests } = controlledFetch();
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        client.setAuthToken("token-a", "token-a");

        const first = client.mutation(fnRef("cursors.flush"), {}).catch(() => undefined);

        await requested(1);

        client.setAuthToken("token-a", "user-1");

        const second = client.mutation(fnRef("cursors.flush"), {}).catch(() => undefined);

        await requested(2);

        expect(requests[1]?.get("x-lunora-client-order-base")).toBe("1");

        answers[0]?.(answerWith("__root__"));
        answers[1]?.(answerWith("__root__"));
        await Promise.all([first, second]);

        client.close();
    });

    it("a cookie session naming itself keeps the positions in flight under the new label", async () => {
        expect.hasAssertions();

        const { answers, fetchImpl, requested, requests } = controlledFetch();
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        const first = client.mutation(fnRef("cursors.flush"), {}).catch(() => undefined);

        await requested(1);

        // The session was anonymous; the server now names its user with no bearer token.
        client.setAuthToken(null, "user-1");

        const second = client.mutation(fnRef("cursors.flush"), {}).catch(() => undefined);

        await requested(2);

        expect(requests[1]?.get("x-lunora-client-order-base")).toBe("1");

        answers[0]?.(answerWith("__root__"));
        answers[1]?.(answerWith("__root__"));
        await Promise.all([first, second]);

        client.close();
    });
});

describe("setAuthToken requires the subject", () => {
    it("refuses a token set without a subject, and a token set with null as its subject", () => {
        expect.hasAssertions();

        const client = new LunoraClient({ fetch: vi.fn<typeof fetch>(), url: "http://app.test" });
        // The subject is required by the type; this checks the runtime refusal for a caller that does not pass one.
        const unnamed = client as unknown as { setAuthToken: (token: string) => void };

        expect(() => {
            unnamed.setAuthToken("token-a");
        }).toThrow("needs the subject");
        expect(() => {
            client.setAuthToken("token-a", null);
        }).toThrow("a token needs its subject");

        client.close();
    });

    it("keeps a write's position across a refresh of the same user's token", async () => {
        expect.hasAssertions();

        const { answers, fetchImpl, requested, requests } = controlledFetch();
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        client.setAuthToken("token-a", "user-1");

        const first = client.mutation(fnRef("cursors.flush"), {}).catch(() => undefined);

        await requested(1);

        client.setAuthToken("token-b", "user-1");

        const second = client.mutation(fnRef("cursors.flush"), {}).catch(() => undefined);

        await requested(2);

        // The refresh names the same user, so the second write continues that user's counter behind the first.
        expect(requests[1]?.get("x-lunora-client-order")).toBe("2");
        expect(requests[1]?.get("x-lunora-client-order-base")).toBe("1");

        answers[0]?.(answerWith("__root__"));
        answers[1]?.(answerWith("__root__"));
        await Promise.all([first, second]);

        client.close();
    });
});
