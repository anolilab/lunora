import type { LanguageModel } from "ai";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AiBindingLike, WorkersAiProviderLike } from "../src/types";

/**
 * Capture what `createAi` hands to `createAI` when it builds the provider from a
 * binding. The real provider is opaque, so we mock the module and assert the
 * binding + gateway are threaded through — the construction seam the
 * provider-from-binding and gateway-routing paths both rely on.
 */
const createAI = vi.fn<(options: Record<string, unknown>) => unknown>(() => {
    return {
        embedding: (modelId: string) => ({ __embeddingModel: modelId }) as never,
        languageModel: (modelId: string) => ({ __model: modelId }) as unknown as LanguageModel,
    };
});

// String specifier (not the `import(...)` form): the typed-import overload would
// check the factory's return against the real module's exports, and this
// intentionally-narrow mock doesn't implement the full `AI` surface.
// eslint-disable-next-line vitest/prefer-import-in-mock -- typed-import overload rejects the narrow mock provider
vi.mock("agents/models/ai-sdk", () => {
    return { createAI };
});

const { default: createAi } = await import("../src/create-ai");

/** The provider loads on the first model call, so drive one and let the (mock) call fail. */
const build = async (options: Parameters<typeof createAi>[0]): Promise<void> => {
    const model = createAi(options).model("@cf/meta/llama") as unknown as { doGenerate: (options: never) => Promise<unknown> };

    await model.doGenerate({} as never).catch(() => {});
};

const fakeBinding = (): AiBindingLike => {
    return {
        run: async () => {
            return {};
        },
    };
};

describe("provider construction from a binding", () => {
    beforeEach(() => {
        createAI.mockClear();
    });

    it("threads the binding through createAI", async () => {
        expect.assertions(2);

        const binding = fakeBinding();

        await build({ binding });

        expect(createAI).toHaveBeenCalledTimes(1);
        expect(createAI).toHaveBeenCalledWith({ binding, gateway: undefined });
    });

    it("builds one provider for @cf ids and gateway slugs alike, on the first model call", async () => {
        expect.assertions(3);

        const ai = createAi({ binding: fakeBinding() });
        const cf = ai.model("@cf/meta/llama") as unknown as { doGenerate: (options: never) => Promise<unknown> };

        expect(createAI).not.toHaveBeenCalled();

        await cf.doGenerate({} as never).catch(() => {});

        const slug = ai.model("openai/gpt-4o") as unknown as { doGenerate: (options: never) => Promise<unknown> };

        await slug.doGenerate({} as never).catch(() => {});

        expect(createAI).toHaveBeenCalledTimes(1);
        expect(createAI.mock.calls[0]?.[0]).toStrictEqual({ binding: expect.anything(), gateway: undefined });
    });

    it("hands a model without binding.run options the real binding object", async () => {
        expect.assertions(1);

        const binding = fakeBinding();

        await build({ binding });

        expect(createAI.mock.calls[0]?.[0]?.binding).toBe(binding);
    });

    it("builds a rejectIfBusy model's provider once across calls", async () => {
        expect.assertions(1);

        const model = createAi({ binding: fakeBinding() }).model("@cf/meta/llama", { rejectIfBusy: true }) as unknown as {
            doGenerate: (options: never) => Promise<unknown>;
        };

        await model.doGenerate({} as never).catch(() => {});
        await model.doGenerate({} as never).catch(() => {});

        expect(createAI).toHaveBeenCalledTimes(1);
    });

    it("hands a rejectIfBusy model its own provider over a wrapped binding", async () => {
        expect.assertions(4);

        const receivers: unknown[] = [];
        const binding = {
            ...fakeBinding(),
            aiGatewayLogId: "log-1",
            async toMarkdown(this: unknown) {
                receivers.push(this);

                return [];
            },
        };
        const ai = createAi({ binding });
        const busy = ai.model("@cf/meta/llama", { rejectIfBusy: true }) as unknown as { doGenerate: (options: never) => Promise<unknown> };

        await busy.doGenerate({} as never).catch(() => {});

        expect(createAI).toHaveBeenCalledTimes(1);

        const wrapped = createAI.mock.calls[0]?.[0]?.binding as AiBindingLike;

        expect(wrapped).not.toBe(binding);

        // Every other member still reaches the real binding, called on it rather than the wrapper.
        await wrapped.toMarkdown?.({ blob: new Blob(), name: "a" });

        expect(receivers).toStrictEqual([binding]);
        expect((wrapped as unknown as { aiGatewayLogId: unknown }).aiGatewayLogId).toBe("log-1");
    });

    it("threads the AI Gateway config through createAI", async () => {
        expect.assertions(1);

        const binding = fakeBinding();
        const gateway = { cacheTtl: 60, id: "my-gateway" };

        await build({ binding, gateway });

        expect(createAI).toHaveBeenCalledWith({ binding, gateway });
    });

    it("does not call createAI when a provider is supplied", () => {
        expect.assertions(1);

        const provider = ((modelId: string) => ({ __model: modelId }) as unknown as LanguageModel) as WorkersAiProviderLike;

        createAi({ provider });

        expect(createAI).not.toHaveBeenCalled();
    });

    it("routes Workers AI through an env-configured AI Gateway", async () => {
        expect.assertions(1);

        const binding = fakeBinding();

        await build({ binding, env: { LUNORA_AI_GATEWAY_ACCOUNT_ID: "acct-123", LUNORA_AI_GATEWAY_ID: "my-gateway" } });

        // The env vars derive the Workers AI `gateway` option by id so the gateway
        // computes token + dollar-cost telemetry.
        expect(createAI).toHaveBeenCalledWith({ binding, gateway: { id: "my-gateway" } });
    });

    it("passes no gateway when env has no gateway vars", async () => {
        expect.assertions(1);

        const binding = fakeBinding();

        await build({ binding, env: { SOME_OTHER: "x" } });

        expect(createAI).toHaveBeenCalledWith({ binding, gateway: undefined });
    });

    it("prefers an explicit gateway over the env-derived one", async () => {
        expect.assertions(1);

        const binding = fakeBinding();
        const gateway = { cacheTtl: 60, id: "explicit-gateway" };

        await build({ binding, env: { LUNORA_AI_GATEWAY_ACCOUNT_ID: "acct-123", LUNORA_AI_GATEWAY_ID: "env-gateway" }, gateway });

        expect(createAI).toHaveBeenCalledWith({ binding, gateway });
    });
});

