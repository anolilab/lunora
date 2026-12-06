import { jsonSchema } from "ai";
import { describe, expect, it } from "vitest";

import { runAgentLoop } from "../src/agent-loop";
import { agentAsTool } from "../src/as-tool";
import { defineAgent, defineAgentTool } from "../src/define-agent";
import { jsCodeTool } from "../src/js-code-tool";
import type { AnyAgentTool } from "../src/types";
import { webSearchTool } from "../src/web-search-tool";
import { finalTurn, loopDefaults, memoryRuntime, scriptedGenerate, toolTurn } from "./loop-harness";

const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

/** Run one scripted tool call through the loop and report whether `execute` ran, plus the tool row the model reads next. */
const callThroughLoop = async (tool: AnyAgentTool, input: unknown): Promise<{ executed: unknown[]; toolRow: string | undefined }> => {
    const executed: unknown[] = [];
    const agent = defineAgent({
        maxTurns: 2,
        model: MODEL,
        tools: {
            subject: {
                ...tool,
                execute: (toolInput: never, context: never) => {
                    executed.push(toolInput);

                    return (tool.execute as (input: unknown, context: unknown) => unknown)(toolInput, context);
                },
            } as AnyAgentTool,
        },
    });
    const runtime = memoryRuntime();

    await runAgentLoop(loopDefaults(agent, { generate: scriptedGenerate([toolTurn("call-1", "subject", input), finalTurn("done")]), run: runtime.run }));

    return { executed, toolRow: [...runtime.messages.values()].find((message) => message.role === "tool")?.content };
};

describe("a tool whose inputSchema is a bare jsonSchema()", () => {
    const strictTool = (): AnyAgentTool =>
        defineAgentTool({
            description: "needs an id",
            execute: () => "ok",
            inputSchema: jsonSchema<{ id: string }>({ additionalProperties: false, properties: { id: { type: "string" } }, required: ["id"], type: "object" }),
        });

    it("never runs execute for a type-wrong argument and reports the argument back to the model", async () => {
        const { executed, toolRow } = await callThroughLoop(strictTool(), { id: 7 });

        expect(executed).toStrictEqual([]);
        expect(toolRow).toContain('Error: invalid input for tool "subject" — it was not run.');
        expect(toolRow).toContain("#/id");
    });

    it("rejects a missing required argument", async () => {
        const { executed, toolRow } = await callThroughLoop(strictTool(), {});

        expect(executed).toStrictEqual([]);
        expect(toolRow).toContain("it was not run");
    });

    it("runs execute for a valid argument", async () => {
        const { executed, toolRow } = await callThroughLoop(strictTool(), { id: "o_1" });

        expect(executed).toStrictEqual([{ id: "o_1" }]);
        expect(toolRow).toBe("ok");
    });
});

describe("built-in tools reject a non-string field before execute", () => {
    it("webSearchTool rejects a non-string query", async () => {
        const { executed, toolRow } = await callThroughLoop(webSearchTool(), { query: { q: "lunora" } });

        expect(executed).toStrictEqual([]);
        expect(toolRow).toContain("#/query");
    });

    it("jsCodeTool rejects non-string code", async () => {
        const { executed, toolRow } = await callThroughLoop(jsCodeTool(), { code: ["return 1"] });

        expect(executed).toStrictEqual([]);
        expect(toolRow).toContain("#/code");
    });

    it("agentAsTool rejects a non-string prompt", async () => {
        const { executed, toolRow } = await callThroughLoop(agentAsTool({ description: "Delegate.", name: "research" }), { prompt: 42 });

        expect(executed).toStrictEqual([]);
        expect(toolRow).toContain("#/prompt");
    });
});
