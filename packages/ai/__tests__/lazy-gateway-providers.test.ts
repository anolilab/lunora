import { describe, expect, it, vi } from "vitest";

import { AI_PROXY_URL_ENV } from "../src/gateway";
import type { AiBindingLike } from "../src/types";

const loaded = vi.hoisted(() => {
    return { sdk: vi.fn<() => void>() };
});

vi.mock(import("@ai-sdk/openai"), () => {
    loaded.sdk();

    return {
        createOpenAI: () => {
            return {
                chat: (modelId: string) => {
                    return {
                        doGenerate: async () => {
                            return { marker: modelId };
                        },
                        modelId,
                        provider: "mock",
                        specificationVersion: "v4",
                        supportedUrls: {},
                    };
                },
            };
        },
    } as never;
});

const { default: createAi } = await import("../src/create-ai");

const binding: AiBindingLike = {
    run: async () => {
        return {};
    },
};

describe("lazy proxy provider", () => {
    it("does not evaluate the OpenAI SDK for a Workers AI id or a gateway slug on the binding", () => {
        expect.assertions(1);

        const ai = createAi({ binding });

        ai.model("@cf/meta/llama-3.3-70b-instruct-fp8-fast");
        ai.model("openai/gpt-5");

        expect(loaded.sdk).not.toHaveBeenCalled();
    });

    it("builds a proxy model lazily and delegates to it once the import resolves", async () => {
        expect.assertions(2);

        const model = createAi({ env: { [AI_PROXY_URL_ENV]: "https://ai-proxy.test/v1" } }).model("openai/gpt-5") as unknown as {
            doGenerate: (options: never) => Promise<unknown>;
        };

        expect(loaded.sdk).not.toHaveBeenCalled();
        await expect(model.doGenerate({} as never)).resolves.toStrictEqual({ marker: "openai/gpt-5" });
    });
});
