import type { InboundEmail } from "@lunora/mail/inbound";
import { describe, expect, it, vi } from "vitest";

import type { DispatchAgentEmailOptions } from "../src/inbound";
import { dispatchAgentEmail } from "../src/inbound";
import type { AgentEmailMapper, AgentEmailShardInput } from "../src/types";

/** Build a minimal RFC 822 message `parseInboundEmail` (postal-mime) can parse, with the given `Authentication-Results`. */
const rawEmail = (authenticationResults: string | undefined, from = "Alice <alice@example.com>"): string =>
    [
        `From: ${from}`,
        "To: support@myapp.com",
        "Subject: Need help",
        "Message-ID: <abc@example.com>",
        ...(authenticationResults === undefined ? [] : [`Authentication-Results: mx.cloudflare.net; ${authenticationResults}`]),
        "",
        "Please help.",
    ].join("\r\n");

/**
 * Carries a passing, ALIGNED `Authentication-Results` header because the
 * handler gates on the verdicts before any mapper runs. A message without one,
 * or whose passes vouch for some other domain, is the spoofed case, covered by
 * its own tests below.
 */
const RAW_EMAIL = rawEmail("dkim=pass header.d=example.com; spf=pass smtp.mailfrom=alice@example.com; dmarc=pass header.from=example.com");

/** The same message with no `Authentication-Results` header — verdicts read `null`. */
const UNAUTHENTICATED_EMAIL = rawEmail(undefined);

/** A fake `AGENT_*` Workflow binding recording every `create(...)`. */
const fakeBinding = (): {
    binding: { create: (options?: { id?: string; params?: unknown }) => Promise<{ id: string }>; get: () => Promise<never> };
    calls: { id?: string; params?: unknown }[];
} => {
    const calls: { id?: string; params?: unknown }[] = [];

    return {
        binding: {
            create: async (options?: { id?: string; params?: unknown }) => {
                calls.push(options ?? {});

                return { id: "instance-1" };
            },
            get: async () => {
                throw new Error("get() should not be called by inbound dispatch");
            },
        },
        calls,
    };
};

/** A mock `ForwardableEmailMessage` whose `raw` is the RFC 822 string above; records `setReject`. */
const fakeMessage = (raw = RAW_EMAIL): { message: { raw: string; rawSize: number; setReject: (reason: string) => void }; rejects: string[] } => {
    const rejects: string[] = [];

    return {
        message: { raw, rawSize: new TextEncoder().encode(raw).byteLength, setReject: (reason: string) => rejects.push(reason) },
        rejects,
    };
};

