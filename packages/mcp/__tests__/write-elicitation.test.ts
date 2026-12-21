import type { FunctionDescriptor } from "@lunora/client";
import { LunoraAdminClient } from "@lunora/client/admin";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { ElicitRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { describe, expect, it, vi } from "vitest";

import { createToolServer } from "../src/compose";
import type { ElicitingServer } from "../src/elicitation";
import { humanApprovalFor } from "../src/elicitation";
import { createFunctionMcpServer } from "../src/function-server";
import { createMcpFetchHandler } from "../src/http";
import { createLocalMcpServer } from "../src/local";
import { createLunoraMcpServer } from "../src/server";
import { callTool } from "../src/tools";
import { CONFIRMATION_TTL_MS } from "../src/write-confirmation";
import { renderWritePrompt } from "../src/write-prompt";
import method from "./_helpers/openrpc";

const FUNCTIONS: FunctionDescriptor[] = [
    {
        args: [
            { kind: "string", name: "text", optional: false },
            { kind: "string", name: "roomId", optional: false },
        ],
        kind: "mutation",
        path: "messages:send",
    },
    {
        args: [
            { kind: "string", name: "to", optional: false },
            { kind: "string", name: "apiKey", optional: false, sensitive: true },
        ],
        kind: "action",
        path: "mail:send",
    },
];

type FetchLike = (input: Request | string | URL, init?: RequestInit) => Promise<Response>;

/** A deployment double that records what ran. `getAuthToken` and `url` are what the digest path keys on. */
const mockClient = (token: string | null = "admin-token") => {
    const action = vi.fn<(...call: unknown[]) => Promise<{ ran: string }>>(async () => {
        return { ran: "action" };
    });
    const mutation = vi.fn<(...call: unknown[]) => Promise<{ id: string }>>(async () => {
        return { id: "m1" };
    });
    const client = {
        action,
        getAuthToken: () => token,
        listFunctions: vi.fn<() => Promise<FunctionDescriptor[]>>(async () => FUNCTIONS),
        mutation,
        url: "https://app.example.workers.dev",
    } as unknown as LunoraAdminClient;

    return { action, client, mutation };
};

const SEND = { args: { roomId: "r1", text: "hello" }, functionPath: "messages:send" };

const textOf = (result: { content: { text: string }[] }): string => result.content[0]?.text ?? "";

describe("a write confirmed by asking the person (callTool)", () => {
    it("runs the write once, with the real arguments, when the person accepts", async () => {
        expect.assertions(5);

        const mock = mockClient();
        const approve = vi.fn<() => Promise<"accept">>(async () => "accept");
        const result = await callTool(mock.client, "lunora_run_mutation", SEND, { allowWrites: true, approve });

        expect(result.isError).toBeUndefined();
        expect(textOf(result)).not.toContain("actionDigest");
        expect(approve).toHaveBeenCalledTimes(1);
        expect(mock.mutation).toHaveBeenCalledTimes(1);
        expect(mock.mutation.mock.calls[0]?.slice(0, 2)).toEqual([{ __lunoraRef: "messages:send" }, SEND.args]);
    });

    it("refuses a decline and runs nothing", async () => {
        expect.assertions(4);

        const mock = mockClient();
        const result = await callTool(mock.client, "lunora_run_mutation", SEND, { allowWrites: true, approve: async () => "decline" });

        expect(result.isError).toBe(true);
        expect(result.structuredContent).toMatchObject({ code: "WRITE_DECLINED" });
        expect(mock.mutation).not.toHaveBeenCalled();
        expect(mock.action).not.toHaveBeenCalled();
    });

    it("refuses a cancel and runs nothing", async () => {
        expect.assertions(3);

        const mock = mockClient();
        const result = await callTool(mock.client, "lunora_run_action", { functionPath: "mail:send" }, { allowWrites: true, approve: async () => "cancel" });

        expect(result.isError).toBe(true);
        expect(result.structuredContent).toMatchObject({ code: "WRITE_CANCELLED" });
        expect(mock.action).not.toHaveBeenCalled();
    });

    it("refuses, and does not fall back to a digest, when the prompt fails or times out", async () => {
        expect.assertions(4);

        const mock = mockClient();
        const result = await callTool(mock.client, "lunora_run_mutation", SEND, {
            allowWrites: true,
            approve: () => Promise.reject(new Error("request timed out")),
        });

        expect(result.isError).toBe(true);
        expect(result.structuredContent).toMatchObject({ code: "CONFIRMATION_UNAVAILABLE" });
        expect(textOf(result)).not.toContain("request timed out");
        expect(mock.mutation).not.toHaveBeenCalled();
    });

    it("ignores a digest the model holds: a valid one cannot skip the prompt, and no digest is needed after an accept", async () => {
        expect.assertions(4);

        const mock = mockClient();
        const proposal = JSON.parse(textOf(await callTool(mock.client, "lunora_run_mutation", SEND, { allowWrites: true }))) as { actionDigest: string };
        const withDigest = { ...SEND, actionDigest: proposal.actionDigest, confirmed: true };
        const declined = await callTool(mock.client, "lunora_run_mutation", withDigest, { allowWrites: true, approve: async () => "decline" });

        expect(declined.structuredContent).toMatchObject({ code: "WRITE_DECLINED" });
        expect(mock.mutation).not.toHaveBeenCalled();

        const accepted = await callTool(
            mock.client,
            "lunora_run_mutation",
            { ...SEND, actionDigest: "1.junk", confirmed: true },
            { allowWrites: true, approve: async () => "accept" },
        );

        expect(accepted.isError).toBeUndefined();
        expect(mock.mutation).toHaveBeenCalledTimes(1);
    });

    it("does not carry an acceptance from one operation to another: B gets its own prompt, showing B, and does not run", async () => {
        expect.assertions(6);

        const mock = mockClient();
        const prompts: string[] = [];
        const answers: ("accept" | "decline")[] = ["accept", "decline"];
        const approve = async (message: string): Promise<"accept" | "decline"> => {
            prompts.push(message);

            return answers.shift() ?? "decline";
        };

        await callTool(mock.client, "lunora_run_mutation", SEND, { allowWrites: true, approve });

        const edited = { ...SEND, args: { ...SEND.args, text: "something else" } };
        const editedResult = await callTool(mock.client, "lunora_run_mutation", edited, { allowWrites: true, approve });

        answers.push("decline");

        const otherKind = await callTool(mock.client, "lunora_run_action", { functionPath: "mail:send" }, { allowWrites: true, approve });

        expect(prompts).toHaveLength(3);
        expect(prompts[1]).toContain("something else");
        expect(prompts[2]).toContain('"mail:send"');
        expect(editedResult.structuredContent).toMatchObject({ code: "WRITE_DECLINED" });
        expect(otherKind.structuredContent).toMatchObject({ code: "WRITE_DECLINED" });
        expect([mock.mutation.mock.calls.length, mock.action.mock.calls.length]).toEqual([1, 0]);
    });

    it("asks again for an identical call, so one acceptance cannot be replayed", async () => {
        expect.assertions(3);

        const mock = mockClient();
        const answers: ("accept" | "decline")[] = ["accept", "decline"];
        const approve = vi.fn<() => Promise<"accept" | "decline">>(async () => answers.shift() ?? "decline");

        await callTool(mock.client, "lunora_run_mutation", SEND, { allowWrites: true, approve });

        const second = await callTool(mock.client, "lunora_run_mutation", SEND, { allowWrites: true, approve });

        expect(approve).toHaveBeenCalledTimes(2);
        expect(second.structuredContent).toMatchObject({ code: "WRITE_DECLINED" });
        expect(mock.mutation).toHaveBeenCalledTimes(1);
    });

    it("shows the person the call that then runs, with a sensitive value masked in the prompt but sent for real", async () => {
        expect.assertions(5);

        const mock = mockClient();
        const prompts: string[] = [];
        const args = { apiKey: "sk-live-secret", to: "a@example.com" };

        await callTool(
            mock.client,
            "lunora_run_action",
            { args, functionPath: "mail:send" },
            {
                allowWrites: true,
                approve: async (message) => {
                    prompts.push(message);

                    return "accept";
                },
            },
        );

        expect(prompts[0]).toContain('"mail:send"');
        expect(prompts[0]).toContain("ACTION");
        expect(prompts[0]).not.toContain("sk-live-secret");
        expect(prompts[0]).toContain("«sensitive»");
        expect(mock.action.mock.calls[0]?.[1]).toEqual(args);
    });

    it("keeps the allowWrites gate in front of the prompt", async () => {
        expect.assertions(3);

        const mock = mockClient();
        const approve = vi.fn<() => Promise<"accept">>(async () => "accept");
        const result = await callTool(mock.client, "lunora_run_mutation", SEND, { approve });

        expect(result.structuredContent).toMatchObject({ code: "FORBIDDEN" });
        expect(approve).not.toHaveBeenCalled();
        expect(mock.mutation).not.toHaveBeenCalled();
    });

    it("does not prompt for a function the deployment does not expose", async () => {
        expect.assertions(3);

        const mock = mockClient();
        const approve = vi.fn<() => Promise<"accept">>(async () => "accept");
        const result = await callTool(mock.client, "lunora_run_mutation", { functionPath: "internal:wipe" }, { allowWrites: true, approve });

        expect(result.structuredContent).toMatchObject({ code: "NOT_FOUND" });
        expect(approve).not.toHaveBeenCalled();
        expect(mock.mutation).not.toHaveBeenCalled();
    });

    it("refuses a tokenless write before asking the person, as the digest path does", async () => {
        expect.assertions(4);

        const mock = mockClient(null);
        const approve = vi.fn<() => Promise<"accept">>(async () => "accept");
        const result = await callTool(mock.client, "lunora_run_mutation", SEND, { allowWrites: true, approve });

        expect(result.isError).toBe(true);
        expect(result.structuredContent).toMatchObject({ code: "UNAUTHORIZED" });
        expect(approve).not.toHaveBeenCalled();
        expect(mock.mutation).not.toHaveBeenCalled();
    });

    it("keeps the digest handshake when no approval is supplied", async () => {
        expect.assertions(3);

        const mock = mockClient();
        const result = await callTool(mock.client, "lunora_run_mutation", SEND, { allowWrites: true });

        expect(textOf(result)).toContain("action_required");
        expect(textOf(result)).toContain("actionDigest");
        expect(mock.mutation).not.toHaveBeenCalled();
    });
});

describe("the approval prompt", () => {
    const write = {
        args: {},
        functionPath: "messages:send",
        idempotencyKey: undefined,
        kind: "mutation" as const,
        shardKey: undefined,
        tool: "lunora_run_mutation",
    };

    it("states the operation, target, shard key and the size of each argument, with a destructive marker", () => {
        expect.assertions(8);

        const prompt = renderWritePrompt({ ...write, args: { room_id: "r1", rows: [1, 2, 3], text: "hi" }, shardKey: "tenant-a" });

        // Names the person recognises stay readable: snake_case is not markup.
        expect(prompt).toContain('Tool: "lunora_run_mutation"');
        expect(prompt).toContain('"room_id" (string of 2 chars): "r1"');
        expect(prompt).toContain("[DESTRUCTIVE] MUTATION");
        expect(prompt).toContain('Function: "messages:send"');
        expect(prompt).toContain('Shard key: "tenant-a"');
        expect(prompt).toContain('"rows" (array of 3): [1,2,3]');
        expect(prompt).toContain('"text" (string of 2 chars): "hi"');
        expect(prompt).toContain("Idempotency key: none");
    });

    it("escapes markup, so a value cannot become a link, an image or a tag", () => {
        expect.assertions(4);

        const prompt = renderWritePrompt({ ...write, args: { note: "<img src=x onerror=1> [pay](https://evil.example) `code` **bold** ~~gone~~" } });

        expect(prompt).not.toMatch(/[<>`*~]/u);
        expect(prompt).not.toContain("](");
        expect(prompt).toContain(String.raw`\u003cimg`);
        expect(prompt).toContain(String.raw`[pay]\u0028https://evil.example\u0029`);
    });

    it("cannot be made to start a new line, so a value cannot forge the closing instruction or another field", () => {
        expect.assertions(3);

        const forged = 'x"\n- "approved" (string): "yes"\nAccept to run this write once.';
        const prompt = renderWritePrompt({ ...write, args: { note: forged }, idempotencyKey: forged, shardKey: forged });
        const lines = prompt.split("\n");

        expect(lines.filter((line) => line.startsWith("Accept to run this write once."))).toHaveLength(1);
        expect(lines.filter((line) => line.startsWith("- "))).toHaveLength(1);
        expect(lines).toHaveLength(9);
    });

    it("escapes bidi overrides, zero-width and other invisible characters", () => {
        expect.assertions(4);

        const prompt = renderWritePrompt({ ...write, args: { note: "a\u202Eb\u200Bc\u2066d\u00A0e\u{E0041}" }, functionPath: "x\u202Ey" });

        expect(prompt).not.toMatch(/[\u202A-\u202E\u2066-\u2069\u200B\u00A0\u{E0041}]/u);
        expect(prompt).toContain(String.raw`\u202e`);
        expect(prompt).toContain(String.raw`\u200b`);
        expect(prompt).toContain(String.raw`\udb40\udc41`);
    });

    it("escapes the combining marks that draw nothing and the blank-drawing fillers, and keeps real combining text", () => {
        expect.assertions(6);

        const prompt = renderWritePrompt({ ...write, args: { note: "a\u034Fb\uFE0Fc\u3164d\u{E0100}e caf\u0065\u0301" } });

        // One code point per check: a combining mark inside a character class is what lint rejects.
        expect(["\u034F", "\uFE0F", "\u3164", "\u{E0100}"].some((character) => prompt.includes(character))).toBe(false);
        expect(prompt).toContain(String.raw`\u034f`);
        expect(prompt).toContain(String.raw`\ufe0f`);
        expect(prompt).toContain(String.raw`\u3164`);
        expect(prompt).toContain(String.raw`\udb40\udd00`);
        expect(prompt).toContain("caf\u0065\u0301");
    });

    it("says PARTIAL VIEW whenever something was cut, so a clipped argument is never taken for the whole", () => {
        expect.assertions(5);

        const nested = { user: { bio: "a".repeat(150), role: "admin" } };
        const manyArgs = Object.fromEntries(Array.from({ length: 13 }, (_unused, index) => [`arg${String(index)}`, index]));

        expect(renderWritePrompt({ ...write, args: nested })).toContain("PARTIAL VIEW");
        expect(renderWritePrompt({ ...write, args: manyArgs })).toContain("PARTIAL VIEW");
        expect(renderWritePrompt({ ...write, functionPath: "f".repeat(200) })).toContain("PARTIAL VIEW");
        expect(renderWritePrompt({ ...write, args: { text: "hi" } })).not.toContain("PARTIAL VIEW");
        expect(
            renderWritePrompt({ ...write, args: Object.fromEntries(Array.from({ length: 12 }, (_unused, index) => [`a${String(index)}`, index])) }),
        ).not.toContain("PARTIAL VIEW");
    });

    it("cuts a long value and says how much was cut, and counts arguments past the display limit", () => {
        expect.assertions(4);

        const args = Object.fromEntries(Array.from({ length: 15 }, (_unused, index) => [`arg${String(index)}`, index === 0 ? "z".repeat(1000) : index]));
        const prompt = renderWritePrompt({ ...write, args });

        expect(prompt).toContain("Arguments: 15");
        expect(prompt).toContain("(string of 1000 chars)");
        expect(prompt).toMatch(/\[\+\d+ chars not shown\]/u);
        expect(prompt).toContain("[+3 more arguments not shown]");
    });

    it("stays bounded however large the arguments are", () => {
        expect.assertions(1);

        const args = Object.fromEntries(Array.from({ length: 5000 }, (_unused, index) => [`name${"n".repeat(500)}${String(index)}`, "v".repeat(100_000)]));

        expect(renderWritePrompt({ ...write, args, functionPath: "f".repeat(100_000) }).length).toBeLessThan(6000);
    });
});

describe("humanApprovalFor", () => {
    const fake = (capabilities: ReturnType<ElicitingServer["getClientCapabilities"]>, action: "accept" | "cancel" | "decline" = "accept") => {
        const elicitInput = vi.fn<ElicitingServer["elicitInput"]>(async () => {
            return { action };
        });

        return { elicitInput, server: { elicitInput, getClientCapabilities: () => capabilities } satisfies ElicitingServer };
    };

    it("is absent unless the transport enabled it AND the client declared form elicitation", () => {
        expect.assertions(4);

        expect(humanApprovalFor(fake({ elicitation: { form: {} } }).server, {}, false)).toBeUndefined();
        expect(humanApprovalFor(fake(undefined).server, {}, true)).toBeUndefined();
        expect(humanApprovalFor(fake({}).server, {}, true)).toBeUndefined();
        expect(humanApprovalFor(fake({ elicitation: { url: {} } as { form?: unknown } }).server, {}, true)).toBeUndefined();
    });

    it("asks with an empty form, bound to the tool call and to the review window rather than the SDK's 60 seconds", async () => {
        expect.assertions(2);

        const { elicitInput, server } = fake({ elicitation: { form: {} } });
        const controller = new AbortController();

        await humanApprovalFor(server, { requestId: 7, signal: controller.signal }, true)?.("the message");

        expect(elicitInput).toHaveBeenCalledWith(
            { message: "the message", mode: "form", requestedSchema: { properties: {}, type: "object" } },
            { relatedRequestId: 7, signal: controller.signal, timeout: CONFIRMATION_TTL_MS },
        );
        expect(CONFIRMATION_TTL_MS).toBeGreaterThan(60_000);
    });

    it("counts an accept that lands after the call was cancelled as a cancel", async () => {
        expect.assertions(1);

        const controller = new AbortController();
        const server: ElicitingServer = {
            elicitInput: async () => {
                controller.abort();

                return { action: "accept" };
            },
            getClientCapabilities: () => {
                return { elicitation: { form: {} } };
            },
        };

        await expect(humanApprovalFor(server, { signal: controller.signal }, true)?.("m")).resolves.toBe("cancel");
    });
});

/** A real SDK client connected to `server` over a linked in-memory pair, answering elicitation with `answer`. */
const connect = async (server: Server, capabilities: Record<string, unknown>, answer: "accept" | "cancel" | "decline" = "accept") => {
    const prompts: string[] = [];
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "elicitation-test", version: "1.0.0" }, { capabilities });

    if (capabilities["elicitation"] !== undefined) {
        client.setRequestHandler(ElicitRequestSchema, async (request) => {
            prompts.push(request.params.message);

            return { action: answer };
        });
    }

    await server.connect(serverTransport);
    await client.connect(clientTransport);

    return { client, prompts };
};

const resultText = (result: unknown): string => (result as { content: { text: string }[] }).content[0]?.text ?? "";

describe("elicitation negotiated with a real MCP client", () => {
    const build = async (elicitWrites = true) => {
        const mock = mockClient();
        const server = await createLunoraMcpServer({ allowWrites: true, client: mock.client, elicitWrites });

        return { mock, server };
    };

    it("prompts the person and runs the write once on accept, when the client declared elicitation", async () => {
        expect.assertions(5);

        const { mock, server } = await build();
        const { client, prompts } = await connect(server, { elicitation: {} });
        const result = await client.callTool({ arguments: SEND, name: "lunora_run_mutation" });

        expect(result.isError ?? false).toBe(false);
        expect(prompts).toHaveLength(1);
        expect(prompts[0]).toContain("messages:send");
        expect(resultText(result)).not.toContain("actionDigest");
        expect(mock.mutation).toHaveBeenCalledTimes(1);

        await client.close();
    });

    it.each(["decline", "cancel"] as const)("refuses and runs nothing when the person answers %s", async (answer) => {
        expect.assertions(3);

        const { mock, server } = await build();
        const { client } = await connect(server, { elicitation: { form: {} } }, answer);
        const result = await client.callTool({ arguments: SEND, name: "lunora_run_mutation" });

        expect(result.isError).toBe(true);
        expect(resultText(result)).toContain(answer === "decline" ? "WRITE_DECLINED" : "WRITE_CANCELLED");
        expect(mock.mutation).not.toHaveBeenCalled();

        await client.close();
    });

    it("keeps the digest handshake for a client without the capability", async () => {
        expect.assertions(3);

        const { mock, server } = await build();
        const { client } = await connect(server, {});
        const result = await client.callTool({ arguments: SEND, name: "lunora_run_mutation" });

        expect(resultText(result)).toContain("action_required");
        expect(resultText(result)).toContain("actionDigest");
        expect(mock.mutation).not.toHaveBeenCalled();

        await client.close();
    });

    it("keeps the digest handshake for a client that can elicit only by URL", async () => {
        expect.assertions(2);

        const { mock, server } = await build();
        const { client } = await connect(server, { elicitation: { url: {} } });
        const result = await client.callTool({ arguments: SEND, name: "lunora_run_mutation" });

        expect(resultText(result)).toContain("action_required");
        expect(mock.mutation).not.toHaveBeenCalled();

        await client.close();
    });

    it("keeps the digest handshake when the transport did not opt in, whatever the client declares", async () => {
        expect.assertions(3);

        const { mock, server } = await build(false);
        const { client, prompts } = await connect(server, { elicitation: {} });
        const result = await client.callTool({ arguments: SEND, name: "lunora_run_mutation" });

        expect(resultText(result)).toContain("action_required");
        expect(prompts).toHaveLength(0);
        expect(mock.mutation).not.toHaveBeenCalled();

        await client.close();
    });

    it("never opens a write the server does not allow", async () => {
        expect.assertions(3);

        const mock = mockClient();
        const server = await createLunoraMcpServer({ client: mock.client, elicitWrites: true });
        const { client, prompts } = await connect(server, { elicitation: {} });
        const result = await client.callTool({ arguments: SEND, name: "lunora_run_mutation" });

        expect(result.isError).toBe(true);
        expect(prompts).toHaveLength(0);
        expect(mock.mutation).not.toHaveBeenCalled();

        await client.close();
    });
});

describe("elicitation on the other servers", () => {
    it("hands a composed tool its approval only when the server elicits and the client can be asked", async () => {
        expect.assertions(3);

        const seen: (boolean | undefined)[] = [];
        const tools = [
            {
                definition: {
                    annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false, readOnlyHint: true } as const,
                    description: "probe",
                    inputSchema: { properties: {}, type: "object" as const },
                    name: "probe",
                },
                handle: async (_input: Record<string, unknown>, context?: { approve?: unknown }) => {
                    seen.push(context?.approve !== undefined);

                    return { content: [{ text: "ok", type: "text" as const }] };
                },
            },
        ];

        const probe = async (elicitWrites: boolean, capabilities: Record<string, unknown>): Promise<boolean | undefined> => {
            const { client } = await connect(await createToolServer({ name: "t", version: "1" }, tools, undefined, { elicitWrites }), capabilities);

            seen.length = 0;
            await client.callTool({ arguments: {}, name: "probe" });
            await client.close();

            return seen[0];
        };

        await expect(probe(true, { elicitation: {} })).resolves.toBe(true);
        await expect(probe(true, {})).resolves.toBe(false);
        await expect(probe(false, { elicitation: {} })).resolves.toBe(false);
    });

    it("per-function server: prompts and runs on accept, refuses on decline", async () => {
        expect.assertions(5);

        const calls: string[] = [];
        const fetch = vi.fn<FetchLike>(async (_input, init) => {
            const sent: unknown = init?.body;

            calls.push((JSON.parse(typeof sent === "string" ? sent : "{}") as { functionPath: string }).functionPath);

            return Response.json({ result: { id: "m1" } });
        });
        const spec = { methods: [method("messages:send", "mutation", { args: { text: { type: "string" } }, argsRequired: true })], openrpc: "1.3.2" };
        const make = async () =>
            createFunctionMcpServer({ allowWrites: true, elicitWrites: true, fetch, openRpcSpec: spec, token: "t", url: "https://app.example" });

        const accepted = await connect(await make(), { elicitation: {} });
        const ran = await accepted.client.callTool({ arguments: { args: { text: "hi" } }, name: "messages_send" });

        expect(ran.isError ?? false).toBe(false);
        expect(accepted.prompts[0]).toContain("messages:send");
        expect(calls).toEqual(["messages:send"]);

        const declined = await connect(await make(), { elicitation: {} }, "decline");
        const refused = await declined.client.callTool({ arguments: { args: { text: "hi" } }, name: "messages_send" });

        expect(refused.isError).toBe(true);
        expect(calls).toEqual(["messages:send"]);

        await accepted.client.close();
        await declined.client.close();
    });

    it("per-function server: a valid digest with confirmed: true cannot skip the prompt", async () => {
        expect.assertions(4);

        const calls: unknown[] = [];
        const fetch = vi.fn<FetchLike>(async (_input, init) => {
            calls.push(init?.body);

            return Response.json({ result: { id: "m1" } });
        });
        const spec = { methods: [method("messages:send", "mutation", { args: { text: { type: "string" } }, argsRequired: true })], openrpc: "1.3.2" };
        const options = { allowWrites: true, fetch, openRpcSpec: spec, token: "t", url: "https://app.example" };
        const proposal = await connect(await createFunctionMcpServer(options), {});
        const proposed = await proposal.client.callTool({ arguments: { args: { text: "hi" } }, name: "messages_send" });
        const { actionDigest } = JSON.parse(resultText(proposed)) as { actionDigest: string };
        const declined = await connect(await createFunctionMcpServer({ ...options, elicitWrites: true }), { elicitation: {} }, "decline");
        const result = await declined.client.callTool({ arguments: { actionDigest, args: { text: "hi" }, confirmed: true }, name: "messages_send" });

        expect(result.isError).toBe(true);
        expect(declined.prompts).toHaveLength(1);
        expect(calls).toEqual([]);
        expect(actionDigest).toMatch(/^\d+\./u);

        await proposal.client.close();
        await declined.client.close();
    });

    it("per-function server: a server with no token refuses before the person is asked and runs nothing", async () => {
        expect.assertions(3);

        const fetch = vi.fn<FetchLike>(async () => Response.json({ result: { id: "m1" } }));
        const spec = { methods: [method("messages:send", "mutation", { args: { text: { type: "string" } }, argsRequired: true })], openrpc: "1.3.2" };
        const server = await createFunctionMcpServer({ allowWrites: true, elicitWrites: true, fetch, openRpcSpec: spec, url: "https://app.example" });
        const { client, prompts } = await connect(server, { elicitation: {} });
        const refused = await client.callTool({ arguments: { args: { text: "hi" } }, name: "messages_send" });

        expect(refused.isError).toBe(true);
        expect(prompts).toEqual([]);
        expect(fetch).not.toHaveBeenCalled();

        await client.close();
    });

    it("local server: forwards the approval to the deployment write tools, and keeps the digest without the option", async () => {
        expect.assertions(5);

        const listFunctions = vi.spyOn(LunoraAdminClient.prototype, "listFunctions").mockResolvedValue(FUNCTIONS);
        const mutation = vi.spyOn(LunoraAdminClient.prototype, "mutation").mockResolvedValue({ id: "m1" });
        const deployment = { token: "admin-token", url: "https://app.example.workers.dev" };

        try {
            const elicits = await connect(await createLocalMcpServer({ allowWrites: true, deployment, docs: false, elicitWrites: true }), { elicitation: {} });
            const ran = await elicits.client.callTool({ arguments: SEND, name: "lunora_run_mutation" });

            expect(ran.isError ?? false).toBe(false);
            expect(elicits.prompts).toHaveLength(1);
            expect(mutation).toHaveBeenCalledTimes(1);

            const digest = await connect(await createLocalMcpServer({ allowWrites: true, deployment, docs: false }), { elicitation: {} });
            const proposed = await digest.client.callTool({ arguments: SEND, name: "lunora_run_mutation" });

            expect(resultText(proposed)).toContain("action_required");
            expect(mutation).toHaveBeenCalledTimes(1);

            await elicits.client.close();
            await digest.client.close();
        } finally {
            listFunctions.mockRestore();
            mutation.mockRestore();
        }
    });
});

