import type { LunoraAdminClient } from "@lunora/client/admin";
import { describe, expect, it, vi } from "vitest";

import { createToolServer } from "../src/compose";
import { createFunctionMcpServer } from "../src/function-server";
import { createPaidMcpServer } from "../src/paid";
import { serveStateless } from "../src/serve-stateless";
import { createLunoraMcpServer } from "../src/server";
import type { McpToolCall, OnToolCall } from "../src/tool-metrics";
import { recordToolCall } from "../src/tool-metrics";
import { errorResult, ok } from "../src/tool-result";
import method from "./_helpers/openrpc";

const annotations = { openWorldHint: false, readOnlyHint: true } as const;
const inputSchema = { properties: {}, type: "object" } as const;

const callRequest = (name: string): Request =>
    new Request("https://worker.example/mcp", {
        body: JSON.stringify({ id: 1, jsonrpc: "2.0", method: "tools/call", params: { arguments: {}, name } }),
        headers: { accept: "application/json, text/event-stream", "content-type": "application/json" },
        method: "POST",
    });

/** The JSON-RPC result of a response, whether the transport answered with JSON or with one event. */
const resultOf = async (response: Response): Promise<unknown> => {
    const text = await response.text();
    const json = text.startsWith("{") ? text : (/^data: (.+)$/mu.exec(text)?.[1] ?? "null");

    return (JSON.parse(json) as { result?: unknown }).result;
};

const tools = [
    { definition: { annotations, description: "answers", inputSchema, name: "answers" }, handle: async () => ok("fine") },
    { definition: { annotations, description: "refuses", inputSchema, name: "refuses" }, handle: async () => errorResult("FORBIDDEN", "no") },
    {
        definition: { annotations, description: "throws", inputSchema, name: "throws" },
        handle: async () => {
            throw new Error("boom");
        },
    },
];

const callComposed = async (name: string, onToolCall: OnToolCall): Promise<unknown> => {
    const server = await createToolServer({ name: "test", version: "1.0.0" }, tools, undefined, { onToolCall });

    return resultOf(await serveStateless(server, callRequest(name)));
};

describe("onToolCall", () => {
    it.each([
        ["answers", "answers", true],
        ["refuses", "refuses", false],
        ["throws", "throws", false],
        ["person@example.com", "unknown", false],
    ])("reports a call of %s as %s, ok %s", async (requested, tool, succeeded) => {
        expect.assertions(2);

        const calls: McpToolCall[] = [];

        await callComposed(requested, (call) => {
            calls.push(call);
        });

        expect(calls).toStrictEqual([{ durationMs: expect.any(Number) as number, ok: succeeded, tool }]);
        expect(calls[0]?.durationMs).toBeGreaterThanOrEqual(0);
    });

    it("answers as usual when the callback throws, rejects or never settles", async () => {
        expect.assertions(3);

        const expected = { content: [{ text: '"fine"', type: "text" }] };

        await expect(
            callComposed("answers", () => {
                throw new Error("sink down");
            }),
        ).resolves.toStrictEqual(expected);
        await expect(
            callComposed("answers", async () => {
                throw new Error("sink down");
            }),
        ).resolves.toStrictEqual(expected);
        await expect(callComposed("answers", async () => new Promise<void>(() => {}))).resolves.toStrictEqual(expected);
    });

    it("never reports a negative time when the clock steps back during a call", async () => {
        expect.assertions(1);

        const report = vi.fn<OnToolCall>();
        const server = await createToolServer({ name: "test", version: "1.0.0" }, tools, undefined, { onToolCall: report });
        let now = 1_000_000;
        // Each read of the clock is earlier than the one before.
        const clock = vi.spyOn(Date, "now").mockImplementation(() => {
            now -= 1000;

            return now;
        });

        await serveStateless(server, callRequest("answers"));
        clock.mockRestore();

        expect(report).toHaveBeenCalledWith({ durationMs: 0, ok: true, tool: "answers" });
    });

    it("is told by the function server, which names a closed write and no made-up tool", async () => {
        expect.assertions(1);

        const calls: [string, boolean][] = [];
        const serve = async (name: string): Promise<void> => {
            const server = await createFunctionMcpServer({
                fetch: async () => Response.json({ result: { total: 7 } }),
                onToolCall: ({ ok: succeeded, tool }) => {
                    calls.push([tool, succeeded]);
                },
                openRpcSpec: { methods: [method("counter:get", "query"), method("messages:send", "mutation")], openrpc: "1.3.2" },
                url: "https://app.example.workers.dev",
            });

            await resultOf(await serveStateless(server, callRequest(name)));
        };

        await serve("counter_get");
        await serve("messages_send");
        await serve("made_up");

        expect(calls).toStrictEqual([
            ["counter_get", true],
            ["messages_send", false],
            ["unknown", false],
        ]);
    });

    it("is told by the paid server", async () => {
        expect.assertions(1);

        const calls: [string, boolean][] = [];
        const paid = createPaidMcpServer({
            charge: {
                facilitator: { url: "https://facilitator.example/x402" },
                network: "base",
                recipient: { evm: "0x1111111111111111111111111111111111111111" },
            },
            onToolCall: ({ ok: succeeded, tool }) => {
                calls.push([tool, succeeded]);
            },
        });

        paid.tool({ annotations, description: "free", inputSchema, name: "free" }, async () => ok("fine"));

        await resultOf(await paid.fetchHandler(callRequest("free")));
        await resultOf(await paid.fetchHandler(callRequest("missing")));

        expect(calls).toStrictEqual([
            ["free", true],
            ["unknown", false],
        ]);
    });

    it("is told by the deployment server, which knows only the tools it advertises", async () => {
        expect.assertions(1);

        const calls: [string, boolean][] = [];
        const client = { listFunctions: async () => [], listTables: async () => [] } as unknown as LunoraAdminClient;
        const serve = async (name: string): Promise<void> => {
            const server = await createLunoraMcpServer({
                client,
                onToolCall: ({ ok: succeeded, tool }) => {
                    calls.push([tool, succeeded]);
                },
            });

            await resultOf(await serveStateless(server, callRequest(name)));
        };

        await serve("lunora_list_functions");
        await serve("lunora_run_mutation");

        expect(calls).toStrictEqual([
            ["lunora_list_functions", true],
            ["unknown", false],
        ]);
    });
});

describe(recordToolCall, () => {
    it("records the time in seconds, and an error type only on a failed call", () => {
        expect.assertions(1);

        const record = vi.fn<(name: string, value: number, attributes?: Record<string, string>) => void>();

        recordToolCall({ record }, { durationMs: 250, ok: true, tool: "answers" });
        recordToolCall({ record }, { durationMs: 1500, ok: false, tool: "refuses" });

        expect(record.mock.calls).toStrictEqual([
            ["mcp.server.operation.duration", 0.25, { "gen_ai.tool.name": "answers", "mcp.method.name": "tools/call" }],
            ["mcp.server.operation.duration", 1.5, { "error.type": "_OTHER", "gen_ai.tool.name": "refuses", "mcp.method.name": "tools/call" }],
        ]);
    });
});