describe(dispatchAgentEmail, () => {
    it("bounces a message over its maxRawBytes before any agent sees it", async () => {
        expect.assertions(3);

        const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const support = fakeBinding();
        const onEmail = vi.fn<AgentEmailMapper>(() => {
            return { input: "hi", owner: "acct-1", threadKey: "thread-1", title: "Support" };
        });

        const handler = dispatchAgentEmail([{ agent: { onEmail }, className: "SupportAgentWorkflow" }], { maxRawBytes: 64 });
        const { message, rejects } = fakeMessage();

        await handler(message, { SupportAgentWorkflow: support.binding }, {});

        consoleError.mockRestore();

        expect(onEmail).not.toHaveBeenCalled();
        expect(support.calls).toHaveLength(0);
        expect(rejects).toStrictEqual(["message could not be processed"]);
    });

    it("starts a durable run for the agent whose onEmail returns a run", async () => {
        expect.assertions(3);

        const support = fakeBinding();
        const onEmail: AgentEmailMapper = (email: InboundEmail) => {
            return { input: email.subject ?? "", owner: "acct-1", threadKey: "thread-1", title: "Support" };
        };

        const handler = dispatchAgentEmail([{ agent: { onEmail }, className: "SupportAgentWorkflow" }]);
        const { message, rejects } = fakeMessage();

        await handler(message, { SupportAgentWorkflow: support.binding }, {});

        expect(support.calls).toHaveLength(1);
        // The mapper's run is passed straight through as the workflow params.
        expect(support.calls[0]?.params).toStrictEqual({ input: "Need help", owner: "acct-1", threadKey: "thread-1", title: "Support" });
        expect(rejects).toHaveLength(0);
    });

    it("refuses an unauthenticated message before any mapper sees it", async () => {
        expect.assertions(3);

        const support = fakeBinding();
        let mapperRan = false;
        const onEmail: AgentEmailMapper = (email: InboundEmail) => {
            mapperRan = true;

            return { input: email.subject ?? "", owner: "acct-1", threadKey: "thread-1", title: "Support" };
        };

        const handler = dispatchAgentEmail([{ agent: { onEmail }, className: "SupportAgentWorkflow" }]);
        const { message, rejects } = fakeMessage(UNAUTHENTICATED_EMAIL);

        await handler(message, { SupportAgentWorkflow: support.binding }, {});

        // A run dispatches privileged (its tools bypass RLS), so a message the
        // receiving MX never authenticated must not reach a mapper that could
        // claim it — the mapper is app code and gating there is advice, not a
        // guarantee.
        expect(mapperRan).toBe(false);
        expect(support.calls).toHaveLength(0);
        expect(rejects).toHaveLength(1);
    });

    /** Run the handler over `raw` with a claiming mapper; report whether a run started and whether the message bounced. */
    const gate = async (raw: string, options?: DispatchAgentEmailOptions): Promise<{ bounced: boolean; ran: boolean }> => {
        const support = fakeBinding();
        const onEmail: AgentEmailMapper = () => {
            return { input: "x", threadKey: "t" };
        };
        const handler = dispatchAgentEmail([{ agent: { onEmail }, className: "SupportAgentWorkflow" }], options);
        const { message, rejects } = fakeMessage(raw);

        await handler(message, { SupportAgentWorkflow: support.binding }, {});

        return { bounced: rejects.length === 1, ran: support.calls.length === 1 };
    };

    /** An aligned DMARC pass for the default From, stamped under the given authserv-id. */
    const stampedBy = (authservId: string): string =>
        rawEmail("dmarc=pass header.from=example.com").replace("Authentication-Results: mx.cloudflare.net;", `Authentication-Results: ${authservId};`);

    it("refuses a message whose topmost Authentication-Results comes from another authserv-id", async () => {
        expect.assertions(1);

        // The receiving host stamped no header, so the topmost one is the sender's own.
        await expect(gate(stampedBy("attacker.example"))).resolves.toStrictEqual({ bounced: true, ran: false });
    });

    it("believes only the authserv-ids named in trustedAuthservIds", async () => {
        expect.assertions(2);

        await expect(gate(stampedBy("mx.example.org"), { trustedAuthservIds: ["mx.example.org"] })).resolves.toStrictEqual({ bounced: false, ran: true });
        await expect(gate(stampedBy("mx.cloudflare.net"), { trustedAuthservIds: ["mx.example.org"] })).resolves.toStrictEqual({ bounced: true, ran: false });
    });

    it("refuses SPF+DKIM passes that vouch for a domain other than the forged From", async () => {
        expect.assertions(1);

        // SPF passed for the attacker's envelope domain and DKIM for the
        // attacker's `d=`; neither says anything about `ceo@victim.example`,
        // and DMARC (which does) failed. This must never start a privileged run.
        const forged = rawEmail(
            "dkim=pass header.d=evil.example; spf=pass smtp.mailfrom=evil.example; dmarc=fail (p=REJECT) header.from=victim.example",
            "CEO <ceo@victim.example>",
        );

        await expect(gate(forged)).resolves.toStrictEqual({ bounced: true, ran: false });
    });

    it("refuses a pass that reports no domain to align against", async () => {
        expect.assertions(1);

        await expect(gate(rawEmail("dkim=pass; spf=pass; dmarc=pass"))).resolves.toStrictEqual({ bounced: true, ran: false });
    });

    it("refuses a display name that smuggles a second, aligned mailbox before the real From", async () => {
        expect.assertions(1);

        // The mailbox is the LAST `<…>`; the aligned one in the display name must not stand in for it.
        const smuggled = rawEmail("dkim=pass header.d=evil.example; dmarc=fail header.from=victim.example", '"<x@evil.example>" <ceo@victim.example>');

        await expect(gate(smuggled)).resolves.toStrictEqual({ bounced: true, ran: false });
    });

    it("accepts a lone SPF pass, a lone DKIM pass, or a DMARC pass when aligned with From", async () => {
        expect.assertions(3);

        // Mixed case and a full `smtp.mailfrom` address are how a real MX stamps it.
        await expect(
            gate(rawEmail("spf=pass (comment) smtp.mailfrom=Alice@Example.com; dkim=none; dmarc=fail header.from=example.com")),
        ).resolves.toStrictEqual({
            bounced: false,
            ran: true,
        });
        await expect(
            gate(rawEmail("dkim=pass header.d=example.com; spf=fail smtp.mailfrom=relay.example; dmarc=fail header.from=example.com")),
        ).resolves.toStrictEqual({
            bounced: false,
            ran: true,
        });
        await expect(
            gate(rawEmail("dkim=fail header.d=other.example; spf=fail smtp.mailfrom=relay.example; dmarc=pass header.from=example.com")),
        ).resolves.toStrictEqual({
            bounced: false,
            ran: true,
        });
    });

    it("accepts a later aligned DKIM pass reported after an earlier unaligned one", async () => {
        expect.assertions(2);

        // An ESP-relayed message carries two DKIM signatures: the relay's own
        // (`d=esp.example`) and the author domain's. Both pass, and the MX reports
        // one clause per signature in whatever order it verified them. Keeping only
        // the first clause threw the aligned one away and bounced a message the MX
        // had fully authenticated.
        await expect(
            gate(rawEmail("dkim=pass header.d=esp.example; dkim=pass header.d=example.com; spf=fail smtp.mailfrom=esp.example; dmarc=none")),
        ).resolves.toStrictEqual({ bounced: false, ran: true });

        // Same shape one method over: a failed SPF clause ahead of a passing,
        // aligned one.
        await expect(
            gate(rawEmail("dkim=none; spf=fail smtp.mailfrom=relay.example; spf=pass smtp.mailfrom=alice@example.com; dmarc=none")),
        ).resolves.toStrictEqual({ bounced: false, ran: true });
    });

    it("still refuses when every reported clause is unaligned or failing", async () => {
        expect.assertions(1);

        // Multiple clauses must not become "some clause somewhere passed": none of
        // these vouch for the `From` domain.
        await expect(
            gate(rawEmail("dkim=pass header.d=evil.example; dkim=fail header.d=example.com; spf=pass smtp.mailfrom=evil.example; dmarc=fail")),
        ).resolves.toStrictEqual({ bounced: true, ran: false });
    });

    it("refuses a subdomain pass — alignment is strict, not organizational", async () => {
        expect.assertions(1);

        await expect(gate(rawEmail("spf=pass smtp.mailfrom=mail.example.com; dkim=pass header.d=mail.example.com; dmarc=none"))).resolves.toStrictEqual({
            bounced: true,
            ran: false,
        });
    });

    it("drops the message (no run, no bounce) when the mapper declines with null", async () => {
        expect.assertions(2);

        const support = fakeBinding();

        const onEmail: AgentEmailMapper = () => null;

        const handler = dispatchAgentEmail([{ agent: { onEmail }, className: "SupportAgentWorkflow" }]);
        const { message, rejects } = fakeMessage();

        await handler(message, { SupportAgentWorkflow: support.binding }, {});

        expect(support.calls).toHaveLength(0);
        // A declined message is simply not claimed — it is NOT bounced.
        expect(rejects).toHaveLength(0);
    });

    it("dispatches to the FIRST agent that claims the message, skipping decliners", async () => {
        expect.assertions(3);

        const sales = fakeBinding();
        const support = fakeBinding();

        const decline: AgentEmailMapper = () => null;
        const claim: AgentEmailMapper = (email: InboundEmail) => {
            return { input: email.subject ?? "", threadKey: "t" };
        };

        const handler = dispatchAgentEmail([
            { agent: { onEmail: decline }, className: "SalesAgentWorkflow" },
            { agent: { onEmail: claim }, className: "SupportAgentWorkflow" },
        ]);
        const { message } = fakeMessage();

        await handler(message, { SalesAgentWorkflow: sales.binding, SupportAgentWorkflow: support.binding }, {});

        expect(sales.calls).toHaveLength(0);
        expect(support.calls).toHaveLength(1);
        expect(support.calls[0]?.params).toStrictEqual({ input: "Need help", threadKey: "t" });
    });

    it("stops at the first claiming agent — a later agent is never dispatched", async () => {
        expect.assertions(2);

        const first = fakeBinding();
        const second = fakeBinding();
        const claim: AgentEmailMapper = (email: InboundEmail) => {
            return { input: email.subject ?? "", threadKey: "t" };
        };

        const handler = dispatchAgentEmail([
            { agent: { onEmail: claim }, className: "FirstAgentWorkflow" },
            { agent: { onEmail: claim }, className: "SecondAgentWorkflow" },
        ]);
        const { message } = fakeMessage();

        await handler(message, { FirstAgentWorkflow: first.binding, SecondAgentWorkflow: second.binding }, {});

        expect(first.calls).toHaveLength(1);
        expect(second.calls).toHaveLength(0);
    });

    it("bounces the message (setReject) when the matched agent's Workflow binding is missing from env", async () => {
        expect.assertions(1);

        const claim: AgentEmailMapper = (email: InboundEmail) => {
            return { input: email.subject ?? "", threadKey: "t" };
        };
        const handler = dispatchAgentEmail([{ agent: { onEmail: claim }, className: "SupportAgentWorkflow" }]);
        const { message, rejects } = fakeMessage();

        // No SupportAgentWorkflow binding on env → a permanently misconfigured deployment, so
        // the dispatch bounces it itself with a generic, non-reflecting setReject.
        await handler(message, {}, {});

        expect(rejects).toHaveLength(1);
    });

    it("drops a shardKey the mapper's run carries, so the run's tools stay on the default shard", async () => {
        expect.assertions(1);

        const support = fakeBinding();
        // The email is attacker-written; a mapper that folds its fields into the run must not
        // aim the run's tools (admin-dispatched, past the shard gate) at another tenant.
        const onEmail: AgentEmailMapper = () => ({ input: "x", shardKey: "victim-org", threadKey: "t" }) as unknown as ReturnType<AgentEmailMapper>;

        const handler = dispatchAgentEmail([{ agent: { onEmail }, className: "SupportAgentWorkflow" }]);

        await handler(fakeMessage().message, { SupportAgentWorkflow: support.binding }, {});

        expect(support.calls[0]?.params).toStrictEqual({ input: "x", threadKey: "t" });
    });

    it("keys resolveEmailShard on the routed envelope recipient, not the forgeable To: header or the mapper", async () => {
        expect.assertions(1);

        const support = fakeBinding();
        const onEmail: AgentEmailMapper = () => ({ input: "x", shardKey: "victim-org", threadKey: "t" }) as unknown as ReturnType<AgentEmailMapper>;
        const inboxes: Record<string, string> = { "help@tenant-a.example": "org-a", "help@tenant-b.example": "org-b" };
        // The app maps its configured inbox addresses to tenant shards.
        const resolveEmailShard = ({ envelopeTo }: AgentEmailShardInput): string | undefined => inboxes[envelopeTo];
        const handler = dispatchAgentEmail([{ agent: { onEmail, resolveEmailShard }, className: "SupportAgentWorkflow" }]);
        // Routed to tenant B's inbox, but the sender wrote tenant A's address into `To:`.
        const forgedTo = RAW_EMAIL.replace("To: support@myapp.com", "To: help@tenant-a.example");

        await handler({ ...fakeMessage(forgedTo).message, to: "help@tenant-b.example" }, { SupportAgentWorkflow: support.binding }, {});

        expect(support.calls[0]?.params).toStrictEqual({ input: "x", shardKey: "org-b", threadKey: "t" });
    });

    it("never starts a run when resolveEmailShard throws or returns a non-string", async () => {
        expect.assertions(2);

        const support = fakeBinding();
        const onEmail: AgentEmailMapper = () => {
            return { input: "x", threadKey: "t" };
        };
        const throwing = dispatchAgentEmail([
            {
                agent: {
                    onEmail,
                    resolveEmailShard: () => {
                        throw new Error("tenant lookup failed");
                    },
                },
                className: "SupportAgentWorkflow",
            },
        ]);
        const junk = dispatchAgentEmail([{ agent: { onEmail, resolveEmailShard: (() => 42) as unknown as () => string }, className: "SupportAgentWorkflow" }]);

        const thrown = fakeMessage();
        const junked = fakeMessage();

        await throwing(thrown.message, { SupportAgentWorkflow: support.binding }, {});
        await junk(junked.message, { SupportAgentWorkflow: support.binding }, {});

        // Both deliveries fail (bounced), rather than falling back to the default shard.
        expect([...thrown.rejects, ...junked.rejects]).toHaveLength(2);

        expect(support.calls).toHaveLength(0);
    });

    it("bounces the message (setReject) and never calls create() when the mapper's run carries the reserved branch-marker key", async () => {
        expect.assertions(2);

        const support = fakeBinding();
        // A fully untrusted inbound email could fold attacker JSON into the run —
        // simulate a mapper that (mistakenly or maliciously) forwards a forged marker.
        const onEmail: AgentEmailMapper = () =>
            ({
                __lunoraBranch: { eventType: "lunora:branch:x", index: 0, parentBinding: "WORKFLOW_X", parentId: "p" },
                input: "x",
                threadKey: "t",
            }) as unknown as ReturnType<AgentEmailMapper>;

        const handler = dispatchAgentEmail([{ agent: { onEmail }, className: "SupportAgentWorkflow" }]);
        const { message, rejects } = fakeMessage();

        await handler(message, { SupportAgentWorkflow: support.binding }, {});

        expect(support.calls).toHaveLength(0);
        expect(rejects).toHaveLength(1);
    });
});