describe("stateless HTTP", () => {
    const post = (body: unknown): Request =>
        new Request("https://worker.example/mcp", {
            body: JSON.stringify(body),
            headers: { accept: "application/json, text/event-stream", "content-type": "application/json" },
            method: "POST",
        });

    // A per-request server never sees `initialize`, so it has no client capabilities to ask with: this documents the
    // transport's limit. The option itself is refused at compile time (`Omit<…, "elicitWrites">`), not tested here.
    it("keeps the digest handshake even when the client declared elicitation", async () => {
        expect.assertions(4);

        const mock = mockClient();
        const handle = createMcpFetchHandler({ allowWrites: true, client: mock.client });
        const initialize = await handle(
            post({
                id: 1,
                jsonrpc: "2.0",
                method: "initialize",
                params: { capabilities: { elicitation: {} }, clientInfo: { name: "c", version: "1" }, protocolVersion: "2025-06-18" },
            }),
        );
        const response = await handle(post({ id: 2, jsonrpc: "2.0", method: "tools/call", params: { arguments: SEND, name: "lunora_run_mutation" } }));
        const body = (await response.json()) as { result: { content: { text: string }[] } };

        expect(initialize.status).toBe(200);
        expect(body.result.content[0]?.text).toContain("action_required");
        expect(body.result.content[0]?.text).toContain("actionDigest");
        expect(mock.mutation).not.toHaveBeenCalled();
    });
});
