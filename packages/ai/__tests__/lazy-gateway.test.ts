import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AiBindingLike } from "../src/types";

const state = vi.hoisted(() => {
    return {
        created: 0,
        evaluated: [] as string[],
        failNextCreate: false,
    };
});

vi.mock(import("agents/models/ai-sdk"), (() => {
    state.evaluated.push("agents/models/ai-sdk");

    return {
        createAI: () => {
            if (state.failNextCreate) {
                state.failNextCreate = false;

                throw new Error("create failed");
            }

            state.created += 1;

            const instance = state.created;

            return {
                embedding: (modelId: string) => {
                    return {
                        doEmbed: async () => {
                            return { instance };
                        },
                        maxEmbeddingsPerCall: 3000,
                        modelId,
                        supportsParallelCalls: true,
                    };
                },
                languageModel: (modelId: string) => {
                    return {
                        doGenerate: async () => {
                            return { instance, modelId };
                        },
                        modelId,
                        provider: "cloudflare",
                    };
                },
            };
        },
    };
}) as never);

vi.mock(import("@ai-sdk/openai"), (() => {
    state.evaluated.push("@ai-sdk/openai");

    return {
        createOpenAI: () => {
            return {};
        },
    };
}) as never);

const { default: createAi } = await import("../src/create-ai");

const binding: AiBindingLike = {
    run: async () => {
        return { response: "hi" };
    },
};

interface Callable {
    doEmbed: (options: unknown) => Promise<unknown>;
    doGenerate: (options: unknown) => Promise<unknown>;
}

const CF_ID = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

describe("lazy provider loading", () => {
    beforeEach(() => {
        state.created = 0;
        state.failNextCreate = false;
    });

    it("imports nothing at construction, even with a gateway configured, until a model call", async () => {
        expect.assertions(3);

        // Runs first in this file: the mocked modules have not been evaluated yet.
        const ai = createAi({ binding, env: { LUNORA_AI_GATEWAY_ID: "gw" } });

        ai.model("openai/gpt-4o");
        ai.model(CF_ID);
        // Settles once every import already started — by construction or by
        // `model()` — has evaluated its module.
        await vi.dynamicImportSettled();

        expect(state.evaluated).toStrictEqual([]);

        await (ai.model("openai/gpt-4o") as unknown as Callable).doGenerate({});

        expect(state.evaluated).toContain("agents/models/ai-sdk");
        // A catalog slug runs on the binding's gateway path: no vendor SDK loads for it.
        expect(state.evaluated).not.toContain("@ai-sdk/openai");
    });

    it("serves Workers AI ids and gateway slugs from one provider instance", async () => {
        expect.assertions(3);

        const ai = createAi({ binding });

        await expect((ai.workersai("openai/gpt-4o") as unknown as Callable).doGenerate({})).resolves.toStrictEqual({ instance: 1, modelId: "openai/gpt-4o" });
        await expect((ai.workersai(CF_ID) as unknown as Callable).doGenerate({})).resolves.toStrictEqual({ instance: 1, modelId: CF_ID });
        expect(state.created).toBe(1);
    });

    it("refuses a gateway slug as an embedding model, which the provider would send to a chat endpoint", () => {
        expect.assertions(2);

        const ai = createAi({ binding });

        expect(() => ai.embeddingModel("openai/text-embedding-3-small")).toThrow(/not a Workers AI embedding model/);
        expect(state.created).toBe(0);
    });

    it("reports Workers AI embedding limits without loading the provider", async () => {
        expect.assertions(3);

        const ai = createAi({ binding });
        const embedding = ai.embeddingModel("@cf/baai/bge-base-en-v1.5") as unknown as Callable & { maxEmbeddingsPerCall: unknown };

        expect(embedding.maxEmbeddingsPerCall).toBe(3000);
        expect(state.created).toBe(0);
        await expect(embedding.doEmbed({})).resolves.toStrictEqual({ instance: 1 });
    });

    it("does not keep a rejected load: the next call through the same facade succeeds", async () => {
        expect.assertions(2);

        const ai = createAi({ binding });

        state.failNextCreate = true;

        await expect((ai.workersai(CF_ID) as unknown as Callable).doGenerate({})).rejects.toThrow("create failed");
        await expect((ai.workersai(CF_ID) as unknown as Callable).doGenerate({})).resolves.toStrictEqual({ instance: 1, modelId: CF_ID });
    });
});
