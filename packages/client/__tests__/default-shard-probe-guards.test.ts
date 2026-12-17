import { describe, expect, it } from "vitest";

import { encodeExpectedSubjectHeader } from "../../../shared/identity-header";
import { LunoraClient } from "../src/lunora-client";
import { answerWith, controlledFetch, drain, failWith } from "./lib/controlled-fetch";
import { fnRef } from "./lib/harness";

describe("default shard probe guards", () => {
    it("a probe that fails with a coded error still teaches the default, so the next named call is ordered", async () => {
        expect.hasAssertions();

        const { answers, fetchImpl, requested, requests } = controlledFetch();
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        const probe = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "league-7" });
        const next = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "__root__" });

        await requested(1);

        answers[0]?.(failWith("__root__"));

        await expect(probe).rejects.toThrow("refused");

        await requested(2);

        expect(requests[1]?.get("x-lunora-client-order")).toBe("1");

        answers[1]?.(answerWith("__root__"));
        await next;

        client.close();
    });

    it("a send held behind the probe is not sent once the client has closed", async () => {
        expect.hasAssertions();

        const { answers, fetchImpl, requested, requests } = controlledFetch();
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        const probe = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "league-7" }).catch(() => undefined);
        const held = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "__root__" });

        await requested(1);

        client.close();
        answers[0]?.(answerWith("__root__"));
        await probe;

        await expect(held).rejects.toThrow("closed");

        expect(requests).toHaveLength(1);
    });

    it("a send held behind the probe is refused when the bearer changed while it waited", async () => {
        expect.hasAssertions();

        const { answers, fetchImpl, requested, requests } = controlledFetch();
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        client.setAuthToken("token-a", "token-a");

        const probe = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "league-7" });
        const held = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "__root__" });

        await requested(1);

        client.setAuthToken("token-b", "token-b");
        answers[0]?.(answerWith("__root__"));
        await probe;

        await expect(held).rejects.toThrow("session changed");

        expect(requests).toHaveLength(1);

        client.close();
    });

    it("a probe waits for an omitted-shard mutation that is still in flight", async () => {
        expect.hasAssertions();

        const { answers, fetchImpl, requested, requests } = controlledFetch();
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        const omitted = client.mutation(fnRef("cursors.flush"), {});

        await requested(1);

        const probe = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "league-7" });

        // Absence is the claim here: no later milestone shows that the probe was held back.
        await drain();

        expect(requests).toHaveLength(1);

        answers[0]?.(answerWith("__root__"));
        await omitted;

        await requested(2);

        answers[1]?.(answerWith("__root__"));
        await probe;

        client.close();
    });

    it("after a probe that got no response, the next named mutation probes again and the one after waits for it", async () => {
        expect.hasAssertions();

        const { answers, fetchImpl, requested, requests } = controlledFetch({ failFirst: true });
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        const probe = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "league-7" }).catch(() => undefined);
        const first = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "__root__" });
        const second = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "__root__" });

        await probe;

        // The failed probe taught nothing, so the first waiting call goes out as the new probe, alone.
        await requested(2);

        expect(requests[1]?.get("x-lunora-client-order")).toBeNull();

        // Absence is the claim here: the second call must not go out while the new probe is unanswered.
        await drain();

        expect(requests).toHaveLength(2);

        answers[1]?.(answerWith("__root__"));
        await first;

        await requested(3);

        expect(requests[2]?.get("x-lunora-client-order")).toBe("1");

        answers[2]?.(answerWith("__root__"));
        await second;

        client.close();
    });

    it("a probe answered without the default's name is followed by another probe, not by an unordered call", async () => {
        expect.hasAssertions();

        const { answers, fetchImpl, requested, requests } = controlledFetch();
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        const probe = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "league-7" }).catch(() => undefined);

        await requested(1);

        // A proxy's error page: a response, but one that names no default.
        answers[0]?.(new Response("upstream unavailable", { status: 502 }));
        await probe;

        const next = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "__root__" });

        await requested(2);

        expect(requests[1]?.get("x-lunora-client-order")).toBeNull();

        const after = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "__root__" });

        // The name is still unknown until the probe answers, so the call behind it waits.
        await drain();

        expect(requests).toHaveLength(2);

        answers[1]?.(answerWith("__root__"));
        await next;

        await requested(3);

        expect(requests[2]?.get("x-lunora-client-order")).toBe("1");

        answers[2]?.(answerWith("__root__"));
        await after;

        client.close();
    });

    it("a default name that is not header-safe reaches the client intact, so calls to it share one stream", async () => {
        expect.hasAssertions();

        const { answers, fetchImpl, requested, requests } = controlledFetch();
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        const probe = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "league-7" });

        await requested(1);

        answers[0]?.(answerWith("東京"));
        await probe;

        const omitted = client.mutation(fnRef("cursors.flush"), {});
        const named = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "東京" });

        await requested(3);

        expect(requests[1]?.get("x-lunora-client-order")).toBe("1");
        expect(requests[2]?.get("x-lunora-client-order")).toBe("2");

        answers[1]?.(answerWith("東京"));
        answers[2]?.(answerWith("東京"));
        await Promise.all([omitted, named]);

        client.close();
    });

    it("a mutation issued after the name is learned waits behind an earlier held mutation to the same shard", async () => {
        expect.hasAssertions();

        const { answers, bodies, fetchImpl, requested, requests } = controlledFetch();
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        const probe = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "league-7" }).catch(() => undefined);

        await requested(1);

        const older = client.mutation(fnRef("cursors.older"), {}, { shardKey: "tenant-b" }).catch(() => undefined);
        const read = client.query(fnRef("posts:list"), {});

        await requested(2);

        // The name is learned while the probe is still out; the older mutation stays held behind the probe.
        answers[1]?.(answerWith("__root__"));
        await read;

        const newer = client.mutation(fnRef("cursors.newer"), {}, { shardKey: "tenant-b" }).catch(() => undefined);

        answers[0]?.(answerWith("__root__"));
        await probe;

        await requested(4);

        expect(bodies[2]).toContain("cursors.older");
        expect(requests[2]?.get("x-lunora-client-order")).toBe("1");
        expect(bodies[3]).toContain("cursors.newer");
        expect(requests[3]?.get("x-lunora-client-order")).toBe("2");

        answers[2]?.(answerWith("__root__"));
        answers[3]?.(answerWith("__root__"));
        await Promise.all([older, newer]);

        client.close();
    });

    it("a held cookie-session mutation names the subject it was issued under, so the worker refuses it after a switch", async () => {
        expect.hasAssertions();

        const { answers, fetchImpl, requested, requests } = controlledFetch();
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        client.setAuthToken(null, "user-a");

        const probe = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "league-7" }).catch(() => undefined);

        await requested(1);

        const held = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "__root__" }).catch(() => undefined);

        // The cookie now belongs to user-b, and this client's lookup of it is still in flight.
        client.getCurrentUser().catch(() => undefined);

        await requested(2);

        answers[0]?.(answerWith("__root__"));
        await probe;

        await requested(3);

        expect(requests[2]?.get("x-lunora-expect-subject")).toBe(encodeExpectedSubjectHeader("user-a"));

        answers[2]?.(answerWith("__root__"));
        await held;

        client.close();
    });

    it("a refresh for the same named subject while a send waits is sent with the live token", async () => {
        expect.hasAssertions();

        const { answers, fetchImpl, requested, requests } = controlledFetch();
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        client.setAuthToken("token-a", "user-1");

        const probe = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "league-7" });
        const held = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "__root__" });

        await requested(1);

        client.setAuthToken("token-b", "user-1");
        answers[0]?.(answerWith("__root__"));
        await probe;

        await requested(2);

        expect(requests[1]?.get("authorization")).toBe("Bearer token-b");

        answers[1]?.(answerWith("__root__"));
        await held;

        client.close();
    });

    it("a mutation issued after another answer names the default is not held by a probe that is still out", async () => {
        expect.hasAssertions();

        const { answers, fetchImpl, requested, requests } = controlledFetch();
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        // The probe stalls: its answer is not given until the end of the test.
        const named = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "league-7" }).catch(() => undefined);

        await requested(1);

        const read = client.query(fnRef("posts:list"), {});

        await requested(2);

        answers[1]?.(answerWith("__root__"));
        await read;

        // Learning the name released the mutations held behind the probe, and this one is not held by the probe that is still out.
        const other = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "tenant-b" });

        await requested(3);

        // This named shard is not the default: its own stream, from its first position.
        expect(requests[2]?.get("x-lunora-client-order")).toBe("1");

        answers[2]?.(answerWith("__root__"));
        await other;

        answers[0]?.(answerWith("__root__"));
        await named;

        client.close();
    });

    it("a mutation to the probe's own shard stays behind the probe, whether issued before or after the name is learned", async () => {
        expect.hasAssertions();

        const { answers, fetchImpl, requested, requests } = controlledFetch();
        const client = new LunoraClient({ fetch: fetchImpl, url: "http://app.test" });

        // The probe is unpositioned on league-7 and stalls until its answer is given below.
        const probe = client.mutation(fnRef("cursors.flush"), {}, { shardKey: "league-7" }).catch(() => undefined);

        await requested(1);

        // Issued while the name is unknown, so it waits behind the probe.
        const early = client.mutation(fnRef("cursors.early"), {}, { shardKey: "league-7" }).catch(() => undefined);

        const read = client.query(fnRef("posts:list"), {});

        await requested(2);

        answers[1]?.(answerWith("__root__"));
        await read;

        // Issued after the name is learned, while the probe is still out: it must wait for the probe too.
        const late = client.mutation(fnRef("cursors.late"), {}, { shardKey: "league-7" }).catch(() => undefined);

        // Absence is the claim here: neither write to the probe's shard may go out while the probe is unanswered.
        await drain();

        expect(requests).toHaveLength(2);

        answers[0]?.(answerWith("__root__"));
        await requested(4);

        expect(requests[2]?.get("x-lunora-client-order")).toBe("1");
        expect(requests[3]?.get("x-lunora-client-order")).toBe("2");

        answers[2]?.(answerWith("__root__"));
        answers[3]?.(answerWith("__root__"));
        await Promise.all([probe, early, late]);

        client.close();
    });
});
