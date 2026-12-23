import type { LunoraAdminClient } from "@lunora/client/admin";
import { LunoraError } from "@lunora/errors";
import { afterEach, describe, expect, it, vi } from "vitest";

import { decodeUserIdHeader } from "../../../shared/identity-header";
import { SCHEDULER_DISPATCH_PATH } from "../../../shared/scheduler-dispatch";
import { fakeDatabase } from "../../agent/__tests__/loop-harness";
import { agentComponent } from "../../agent/src/component";
import createAgentContext from "../../agent/src/create-agent-context";
import type { AgentRunInput } from "../../agent/src/types";
import type { McpAccessTokenClaims, McpAuthProtect } from "../src/authed-http";
import { createAuthedMcpFetchHandler } from "../src/authed-http";

type Handler = { handler: (context: unknown, args: never) => Promise<unknown> };

/**
 * The authed MCP handler over the real `@lunora/agent` handlers and the real
 * `ctx.agents` producer, on the agent test database. Stubbed: the OAuth gate (the
 * verified `sub` comes from a test header), the deployment (the admin client calls a
 * handler with `ctx.auth = {}`, what an admin bearer resolves to; a dispatch calls it as
 * the forwarded `x-lunora-userid`), and the workflow (its bootstrap appends the turn and
 * an answer, then idles the thread).
 */
const setup = () => {
    const { functions } = agentComponent() as unknown as { functions: Record<string, Handler> };
    const { database, rows } = fakeDatabase();
    const dispatched: { bearer: string | null; functionPath: string; path: string; userId: string | undefined }[] = [];
    let runs = 0;

    // A handler run directly; the bootstrap the workflow stub plays needs no `ctx.agents`.
    const invoke = async (name: string, auth: { userId?: string }, args: Record<string, unknown>, agents?: unknown): Promise<unknown> =>
        (functions[name] as Handler).handler({ agents, auth, db: database }, args as never);

    const workflow = {
        create: async ({ params }: { params: AgentRunInput }) => {
            runs += 1;
            await invoke("agentEnsureThread", {}, { agent: "support", key: params.threadKey, ...(params.owner === undefined ? {} : { owner: params.owner }) });
            await invoke("agentAppendMessage", {}, { content: params.input, messageKey: `r${String(runs)}:user`, role: "user", threadKey: params.threadKey });
            await invoke(
                "agentAppendMessage",
                {},
                { content: `ANSWER(${params.input})`, messageKey: `r${String(runs)}:assistant`, role: "assistant", threadKey: params.threadKey },
            );

            const thread = rows.get("agent_threads")?.find((row) => row["key"] === params.threadKey);

            if (thread) {
                thread["status"] = "idle";
            }

            return { id: `wf-${String(runs)}` };
        },
        get: async () => {
            throw new Error("unused");
        },
    };

    // The ctx a function runs under: its `ctx.agents` stamps the run owner from the same caller.
    const call = async (name: string, auth: { userId?: string }, args: Record<string, unknown>): Promise<unknown> =>
        invoke(
            name,
            auth,
            args,
            createAgentContext({ AGENT_SUPPORT: workflow }, [{ className: "AGENT_SUPPORT", exportName: "support", publicRun: true }], {
                userId: () => auth.userId,
            }),
        );

    vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string, init: RequestInit) => {
            const headers = new Headers(init.headers);
            const body = JSON.parse(init.body as string) as { args: Record<string, unknown>; functionPath: string };
            const userId = decodeUserIdHeader(headers.get("x-lunora-userid"));

            dispatched.push({ bearer: headers.get("authorization"), functionPath: body.functionPath, path: new URL(url).pathname, userId });

            try {
                const result = await call(body.functionPath.split(":")[1] as string, userId === undefined ? {} : { userId }, body.args);

                return Response.json({ result: result ?? null });
            } catch (error) {
                const code = error instanceof LunoraError ? error.code : "INTERNAL";

                return Response.json({ error: { code, message: (error as Error).message } }, { status: code === "FORBIDDEN" ? 403 : 500 });
            }
        }),
    );

    const client = {
        configuredFetch: undefined,
        getAuthToken: () => "admin-token",
        listFunctions: async () => [],
        mutation: async (reference: { __lunoraRef: string }, args: Record<string, unknown>) => call(reference.__lunoraRef.split(":")[1] as string, {}, args),
        query: async (reference: { __lunoraRef: string }, args: Record<string, unknown>) => call(reference.__lunoraRef.split(":")[1] as string, {}, args),
        url: "https://app.example",
    } as unknown as LunoraAdminClient;

    const protect: McpAuthProtect = (handler) => async (request) => {
        const sub = request.headers.get("x-test-sub");
        const claims: McpAccessTokenClaims = { scope: "lunora:read lunora:write", ...(sub === null ? {} : { sub }) };

        return await handler(request, claims);
    };

    const handle = createAuthedMcpFetchHandler({
        protect,
        // A `server` naming an agent user of its own: the handler must use the token's instead.
        server: () => {
            return {
                agentMaxWaitMs: 1,
                agentPollIntervalMs: 1,
                agents: [{ description: "Support", name: "support" }],
                agentUserId: "carol",
                allowAgents: true,
                client,
                token: "admin-token",
            };
        },
    });

    const tool = async (sub: string | undefined, name: string, args: Record<string, unknown>) => {
        const response = await handle(
            new Request("https://worker.example/mcp", {
                body: JSON.stringify({ id: 1, jsonrpc: "2.0", method: "tools/call", params: { arguments: args, name } }),
                headers: {
                    accept: "application/json, text/event-stream",
                    "content-type": "application/json",
                    ...(sub === undefined ? {} : { "x-test-sub": sub }),
                },
                method: "POST",
            }),
        );
        const payload = (await response.json()) as { result: { content: { text: string }[]; isError?: boolean; structuredContent?: { code?: string } } };
        const text = payload.result.content[0]?.text ?? "";

        return payload.result.isError === true ? { error: payload.result.structuredContent?.code } : (JSON.parse(text) as Record<string, unknown>);
    };

    const messagesOf = (threadKey: string): unknown[] =>
        (rows.get("agent_messages") ?? []).filter((row) => row["threadKey"] === threadKey).map((row) => row["content"]);

    return { call, dispatched, messagesOf, rows, tool };
};

