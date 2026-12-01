import { isLunoraError } from "@lunora/errors";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AiBindingLike } from "../src/types";

const binding: AiBindingLike = {
    run: async () => {
        return {};
    },
};

/** A model call through a fresh `create-ai` whose `agents/models/ai-sdk` import rejects with `failure`. */
const callWithFailingImport = async (failure: Error): Promise<unknown> => {
    vi.resetModules();
    // eslint-disable-next-line vitest/prefer-import-in-mock -- the factory throws, so there is no module shape to type-check
    vi.doMock("agents/models/ai-sdk", () => {
        throw failure;
    });

    const { default: createAi } = await import("../src/create-ai");
    const model = createAi({ binding }).model("@cf/meta/llama-3.3-70b-instruct-fp8-fast") as unknown as {
        doGenerate: (options: never) => Promise<unknown>;
    };

    return model.doGenerate({} as never).catch((error: unknown) => error);
};

describe("agents is an optional peer", () => {
    afterEach(() => {
        vi.doUnmock("agents/models/ai-sdk");
    });

    it("turns a missing agents package into an install instruction", async () => {
        expect.assertions(3);

        const missing = Object.assign(new Error("Cannot find package 'agents' imported from create-ai.ts"), { code: "ERR_MODULE_NOT_FOUND" });
        const error = await callWithFailingImport(missing);

        expect(isLunoraError(error) && error.code === "ENV_INVALID").toBe(true);
        expect((error as Error).message).toContain("pnpm add agents");
        expect((error as Error).message).toContain(">=0.34.1 <0.35.0");
    });

    it("recognises a bundler's wording for the missing agents entry", async () => {
        expect.assertions(1);

        const error = await callWithFailingImport(new Error('Failed to resolve import "agents/models/ai-sdk" from "src/create-ai.ts". Does the file exist?'));

        expect(isLunoraError(error) && error.code === "ENV_INVALID").toBe(true);
    });

    it("does not blame agents when one of its own dependencies is missing", async () => {
        expect.assertions(2);

        const failure = Object.assign(new Error("Cannot find package 'mimetext' imported from /app/node_modules/agents/dist/ai-sdk.js"), {
            code: "ERR_MODULE_NOT_FOUND",
        });
        const error = await callWithFailingImport(failure);

        expect(isLunoraError(error)).toBe(false);
        expect((error as Error).cause).toBe(failure);
    });

    it("leaves any other import failure alone", async () => {
        expect.assertions(2);

        const failure = new Error("agents threw while evaluating");
        const error = await callWithFailingImport(failure);

        expect(isLunoraError(error)).toBe(false);
        // Vitest wraps a throwing mock factory's error; the original is its cause.
        expect((error as Error).cause).toBe(failure);
    });
});
