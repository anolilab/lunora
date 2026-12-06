import { v } from "@lunora/values";
import { encodeWire } from "@lunora/wire";
import type { StandardSchemaV1 } from "@standard-schema/spec";
import { describe, expect, it } from "vitest";

import { BRANCH_MARKER_KEY } from "../../../shared/branch-marker";
import { defineWorkflow } from "../src/define-workflow";
import type LunoraWorkflow from "../src/do";
import { parseWorkflowParams } from "../src/parse-params";
import { resolveWorkflowParams } from "../src/run-context";
import type { OrderParams, OrderParamsInput } from "./order-params-schema";
import { orderParamsSchema } from "./order-params-schema";

const schemaReturning = (result: StandardSchemaV1.Result<unknown> | Promise<StandardSchemaV1.Result<unknown>>): StandardSchemaV1 => {
    return { "~standard": { validate: () => result, vendor: "lunora-test", version: 1 } };
};

/** Accepts only `{ n }`, rejecting any extra key the way a strict object schema does. */
const strict: StandardSchemaV1<unknown, { n: number }> = {
    "~standard": {
        validate: (value) => (Object.keys(value as object).length === 1 ? { value: value as { n: number } } : { issues: [{ message: "Unrecognized key" }] }),
        vendor: "lunora-test",
        version: 1,
    },
};

const failureOf = async (promise: Promise<unknown>): Promise<Error> => {
    try {
        await promise;
    } catch (error: unknown) {
        return error as Error;
    }

    throw new Error("expected the params check to fail");
};

describe(parseWorkflowParams, () => {
    it("returns the schema's output, not the raw payload", async () => {
        expect.assertions(1);

        await expect(parseWorkflowParams(orderParamsSchema, { orderId: "1" }, "order")).resolves.toStrictEqual({ orderId: "1", priority: "normal" });
    });

    it("does not repeat a path a Lunora validator's message already names", async () => {
        expect.assertions(1);

        const error = await failureOf(parseWorkflowParams(v.object({ orderId: v.string() }), { orderId: 1 }, "order"));

        expect(error.message).toBe('@lunora/workflow: workflow "order" rejected its params: Expected string at orderId, received number 1');
    });

    it("accepts a Lunora validator", async () => {
        expect.assertions(1);

        await expect(parseWorkflowParams(v.object({ orderId: v.string() }), { orderId: "1" }, "order")).resolves.toStrictEqual({ orderId: "1" });
    });

    it("awaits an async validator", async () => {
        expect.assertions(1);

        await expect(parseWorkflowParams(schemaReturning(Promise.resolve({ value: "async" })), {}, "order")).resolves.toBe("async");
    });

    it("fails with a validation error listing each issue's path and message", async () => {
        expect.assertions(2);

        const schema = schemaReturning({
            issues: [
                { message: "Expected string", path: ["orderId"] },
                { message: "Too small", path: [{ key: "items" }, 0] },
            ],
        });
        const error = await failureOf(parseWorkflowParams(schema, {}, "order"));

        expect(error).toMatchObject({ code: "VALIDATION_ERROR" });
        expect(error.message).toBe('@lunora/workflow: workflow "order" rejected its params: orderId: Expected string; items[0]: Too small');
    });

    it("keeps the path prefix when the field name only occurs inside a word", async () => {
        expect.assertions(1);

        const error = await failureOf(parseWorkflowParams(schemaReturning({ issues: [{ message: "did not pass validation", path: ["id"] }] }), {}, "order"));

        expect(error.message).toBe('@lunora/workflow: workflow "order" rejected its params: id: did not pass validation');
    });

    it.each([
        ["null", null],
        ["a string", "ok"],
        ["an object with neither issues nor value", {}],
        ["undefined issues and no value", { issues: undefined }],
        ["null issues", { issues: null }],
        ["an issues array with a null entry", { issues: [null] }],
        ["an issue whose path is not an array", { issues: [{ message: "invalid", path: 1 }] }],
    ])("fails with a validation error when the schema returns %s", async (_label, result) => {
        expect.assertions(2);

        const error = await failureOf(parseWorkflowParams(schemaReturning(result as never), {}, "order"));

        expect(error).toMatchObject({ code: "VALIDATION_ERROR" });
        expect(error.message).toContain("malformed result");
    });

    it("treats an empty issues array as a failure", async () => {
        expect.assertions(2);

        const error = await failureOf(parseWorkflowParams(schemaReturning({ issues: [] }), {}, "order"));

        expect(error).toMatchObject({ code: "VALIDATION_ERROR" });
        expect(error.message).toContain("validation failed");
    });

    it("fails with a validation error when the schema throws, keeping the thrown error as the cause", async () => {
        expect.assertions(3);

        const thrown = new Error("schema bug");
        const schema: StandardSchemaV1 = {
            "~standard": {
                validate: () => {
                    throw thrown;
                },
                vendor: "lunora-test",
                version: 1,
            },
        };
        const error = await failureOf(parseWorkflowParams(schema, {}, "order"));

        expect(error).toMatchObject({ code: "VALIDATION_ERROR" });
        expect(error.message).toContain("the schema threw — schema bug");
        expect(error.cause).toBe(thrown);
    });
});

