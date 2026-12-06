import { jsonSchema } from "ai";
import { describe, expect, it } from "vitest";

import { runAgentLoop } from "../src/agent-loop";
import { defineAgent } from "../src/define-agent";
import { functionTool } from "../src/function-tool";
import type { AgentToolContext } from "../src/types";
import { DurableStepJournal, loopDefaults, memoryRuntime, passthroughStep, scriptedGenerate, toolTurn } from "./loop-harness";

/** A minimal `AgentToolContext` for driving `execute` directly. */
const toolContext = (run: AgentToolContext["run"], overrides?: Partial<AgentToolContext>): AgentToolContext => {
    return {
        env: {},
        getState: async () => undefined,
        idempotencyKey: "tool:lookupOrder:call_1",
        instanceId: "wf-1",
        reportProgress: () => {},
        run,
        setState: async () => {},
        step: passthroughStep,
        threadKey: "thread-1",
        toolCallId: "call_1",
        ...overrides,
    };
};

const inputSchema = jsonSchema<{ id: string }>({ properties: { id: { type: "string" } }, required: ["id"], type: "object" });

const NON_EMPTY_DESCRIPTION = /non-empty `description`/u;
const REQUIRES_INPUT_SCHEMA = /requires an `inputSchema`/u;

describe(functionTool, () => {
    it("dispatches the referenced function via the run seam with the model input as args", async () => {
        const seen: { args: Record<string, unknown> | undefined; ref: string }[] = [];

        const run: AgentToolContext["run"] = async (reference, args) => {
            seen.push({ args, ref: reference["__lunoraRef"] });

            return { id: args?.["id"], status: "shipped" };
        };

        const tool = functionTool("orders:byId", { description: "Look up an order by id.", inputSchema });
        const output = await tool.execute({ id: "o_42" }, toolContext(run));

        // The model input passes through, plus the call's forwarded idempotencyKey (see the dedicated test below).
        expect(seen).toStrictEqual([{ args: { id: "o_42", idempotencyKey: "tool:lookupOrder:call_1" }, ref: "orders:byId" }]);
        expect(output).toStrictEqual({ id: "o_42", status: "shipped" });
    });

    it("runs an app function on the run's shard, but the agent's own agents:* function on the default shard", async () => {
        expect.assertions(1);

        const seen: unknown[] = [];
        const run: AgentToolContext["run"] = async (_reference, _args, options) => {
            seen.push(options);

            return undefined;
        };
        const context = toolContext(run, { shardKey: "tenant-a" });

        await functionTool("orders:byId", { description: "Look up an order by id.", inputSchema }).execute({ id: "o_42" }, context);
        await functionTool("agents:agentState", { description: "Read the thread state.", inputSchema }).execute({ id: "o_42" }, context);

        expect(seen).toStrictEqual([{ shardKey: "tenant-a" }, undefined]);
    });

    it("forwards the call's idempotencyKey to the dispatched function, pinned after the model input", async () => {
        const seen: (Record<string, unknown> | undefined)[] = [];

        const run: AgentToolContext["run"] = async (_reference, args) => {
            seen.push(args);

            return null;
        };

        const tool = functionTool("orders:byId", { description: "Look up an order by id.", inputSchema });

        // The model input tries to smuggle its own `idempotencyKey` — the real
        // one (from context) must win, not the model-supplied value.
        await tool.execute({ id: "o_42", idempotencyKey: "model-supplied" } as never, toolContext(run, { idempotencyKey: "tool:lookupOrder:call_7" }));

        expect(seen).toStrictEqual([{ id: "o_42", idempotencyKey: "tool:lookupOrder:call_7" }]);
    });

    it("accepts a pre-minted function reference and passes it through unchanged", async () => {
        const seen: string[] = [];

        const run: AgentToolContext["run"] = async (reference) => {
            seen.push(reference["__lunoraRef"]);

            return null;
        };

        const tool = functionTool({ __lunoraRef: "orders:byId" }, { description: "Look up an order.", inputSchema });

        await tool.execute({ id: "o_1" }, toolContext(run));

        expect(seen).toStrictEqual(["orders:byId"]);
    });

    it("runs inside the loop's durable tool step and persists the function result", async () => {
        const runtime = memoryRuntime();
        const journal = new DurableStepJournal();

        const agent = defineAgent({
            model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
            tools: {
                lookupOrder: functionTool("orders:byId", { description: "Look up an order by id.", inputSchema }),
            },
        });

        // The function tool dispatches through the SAME `run` seam the loop uses,
        // so the harness runtime must resolve `orders:byId` too.
        const baseRun = runtime.run;
        const run: typeof baseRun = async (reference, args) => {
            if (reference["__lunoraRef"] === "orders:byId") {
                return `order ${String(args?.["id"])} is shipped`;
            }

            return baseRun(reference, args);
        };

        const generate = scriptedGenerate([toolTurn("call_1", "lookupOrder", { id: "o_42" }, "checking…"), { text: "It shipped.", toolCalls: [] }]);

        const result = await runAgentLoop(loopDefaults(agent, { generate, run, step: journal }));

        expect(result.stopped).toBe("final");
        expect(journal.invoked).toStrictEqual(["llm:turn:0", "tool-input-check:call_1", "tool:lookupOrder:call_1", "llm:turn:1"]);

        const thread = [...runtime.messages.values()].toSorted((a, b) => a.seq - b.seq);
        const toolRow = thread.find((message) => message.role === "tool");

        expect(toolRow?.content).toBe("order o_42 is shipped");
        expect(toolRow?.toolCallId).toBe("call_1");
    });

    it("rejects an empty description and a missing schema", () => {
        expect(() => functionTool("orders:byId", { description: "", inputSchema })).toThrow(NON_EMPTY_DESCRIPTION);
        expect(() => functionTool("orders:byId", { description: "ok", inputSchema: undefined as never })).toThrow(REQUIRES_INPUT_SCHEMA);
    });
});
