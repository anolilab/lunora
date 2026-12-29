import { describe, expect, it } from "vitest";

import { deriveToolEvents } from "../src/agent-tool-events";

describe(deriveToolEvents, () => {
    it("maps durable rows to tool events, then appends this thread's progress", () => {
        expect.assertions(1);

        const history = [
            { content: "hi", role: "user", seq: 0 },
            { content: "", role: "assistant", seq: 1, toolCalls: [{ id: "c1", input: { q: 1 }, name: "search" }] },
            { content: "found", role: "tool", seq: 2, status: "approved", toolCallId: "c1", toolName: "search" },
            { approvalSlot: "slot", content: "", role: "tool", seq: 3, status: "awaiting_approval", toolCallId: "c2" },
            { content: "", role: "tool", seq: 4, status: "awaiting_secret", toolName: "secret" },
        ];
        const chunks = [
            { text: "token", threadKey: "t", turn: 0 },
            { data: 50, kind: "progress" as const, threadKey: "t", toolCallId: "c1" },
            { data: 99, kind: "progress" as const, threadKey: "other", toolCallId: "c9" },
        ];

        expect(deriveToolEvents(history, chunks, "t")).toStrictEqual([
            { input: { q: 1 }, seq: 1, toolCallId: "c1", toolName: "search", type: "call" },
            { output: "found", seq: 2, status: "approved", toolCallId: "c1", toolName: "search", type: "result" },
            { approvalSlot: "slot", seq: 3, toolCallId: "c2", type: "awaiting-approval" },
            { seq: 4, toolName: "secret", type: "awaiting-secret" },
            { data: 50, toolCallId: "c1", type: "progress" },
        ]);
    });

    it("has no events before the history loads", () => {
        expect.assertions(1);

        expect(deriveToolEvents(undefined, [], "t")).toStrictEqual([]);
    });
});
