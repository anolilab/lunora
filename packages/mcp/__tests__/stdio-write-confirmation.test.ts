import type { FunctionDescriptor } from "@lunora/client";
import { LunoraAdminClient } from "@lunora/client/admin";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ElicitRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { connectFunctionStdio, connectLocalStdio } from "../src";
import connectStdio from "../src/stdio";
import method from "./_helpers/openrpc";

/**
 * What the stdio entry points do when they are given no word about confirmation: ask the person whenever the client
 * can be asked, and take the digest handshake only when the caller says so (`elicitWrites: false`, which is what
 * the digest-writes environment switch and flag pass). The transport is the one thing replaced: a linked in-memory
 * pair stands in for the process's stdin and stdout.
 */
const held = vi.hoisted((): { transport: unknown } => {
    return { transport: undefined };
});

vi.mock(import("@modelcontextprotocol/sdk/server/stdio.js"), () => {
    return {
        // `new` on a function that returns an object yields that object: the linked end the test connects its client to.
        // eslint-disable-next-line prefer-arrow-callback -- the code under test calls this with `new`, which an arrow function cannot take
        StdioServerTransport: vi.fn<() => unknown>(function mockStdio() {
            return held.transport;
        }) as never,
    };
});

const FUNCTIONS: FunctionDescriptor[] = [{ args: [{ kind: "string", name: "text", optional: false }], kind: "mutation", path: "messages:send" }];
const SEND = { args: { text: "hello" }, functionPath: "messages:send" };

/** A client that declares form elicitation and records what it was asked. */
const connectedClient = async (serverEnd: unknown, clientEnd: InMemoryTransport) => {
    const prompts: string[] = [];
    const client = new Client({ name: "stdio-test", version: "1.0.0" }, { capabilities: { elicitation: {} } });

    client.setRequestHandler(ElicitRequestSchema, async (request) => {
        prompts.push(request.params.message);

        return { action: "accept" };
    });
    held.transport = serverEnd;

    return { client, connect: async () => client.connect(clientEnd), prompts };
};

const text = (result: unknown): string => (result as { content: { text: string }[] }).content[0]?.text ?? "";

describe("the stdio entry points' write confirmation", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe.each([
        ["no word about it", false],
        ["elicitWrites: false", true],
    ] as const)("given %s", (_label, digestOnly) => {
        it("connectStdio asks the person by default and keeps the digest when told to", async () => {
            expect.assertions(3);

            const mutation = vi.fn<(...call: unknown[]) => Promise<{ id: string }>>(async () => {
                return { id: "m1" };
            });
            const adminClient = {
                getAuthToken: () => "admin-token",
                listFunctions: async () => FUNCTIONS,
                mutation,
                url: "https://app.example.workers.dev",
            } as unknown as LunoraAdminClient;
            const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
            const { client, connect, prompts } = await connectedClient(serverEnd, clientEnd);

            await connectStdio({ allowWrites: true, client: adminClient, ...(digestOnly ? { elicitWrites: false } : {}) });
            await connect();

            const result = await client.callTool({ arguments: SEND, name: "lunora_run_mutation" });

            expect(prompts).toHaveLength(digestOnly ? 0 : 1);
            expect(text(result).includes("actionDigest")).toBe(digestOnly);
            expect(mutation).toHaveBeenCalledTimes(digestOnly ? 0 : 1);

            await client.close();
        });

        it("connectFunctionStdio asks the person by default and keeps the digest when told to", async () => {
            expect.assertions(3);

            const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ result: { id: "m1" } }));
            const spec = { methods: [method("messages:send", "mutation", { args: { text: { type: "string" } }, argsRequired: true })], openrpc: "1.3.2" };
            const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
            const { client, connect, prompts } = await connectedClient(serverEnd, clientEnd);

            await connectFunctionStdio({
                allowWrites: true,
                fetch,
                openRpcSpec: spec,
                token: "t",
                url: "https://app.example",
                ...(digestOnly ? { elicitWrites: false } : {}),
            });
            await connect();

            const result = await client.callTool({ arguments: { args: { text: "hi" } }, name: "messages_send" });

            expect(prompts).toHaveLength(digestOnly ? 0 : 1);
            expect(text(result).includes("actionDigest")).toBe(digestOnly);
            expect(fetch).toHaveBeenCalledTimes(digestOnly ? 0 : 1);

            await client.close();
        });

        it("connectLocalStdio asks the person by default and keeps the digest when told to", async () => {
            expect.assertions(3);

            const listFunctions = vi.spyOn(LunoraAdminClient.prototype, "listFunctions").mockResolvedValue(FUNCTIONS);
            const mutation = vi.spyOn(LunoraAdminClient.prototype, "mutation").mockResolvedValue({ id: "m1" });
            const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
            const { client, connect, prompts } = await connectedClient(serverEnd, clientEnd);

            try {
                await connectLocalStdio({
                    allowWrites: true,
                    deployment: { token: "admin-token", url: "https://app.example.workers.dev" },
                    docs: false,
                    ...(digestOnly ? { elicitWrites: false } : {}),
                });
                await connect();

                const result = await client.callTool({ arguments: SEND, name: "lunora_run_mutation" });

                expect(prompts).toHaveLength(digestOnly ? 0 : 1);
                expect(text(result).includes("actionDigest")).toBe(digestOnly);
                expect(mutation).toHaveBeenCalledTimes(digestOnly ? 0 : 1);
            } finally {
                listFunctions.mockRestore();
                mutation.mockRestore();
                await client.close();
            }
        });
    });
});
