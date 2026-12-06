import { v } from "@lunora/values";
import type { StandardSchemaV1 } from "@standard-schema/spec";
import { describe, expect, it } from "vitest";

import { defineWorkflow } from "../src/define-workflow";
import { parseWorkflowParams } from "../src/parse-params";
import type { OrderParams, OrderParamsInput } from "./order-params-schema";
import { orderParamsSchema } from "./order-params-schema";

const schemaReturning = (result: StandardSchemaV1.Result<unknown> | Promise<StandardSchemaV1.Result<unknown>>): StandardSchemaV1 => {
    return { "~standard": { validate: () => result, vendor: "lunora-test", version: 1 } };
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

    it("treats an empty issues array as a failure", async () => {
        expect.assertions(2);

        const error = await failureOf(parseWorkflowParams(schemaReturning({ issues: [] }), {}, "order"));

        expect(error).toMatchObject({ code: "VALIDATION_ERROR" });
        expect(error.message).toContain("validation failed");
    });

    it("fails with a validation error when the schema throws, keeping the thrown error as the cause", async () => {
        expect.assertions(2);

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
        expect(error.cause).toBe(thrown);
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