describe(resolveWorkflowParams, () => {
    it("validates the decoded payload, so a wire-encoded bigint passes a bigint schema", async () => {
        expect.assertions(1);

        // A scheduled start stores its args in wire form; the schema must see the decoded value.
        const payload = encodeWire({ amount: 10n });

        await expect(resolveWorkflowParams({ exportName: "billing", payload, schema: v.object({ amount: v.bigint() }) })).resolves.toStrictEqual({
            amount: 10n,
        });
    });

    it("hands back the schema output as-is rather than decoding it a second time", async () => {
        expect.assertions(1);

        const at = new Date("2026-01-01T00:00:00.000Z");
        const toDate = schemaReturning({ value: { at } });

        await expect(resolveWorkflowParams({ exportName: "billing", payload: { at: at.toISOString() }, schema: toDate })).resolves.toStrictEqual({ at });
    });

    it("removes the ctx.parallel branch marker before the schema sees the payload", async () => {
        expect.assertions(1);

        const payload = { [BRANCH_MARKER_KEY]: { eventType: "lunora:branch:x", index: 0, parentClassName: "ParentWorkflow", parentId: "p" }, n: 1 };

        await expect(resolveWorkflowParams({ exportName: "child", payload, schema: strict })).resolves.toStrictEqual({ n: 1 });
    });

    it("keeps a root array and a top-level wire frame intact when no branch marker is present", async () => {
        expect.assertions(2);

        await expect(resolveWorkflowParams({ exportName: "list", payload: [1, 2] })).resolves.toStrictEqual([1, 2]);
        await expect(resolveWorkflowParams({ exportName: "amount", payload: encodeWire(10n) })).resolves.toBe(10n);
    });

    it("leaves a malformed branch marker for a strict schema to reject", async () => {
        expect.assertions(1);

        await expect(resolveWorkflowParams({ exportName: "child", payload: { [BRANCH_MARKER_KEY]: "invalid", n: 1 }, schema: strict })).rejects.toThrow(
            "Unrecognized key",
        );
    });

    it("decodes without a schema", async () => {
        expect.assertions(1);

        await expect(resolveWorkflowParams({ exportName: "billing", payload: encodeWire({ amount: 10n }) })).resolves.toStrictEqual({ amount: 10n });
    });
});

describe("defineWorkflow params", () => {
    it("carries the schema on the definition", () => {
        expect.assertions(1);

        const definition = defineWorkflow({ handler: () => undefined, params: orderParamsSchema });

        expect(definition.params).toBe(orderParamsSchema);
    });

    it("throws when params is not a Standard Schema", () => {
        expect.assertions(2);

        expect(() => defineWorkflow({ handler: () => undefined, params: { orderId: "string" } as unknown as StandardSchemaV1 })).toThrow(
            "`params` must be a Standard Schema",
        );
        expect(() =>
            defineWorkflow({
                handler: () => undefined,
                params: {
                    "~standard": {
                        validate: () => {
                            return { value: 1 };
                        },
                        version: 2,
                    },
                } as unknown as StandardSchemaV1,
            }),
        ).toThrow("`params` must be a Standard Schema");
    });

    it("infers the handler's params from the schema output and the caller's from its input", () => {
        expect.assertions(1);

        const definition = defineWorkflow({
            handler: (context) => {
                const handlerParams: OrderParams = context.params;

                // @ts-expect-error -- `orderId` is a string, not a number
                const wrong: number = context.params.orderId;

                return [handlerParams, wrong];
            },
            params: orderParamsSchema,
        });

        type CallerParams = NonNullable<(typeof definition)["__paramsInput"]>;

        // The caller may omit the defaulted `priority`, which the handler always has.
        const callerInput: CallerParams = { orderId: "1" };
        const callerSide: OrderParamsInput = callerInput;

        expect(callerSide).toStrictEqual({ orderId: "1" });
    });

    it("infers the handler's params from a Lunora validator", () => {
        expect.assertions(1);

        const definition = defineWorkflow({
            handler: (context) => {
                const { orderId } = context.params;

                // @ts-expect-error -- `orderId` is a string, not a number
                const wrong: number = context.params.orderId;

                return [orderId, wrong];
            },
            params: v.object({ orderId: v.string() }),
        });

        type CallerParams = NonNullable<(typeof definition)["__paramsInput"]>;

        // @ts-expect-error -- the caller must pass `orderId`
        const missing: CallerParams = {};

        expect(missing).toStrictEqual({});
    });

    it("lets a generated entrypoint run a workflow whose params schema is optional", () => {
        expect.assertions(1);

        const optional = defineWorkflow({ handler: (context) => context.params?.orderId, params: v.optional(v.object({ orderId: v.string() })) });

        // What codegen hands the entrypoint: `Params` inferred from the optional phantom.
        type Params = NonNullable<(typeof optional)["__params"]>;
        type DefinitionArgument = ConstructorParameters<typeof LunoraWorkflow<Params, string | undefined>>[2];

        const accepted: DefinitionArgument = optional;

        expect(accepted).toBe(optional);
    });

    it("keeps an explicit params type argument working without a schema", () => {
        expect.assertions(1);

        const definition = defineWorkflow<{ orderId: string }, string>({ handler: (context) => context.params.orderId });

        type CallerParams = NonNullable<(typeof definition)["__paramsInput"]>;

        const callerInput: CallerParams = { orderId: "1" };

        // @ts-expect-error -- the explicit params type is required on the caller side too
        const missing: CallerParams = {};

        expect([callerInput, missing]).toHaveLength(2);
    });
});
