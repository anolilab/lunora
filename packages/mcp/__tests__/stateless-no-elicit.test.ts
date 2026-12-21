import type { FunctionDescriptor } from "@lunora/client";
import type { LunoraAdminClient } from "@lunora/client/admin";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createAuthedMcpFetchHandler } from "../src/authed-http";
import { createToolServer } from "../src/compose";
import { createFunctionMcpServer } from "../src/function-server";
import { serveStateless } from "../src/serve-stateless";
import { createLunoraMcpServer } from "../src/server";
import method from "./_helpers/openrpc";

/**
 * A stateless request has no session to ask, so a server built for one never elicits, however it was configured. The
 * rule lives where every stateless handler passes (`serveStateless`), so a server built with `elicitWrites: true` and
 * a client that declared form elicitation still takes the digest handshake there.
 */
const FUNCTIONS: FunctionDescriptor[] = [
    {
        args: [
            { kind: "string", name: "text", optional: false },
            { kind: "string", name: "roomId", optional: false },
        ],
        kind: "mutation",
        path: "messages:send",
    },
];

const SEND = { args: { roomId: "r1", text: "hello" }, functionPath: "messages:send" };

const post = (body: unknown): Request =>
    new Request("https://worker.example/mcp", {
        body: JSON.stringify(body),
        headers: { accept: "application/json, text/event-stream", "content-type": "application/json" },
        method: "POST",
    });

const call = (name: string, args: unknown): Request => post({ id: 1, jsonrpc: "2.0", method: "tools/call", params: { arguments: args, name } });

/** Make `server` look like one whose client declared form elicitation, and watch whether it is asked. */
const declaringElicitation = (server: Server) => {
    vi.spyOn(server, "getClientCapabilities").mockReturnValue({ elicitation: { form: {} } });

    return vi.spyOn(server, "elicitInput").mockResolvedValue({ action: "accept" });
};

const textOf = async (response: Response): Promise<string> =>
    ((await response.json()) as { result: { content: { text: string }[] } }).result.content[0]?.text ?? "";

describe("a stateless transport never elicits", () => {
    // The prototype spies below are shared by every server the file builds; leaving them in place would colour the next test.
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("on the tool server built by createLunoraMcpServer", async () => {
        expect.assertions(3);

        const mutation = vi.fn<(...call: unknown[]) => Promise<{ id: string }>>(async () => {
            return { id: "m1" };
        });
        const client = {
            getAuthToken: () => "admin-token",
            listFunctions: async () => FUNCTIONS,
            mutation,
            url: "https://app.example.workers.dev",
        } as unknown as LunoraAdminClient;
        const server = await createLunoraMcpServer({ allowWrites: true, client, elicitWrites: true });
        const elicit = declaringElicitation(server);
        const text = await textOf(await serveStateless(server, call("lunora_run_mutation", SEND)));

        expect(elicit).not.toHaveBeenCalled();
        expect(text).toContain("actionDigest");
        expect(mutation).not.toHaveBeenCalled();
    });

    it("on a composed tool server", async () => {
        expect.assertions(2);

        const handle = vi.fn<(args: unknown, context?: { approve?: unknown }) => Promise<{ content: { text: string; type: "text" }[] }>>(async () => {
            return { content: [{ text: "done", type: "text" }] };
        });
        const server = await createToolServer(
            { name: "t", version: "1" },
            [{ definition: { description: "d", inputSchema: { properties: {}, type: "object" }, name: "write" }, handle } as never],
            undefined,
            { elicitWrites: true },
        );
        const elicit = declaringElicitation(server);

        await serveStateless(server, call("write", {}));

        expect(elicit).not.toHaveBeenCalled();
        expect(handle.mock.calls[0]?.[1]).toBeUndefined();
    });

    it("on a function server", async () => {
        expect.assertions(2);

        const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ result: { id: "m1" } }));
        const spec = { methods: [method("messages:send", "mutation", { args: { text: { type: "string" } }, argsRequired: true })], openrpc: "1.3.2" };
        const server = await createFunctionMcpServer({
            allowWrites: true,
            elicitWrites: true,
            fetch,
            openRpcSpec: spec,
            token: "t",
            url: "https://app.example",
        });
        const elicit = declaringElicitation(server);

        await serveStateless(server, call("messages_send", { args: { text: "hi" } }));

        expect(elicit).not.toHaveBeenCalled();
        expect(fetch).not.toHaveBeenCalled();
    });

    it("on the authed handler, even when a caller forces `elicitWrites` past the types", async () => {
        expect.assertions(3);

        const mutation = vi.fn<(...call: unknown[]) => Promise<{ id: string }>>(async () => {
            return { id: "m1" };
        });
        const client = {
            getAuthToken: () => "admin-token",
            listFunctions: async () => FUNCTIONS,
            mutation,
            url: "https://app.example.workers.dev",
        } as unknown as LunoraAdminClient;
        // Every server this handler builds claims to have a client that can be asked, so only the handler's own rule can stop it.
        const asked = vi.spyOn(Server.prototype, "elicitInput").mockResolvedValue({ action: "accept" });

        vi.spyOn(Server.prototype, "getClientCapabilities").mockReturnValue({ elicitation: { form: {} } });

        const handle = createAuthedMcpFetchHandler({
            protect: (handler) => async (request) => handler(request, { scope: "lunora:write", sub: "user_1" }),
            server: { allowWrites: true, client, elicitWrites: true } as never,
        });
        const text = await textOf(await handle(call("lunora_run_mutation", SEND)));

        expect(asked).not.toHaveBeenCalled();
        expect(text).toContain("actionDigest");
        expect(mutation).not.toHaveBeenCalled();
    });
});