// A fixed 32-hex trace id for the correlation-metadata assertions. Not a
// credential — the `no-secrets` heuristic just sees a high-entropy hex run.
// eslint-disable-next-line no-secrets/no-secrets -- fake test trace id, not a real secret
const FAKE_TRACE_ID = "0123456789abcdef0123456789abcdef";

describe("gateway correlation metadata", () => {
    beforeEach(() => {
        createAI.mockClear();
    });

    it("folds functionPath + traceId into the env-derived gateway's metadata", async () => {
        expect.assertions(1);

        const binding = fakeBinding();

        await build({
            binding,
            env: { LUNORA_AI_GATEWAY_ACCOUNT_ID: "acct-123", LUNORA_AI_GATEWAY_ID: "my-gateway" },
            metadata: { functionPath: "messages:send", traceId: FAKE_TRACE_ID },
        });

        expect(createAI).toHaveBeenCalledWith({
            binding,

            gateway: { id: "my-gateway", metadata: { functionPath: "messages:send", traceId: FAKE_TRACE_ID } },
        });
    });

    it("sends only the defined metadata fields", async () => {
        expect.assertions(1);

        const binding = fakeBinding();

        await build({
            binding,
            env: { LUNORA_AI_GATEWAY_ACCOUNT_ID: "acct-123", LUNORA_AI_GATEWAY_ID: "my-gateway" },
            metadata: { functionPath: "messages:send" },
        });

        expect(createAI).toHaveBeenCalledWith({
            binding,

            gateway: { id: "my-gateway", metadata: { functionPath: "messages:send" } },
        });
    });

    it("omits gateway metadata entirely when no correlation field is defined", async () => {
        expect.assertions(1);

        const binding = fakeBinding();

        await build({
            binding,
            env: { LUNORA_AI_GATEWAY_ACCOUNT_ID: "acct-123", LUNORA_AI_GATEWAY_ID: "my-gateway" },
            metadata: { functionPath: undefined, traceId: undefined },
        });

        // No `metadata` key on the gateway option — the env-derived gateway is
        // still routed by id, unchanged from the no-metadata case.
        expect(createAI).toHaveBeenCalledWith({ binding, gateway: { id: "my-gateway" } });
    });

    it("does not attach metadata when no gateway is configured", async () => {
        expect.assertions(1);

        const binding = fakeBinding();

        await build({ binding, env: { SOME_OTHER: "x" }, metadata: { functionPath: "messages:send", traceId: FAKE_TRACE_ID } });

        // Without gateway env vars there is no gateway option to fold the
        // correlation into; slugs carry it per call instead.
        expect(createAI).toHaveBeenCalledWith({ binding, gateway: undefined });
    });

    it("folds metadata into an explicit gateway that carries none", async () => {
        expect.assertions(1);

        const binding = fakeBinding();

        await build({ binding, gateway: { cacheTtl: 60, id: "explicit" }, metadata: { functionPath: "messages:send", traceId: FAKE_TRACE_ID } });

        expect(createAI).toHaveBeenCalledWith({
            binding,

            gateway: { cacheTtl: 60, id: "explicit", metadata: { functionPath: "messages:send", traceId: FAKE_TRACE_ID } },
        });
    });

    it("preserves an explicit gateway's own metadata over the threaded correlation", async () => {
        expect.assertions(1);

        const binding = fakeBinding();
        const gateway = { id: "explicit", metadata: { tenant: "acme" } };

        await build({ binding, gateway, metadata: { functionPath: "messages:send", traceId: FAKE_TRACE_ID } });

        expect(createAI).toHaveBeenCalledWith({ binding, gateway });
    });
});
