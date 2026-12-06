import { jsonSchema } from "ai";
import { describe, expect, it } from "vitest";

import { runAgentLoop } from "../src/agent-loop";
import { agentAsTool } from "../src/as-tool";
import { defineAgent, defineAgentTool } from "../src/define-agent";
import { jsCodeTool } from "../src/js-code-tool";
import type { AnyAgentTool } from "../src/types";
import { webSearchTool } from "../src/web-search-tool";
import { DurableStepJournal, finalTurn, loopDefaults, memoryRuntime, scriptedGenerate, toolTurn } from "./loop-harness";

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

describe("the input-check step", () => {
    const runWithJournal = async (name: string, inputSchema: AnyAgentTool["inputSchema"], input: unknown) => {
        const journal = new DurableStepJournal();
        const runtime = memoryRuntime();
        const executed: unknown[] = [];
        const agent = defineAgent({
            maxTurns: 2,
            model: MODEL,
            tools: {
                [name]: defineAgentTool({
                    description: "x",
                    execute: (toolInput: unknown) => {
                        executed.push(toolInput);

                        return "real output";
                    },
                    inputSchema,
                }),
            },
        });

        await runAgentLoop(
            loopDefaults(agent, { generate: scriptedGenerate([toolTurn("call-1", name, input), finalTurn("done")]), run: runtime.run, step: journal }),
        );

        return { executed, journal, toolRow: [...runtime.messages.values()].find((message) => message.role === "tool")?.content };
    };

    it("does not shadow the execution step of a tool named input-check", async () => {
        const { executed, toolRow } = await runWithJournal("input-check", jsonSchema({ type: "object" }), { id: "o_1" });

        expect(executed).toStrictEqual([{ id: "o_1" }]);
        expect(toolRow).toBe("real output");
    });

    it("records no step for a schema the SDK already validates", async () => {
        const validated = jsonSchema(
            { type: "object" },
            {
                validate: (value) => {
                    return { success: true, value: value as object };
                },
            },
        );
        const { executed, journal } = await runWithJournal("subject", validated, { id: "o_1" });

        expect(executed).toStrictEqual([{ id: "o_1" }]);
        expect(journal.invoked.some((name) => name.startsWith("tool-input-check:"))).toBe(false);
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

describe("a bare jsonSchema() the validator cannot honour as written", () => {
    const toolWith = (schema: Record<string, unknown>): AnyAgentTool =>
        defineAgentTool({ description: "x", execute: () => "ok", inputSchema: jsonSchema(schema as never) });

    it("enforces a constraint written beside a local $ref", async () => {
        const { executed } = await callThroughLoop(
            toolWith({
                $defs: { any: { type: "object" } },
                $ref: "#/$defs/any",
                $schema: "https://json-schema.org/draft/2020-12/schema",
                maxProperties: 1,
            }),
            { a: 1, b: 2 },
        );

        expect(executed).toStrictEqual([]);
    });

    it("answers an unresolvable $ref with a tool result instead of failing the run", async () => {
        const { executed, toolRow } = await callThroughLoop(toolWith({ $ref: "https://example.invalid/missing.json", type: "object" }), {});

        expect(executed).toStrictEqual([]);
        expect(toolRow).toContain("could not be checked");
    });

    it("caps the persisted error for a call with a huge argument name", async () => {
        const { toolRow } = await callThroughLoop(toolWith({ additionalProperties: false, type: "object" }), { ["k".repeat(20_000)]: 1 });

        expect(toolRow?.length).toBeLessThanOrEqual(4000);
    });
});

describe("a replayed run", () => {
    const executedRun = async (schema: Record<string, unknown>, journal: DurableStepJournal, runtime = memoryRuntime()) => {
        const executed: unknown[] = [];
        const agent = defineAgent({
            maxTurns: 2,
            model: MODEL,
            tools: {
                subject: defineAgentTool({
                    description: "x",
                    execute: (input: unknown) => {
                        executed.push(input);

                        return "ran";
                    },
                    inputSchema: jsonSchema(schema as never),
                }),
            },
        });

        await runAgentLoop(
            loopDefaults(agent, { generate: scriptedGenerate([toolTurn("call-1", "subject", { id: 7 }), finalTurn("done")]), run: runtime.run, step: journal }),
        );

        return { executed, toolRow: [...runtime.messages.values()].find((message) => message.role === "tool")?.content };
    };

    it("keeps a recorded rejection when a deploy relaxes the schema", async () => {
        const journal = new DurableStepJournal();
        const strict = { properties: { id: { type: "string" } }, required: ["id"], type: "object" };
        const relaxed = { type: "object" };

        const first = await executedRun(strict, journal);

        expect(first.executed).toStrictEqual([]);

        const replay = await executedRun(relaxed, journal);

        expect(replay.executed).toStrictEqual([]);
        expect(replay.toolRow).toContain("it was not run");
    });

    it("keeps a completed tool result when a deploy tightens the schema", async () => {
        const journal = new DurableStepJournal();
        const relaxed = { type: "object" };
        const strict = { properties: { id: { type: "string" } }, required: ["id"], type: "object" };

        const first = await executedRun(relaxed, journal);

        expect(first.executed).toStrictEqual([{ id: 7 }]);

        // A fresh runtime: the original row is gone, so a wrongful rejection on replay would show.
        const replay = await executedRun(strict, journal, memoryRuntime());

        expect(replay.executed).toStrictEqual([]);
        expect(replay.toolRow).toBe("ran");
    });
});

describe("a Draft 6 schema", () => {
    it("ignores a constraint written beside $ref, as Draft 6 does", async () => {
        const tool = defineAgentTool({
            description: "x",
            execute: () => "ok",
            inputSchema: jsonSchema({
                $ref: "#/definitions/any",
                $schema: "http://json-schema.org/draft-06/schema#",
                definitions: { any: { type: "object" } },
                maxProperties: 1,
            } as never),
        });
        const { executed } = await callThroughLoop(tool, { a: 1, b: 2 });

        expect(executed).toStrictEqual([{ a: 1, b: 2 }]);
    });
});