describe("authed MCP agent tools run as the token's user", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("owns a thread alice starts by alice, so bob and an anonymous app client cannot read it", async () => {
        expect.assertions(6);

        const { call, dispatched, rows, tool } = setup();
        const started = await tool("alice", "agent_support", { prompt: "alice private question" });
        const threadKey = started["threadKey"] as string;

        expect(started).toMatchObject({ status: "idle", text: "ANSWER(alice private question)" });
        expect(rows.get("agent_threads")?.find((row) => row["key"] === threadKey)?.["owner"]).toBe("alice");
        expect(dispatched.every((entry) => entry.userId === "alice" && entry.bearer === "Bearer admin-token" && entry.path === SCHEDULER_DISPATCH_PATH)).toBe(
            true,
        );
        await expect(tool("bob", "lunora_agent_status", { threadKey })).resolves.toStrictEqual({ status: "running", threadKey });
        await expect(call("agentMessages", {}, { key: threadKey })).resolves.toStrictEqual([]);
        await expect(tool("alice", "lunora_agent_status", { threadKey })).resolves.toMatchObject({ text: "ANSWER(alice private question)" });
    });

    it("refuses bob continuing alice's thread, and appends nothing to it", async () => {
        expect.assertions(2);

        const { messagesOf, tool } = setup();
        const started = await tool("alice", "agent_support", { prompt: "alice task" });
        const threadKey = started["threadKey"] as string;

        await expect(tool("bob", "agent_support", { prompt: "bob injected turn", threadKey })).resolves.toStrictEqual({ error: "FORBIDDEN" });
        expect(messagesOf(threadKey)).toStrictEqual(["alice task", "ANSWER(alice task)"]);
    });

    it("gives a token with no subject no agent tools", async () => {
        expect.assertions(2);

        const { dispatched, rows, tool } = setup();

        await expect(tool(undefined, "agent_support", { prompt: "who am I?" })).resolves.toStrictEqual({ error: "FORBIDDEN" });
        expect({ dispatched: dispatched.length, threads: rows.get("agent_threads")?.length ?? 0 }).toStrictEqual({ dispatched: 0, threads: 0 });
    });

    it("keeps an app user's owned thread unreadable to another MCP user", async () => {
        expect.assertions(2);

        const { call, tool } = setup();

        await call("agentEnsureThread", {}, { agent: "support", key: "carol-thread", owner: "carol" });
        await call("agentAppendMessage", {}, { content: "carol secret", messageKey: "c1", role: "user", threadKey: "carol-thread" });

        await expect(tool("bob", "lunora_agent_status", { threadKey: "carol-thread" })).resolves.toStrictEqual({
            status: "running",
            threadKey: "carol-thread",
        });
        await expect(call("agentMessages", { userId: "carol" }, { key: "carol-thread" })).resolves.toHaveLength(1);
    });
});
