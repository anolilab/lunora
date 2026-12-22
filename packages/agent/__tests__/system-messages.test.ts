import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";

import { defineAgent } from "../src/define-agent";
import { createAgentGenerate, createCompact, createStreamGenerate } from "../src/generate";
import { buildModelMessages } from "../src/model-messages";
import type { AgentMessageRow } from "../src/types";

const usage = { inputTokens: { cacheRead: 0, cacheWrite: 0, noCache: 1, total: 1 }, outputTokens: { reasoning: 0, text: 1, total: 1 } };
const finishReason = { raw: "stop", unified: "stop" } as const;

const textModel = (): MockLanguageModelV4 =>
    new MockLanguageModelV4({
        doGenerate: async () => {
            return { content: [{ text: "ok", type: "text" }], finishReason, usage, warnings: [] };
        },
        doStream: async () => {
            return {
                stream: simulateReadableStream({
                    chunks: [
                        { type: "stream-start", warnings: [] },
                        { id: "0", type: "text-start" },
                        { delta: "ok", id: "0", type: "text-delta" },
                        { id: "0", type: "text-end" },
                        { finishReason, type: "finish", usage },
                    ],
                }),
            };
        },
    });

const history: AgentMessageRow[] = [
    { content: "hi", role: "user", seq: 0 },
    { content: "The user upgraded to the pro plan.", role: "system", seq: 1 },
    { content: "what now?", role: "user", seq: 2 },
];

const userPart = (text: string) => expect.objectContaining({ content: [expect.objectContaining({ text, type: "text" })], role: "user" }) as unknown;
const systemPart = (content: string) => expect.objectContaining({ content, role: "system" }) as unknown;

/** The turn's prompt as the model must receive it: every system text, in the order `buildModelMessages` put it. */
const turnPrompt = [
    systemPart("Be brief."),
    systemPart("Relevant context retrieved for this conversation:\n\nThe user is called Ada."),
    systemPart("Summary of the earlier conversation:\n\nThey asked about plans."),
    userPart("hi"),
    systemPart("The user upgraded to the pro plan."),
    userPart("what now?"),
];

const turnMessages = () =>
    buildModelMessages({ history, instructions: "Be brief.", memoryContext: "The user is called Ada.", summary: "They asked about plans." });

describe("system messages reach the model", () => {
    it("on a non-streamed turn", async () => {
        expect.assertions(3);

        const model = textModel();
        const agent = defineAgent({ instructions: "Be brief.", model });
        const result = await createAgentGenerate(agent, {})({ messages: turnMessages() });

        expect(result.text).toBe("ok");
        expect(model.doGenerateCalls).toHaveLength(1);
        expect(model.doGenerateCalls[0]?.prompt).toStrictEqual(turnPrompt);
    });

    it("on a streamed turn", async () => {
        expect.assertions(3);

        const model = textModel();
        const agent = defineAgent({ instructions: "Be brief.", model });
        const result = await createStreamGenerate(agent, {})({ messages: turnMessages() }, () => {});

        expect(result.text).toBe("ok");
        expect(model.doStreamCalls).toHaveLength(1);
        expect(model.doStreamCalls[0]?.prompt).toStrictEqual(turnPrompt);
    });

    it("on an incremental compaction, after the summarizer's own prompt", async () => {
        expect.assertions(3);

        const model = textModel();
        const previousSummary = "They asked about plans.";
        const brief = await createCompact()({ env: {}, messages: buildModelMessages({ history, summary: previousSummary }), model, previousSummary });

        expect(brief).toBe("ok");
        expect(model.doGenerateCalls).toHaveLength(1);
        expect(model.doGenerateCalls[0]?.prompt).toStrictEqual([
            expect.objectContaining({ content: expect.stringContaining("UPDATE that brief") as unknown, role: "system" }),
            ...turnPrompt.slice(2),
        ]);
    });
});
