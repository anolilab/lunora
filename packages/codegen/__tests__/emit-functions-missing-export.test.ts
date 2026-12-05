import { transform } from "esbuild";
import { describe, expect, it } from "vitest";

import { emitFunctions, emitLazyFunctionModules } from "../src/emit";
import type { FunctionIR } from "../src/ir";

const makeFunction = (exportName: string): FunctionIR => {
    return { args: { id: { kind: "string" } }, exportName, filePath: "posts", kind: "query", returnType: "string" };
};

class FakeLunoraError extends Error {
    public readonly code: string;

    public constructor(code: string, message: string) {
        super(message);
        this.code = code;
    }
}

/**
 * Evaluate emitted TypeScript as CommonJS against stand-in modules, the way a dev
 * server evaluates `_generated/` against a user module saved after codegen ran.
 */
const evaluate = async (source: string, userModule: Record<string, unknown>): Promise<{ exports: Record<string, unknown>; installed: unknown[] }> => {
    const installed: unknown[] = [];
    const modules: Record<string, unknown> = {
        "@lunora/server": { LunoraError: FakeLunoraError },
        "@lunora/values": {
            DEFER_VALIDATION: Symbol("defer"),
            installCompiledValidatorMap: (validators: unknown): void => {
                installed.push(validators);
            },
        },
    };
    const { code } = await transform(source, { format: "cjs", loader: "ts", target: "es2022" });
    const commonJs = { exports: {} as Record<string, unknown> };
    const load = (specifier: string): unknown => (specifier.endsWith("posts.js") ? userModule : modules[specifier]);

    // eslint-disable-next-line @typescript-eslint/no-implied-eval, sonarjs/code-eval -- runs this test's own codegen output against stand-in imports
    new Function("require", "module", "exports", code)(load, commonJs, commonJs.exports);

    return { exports: commonJs.exports, installed };
};

const kept = { args: { id: {} }, handler: (): string => "kept", kind: "query" };

describe("generated functions when a user module lost an export", () => {
    it("still loads the registry, without the missing function", async () => {
        expect.assertions(4);

        // `removed` was exported when codegen ran; the saved module no longer has it.
        const { exports, installed } = await evaluate(emitFunctions({ functions: [makeFunction("kept"), makeFunction("removed")] }), { kept });
        const dispatch = exports["dispatchLunoraFunction"] as (path: string, context: unknown, args: unknown) => Promise<unknown>;

        expect(Object.keys(exports["LUNORA_FUNCTIONS"] as object)).toStrictEqual(["posts:kept"]);
        expect(installed).toStrictEqual([kept.args]);
        await expect(dispatch("posts:kept", {}, {})).resolves.toBe("kept");
        await expect(dispatch("posts:removed", {}, {})).rejects.toMatchObject({ code: "FUNCTION_NOT_FOUND" });
    });

    it("still loads a lazy function module", async () => {
        expect.assertions(1);

        const options = { functions: [makeFunction("kept"), makeFunction("removed")], lazyFunctions: true };
        const { installed } = await evaluate(emitLazyFunctionModules(options)["lunora_posts_0.ts"] ?? "", { kept });

        expect(installed).toStrictEqual([kept.args]);
    });
});
