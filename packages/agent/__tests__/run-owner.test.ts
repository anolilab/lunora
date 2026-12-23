import { jsonSchema } from "ai";
import { afterEach, describe, expect, it, vi } from "vitest";

import { runAgentLoop } from "../src/agent-loop";
import { agentComponent } from "../src/component";
import createAgentContext from "../src/create-agent-context";
import { defineAgent } from "../src/define-agent";
import { functionTool } from "../src/function-tool";
import { DEFAULT_AGENT_FUNCTION_PATHS } from "../src/paths";
import resolveAgentRun from "../src/resolve-run";
import type { AgentRunFunction, AgentRunInput } from "../src/types";
import { DurableStepJournal, fakeDatabase, finalTurn, loopDefaults, memoryRuntime, scriptedGenerate, toolTurn } from "./loop-harness";

const ANOTHER_OWNER = /another owner/u;

const DISPATCH_ENV = { LUNORA_ADMIN_TOKEN: "admin-token", LUNORA_ORIGIN_URL: "https://app.example/" };

/**
 * The params a run gets when an app mutation, running for `caller`, hands its args
 * (possibly a client's, verbatim) to `ctx.agents.support.run`.
 */
const startAs = async (caller: string | undefined, forwarded: Record<string, unknown>, options?: { owner?: string }): Promise<AgentRunInput> => {
    const created: AgentRunInput[] = [];
    const binding = {
        create: async (createOptions: { params: AgentRunInput }) => {
            created.push(createOptions.params);

            return { id: "wf-1" };
        },
        get: async () => {
            throw new Error("unused");
        },
    };
    const agents = createAgentContext({ SupportAgentWorkflow: binding }, [{ className: "SupportAgentWorkflow", exportName: "support" }], {
        shardKey: "org-a",
        userId: () => caller,
    });

    await agents.support?.run(forwarded as unknown as AgentRunInput, options);

    return created[0] as AgentRunInput;
};

/**
 * Run the real loop with the dispatcher the compiled workflow builds from the run's
 * owner, over a thread `victim` already owns. The dispatcher's POSTs reach the real
 * `agentEnsureThread` owner gate; one tool call is scripted.
 */
const runOnVictimThread = async (params: AgentRunInput) => {
    const { functions } = agentComponent();
    const { database } = fakeDatabase();
    const runtime = memoryRuntime();
    const dispatched: { functionPath: string; userId: string | undefined }[] = [];

    await functions.agentEnsureThread.handler({ auth: {}, db: database }, { agent: "support", key: "victim-thread", owner: "victim" } as never);
    runtime.threads.set("victim-thread", { agent: "support", key: "victim-thread", messageCount: 0, status: "idle" });

    vi.stubGlobal(
        "fetch",
        vi.fn(async (_url: string, init: RequestInit) => {
            const headers = init.headers as Record<string, string>;
            const body = JSON.parse(init.body as string) as { args?: Record<string, unknown>; functionPath: string };

            dispatched.push({ functionPath: body.functionPath, userId: headers["x-lunora-userid"] });

            if (body.functionPath === DEFAULT_AGENT_FUNCTION_PATHS.ensureThread) {
                try {
                    await functions.agentEnsureThread.handler({ auth: {}, db: database }, body.args as never);
                } catch (error) {
                    return Response.json({ error: { code: "INTERNAL", message: (error as Error).message } }, { status: 500 });
                }
            }

            if (body.functionPath === "orders:cancelAll") {
                return Response.json({ result: "cancelled" });
            }

            return Response.json({ result: (await runtime.run({ __lunoraRef: body.functionPath }, body.args)) ?? null });
        }),
    );

    const agent = defineAgent({
        model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
        tools: {
            cancelAll: functionTool("orders:cancelAll", {
                description: "Cancel the caller's orders.",
                inputSchema: jsonSchema<Record<string, never>>({ properties: {}, type: "object" }),
            }),
        },
    });

    let error: unknown;

    try {
        await runAgentLoop(
            loopDefaults(agent, {
                env: DISPATCH_ENV,
                generate: scriptedGenerate([toolTurn("call_1", "cancelAll", {}), { text: "Done.", toolCalls: [] }]),
                instanceId: "wf-1",
                params,
                run: resolveAgentRun(params.owner, DISPATCH_ENV),
                step: new DurableStepJournal(),
            }),
        );
    } catch (error_) {
        error = error_;
    }

    return { dispatched, error, messages: [...runtime.messages.values()] };
};

describe("agent run owner", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("runs a thread its caller owns, with the tool dispatched as that caller", async () => {
        expect.assertions(3);

        const params = await startAs("victim", { input: "cancel everything", owner: "victim", threadKey: "victim-thread" });
        const { dispatched, error } = await runOnVictimThread(params);

        expect(params.owner).toBe("victim");
        expect(error).toBeUndefined();
        expect(dispatched.find((call) => call.functionPath === "orders:cancelAll")?.userId).toBe("victim");
    });

    it("owns the run by the calling ctx's user, over an owner in the input, so another user's thread is refused", async () => {
        expect.assertions(5);

        const params = await startAs("attacker", { input: "cancel everything", owner: "victim", shardKey: "org-b", threadKey: "victim-thread" });
        const { dispatched, error, messages } = await runOnVictimThread(params);

        expect(params).toStrictEqual({ input: "cancel everything", owner: "attacker", shardKey: "org-a", threadKey: "victim-thread" });
        expect(String(error)).toMatch(ANOTHER_OWNER);
        expect(messages.some((message) => message.threadKey === "victim-thread")).toBe(false);
        expect(dispatched.some((call) => call.functionPath === "orders:cancelAll")).toBe(false);
        expect(dispatched.every((call) => call.userId === "attacker")).toBe(true);
    });

    it("drops an owner in the input when the ctx has no caller", async () => {
        expect.assertions(1);

        const params = await startAs(undefined, { input: "hi", owner: "victim", threadKey: "t-1" });

        expect(params).toStrictEqual({ input: "hi", shardKey: "org-a", threadKey: "t-1" });
    });

    it("owns the run by the owner server code names in run's options", async () => {
        expect.assertions(2);

        await expect(startAs(undefined, { input: "hi", owner: "victim", threadKey: "t-1" }, { owner: "user-a" })).resolves.toMatchObject({ owner: "user-a" });
        // An empty option names no one, so the caller still owns the run.
        await expect(startAs("user-b", { input: "hi", threadKey: "t-1" }, { owner: "" })).resolves.toMatchObject({ owner: "user-b" });
    });

    it("reads episodic memory for the calling ctx's user, not an owner in the input", async () => {
        expect.assertions(1);

        const params = await startAs("user-b", { input: "what did I do last week?", owner: "user-a", threadKey: "thread-memory" });
        const runtime = memoryRuntime({
            handlers: {
                [DEFAULT_AGENT_FUNCTION_PATHS.episodeRecall]: (): unknown => {
                    return { context: "" };
                },
                [DEFAULT_AGENT_FUNCTION_PATHS.episodeUpsert]: (): unknown => {
                    return { recorded: true };
                },
            },
        });
        const recalled: unknown[] = [];
        const run: AgentRunFunction = async (reference, args, options) => {
            if (reference["__lunoraRef"] === DEFAULT_AGENT_FUNCTION_PATHS.episodeRecall) {
                recalled.push(args?.["owner"]);
            }

            return runtime.run(reference, args, options);
        };

        await runAgentLoop(
            loopDefaults(defineAgent({ memory: { kind: "episodic" }, model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast" }), {
                extractEpisode: async () => {
                    return { summary: "asked about last week" };
                },
                generate: scriptedGenerate([finalTurn("Nothing yet.")]),
                params,
                run,
                step: new DurableStepJournal(),
            }),
        );

        expect(recalled).toStrictEqual(["user-b"]);
    });
});
