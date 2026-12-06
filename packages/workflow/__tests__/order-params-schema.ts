import type { StandardSchemaV1 } from "@standard-schema/spec";

interface OrderParamsInput {
    orderId: string;
    priority?: "high" | "normal";
}

interface OrderParams {
    orderId: string;
    priority: "high" | "normal";
}

/** How many times {@link orderParamsSchema} validated a payload. */
const orderParamsLog = { validations: 0 };

/**
 * A hand-built Standard Schema whose input and output differ (it fills a default),
 * the way a zod `.default()` does — so the tests can tell which side a type or a
 * runtime value came from without a third-party validator.
 */
const orderParamsSchema: StandardSchemaV1<OrderParamsInput, OrderParams> = {
    "~standard": {
        validate: (value) => {
            orderParamsLog.validations += 1;

            const candidate = value as Partial<OrderParamsInput> | null | undefined;

            if (typeof candidate?.orderId !== "string") {
                return { issues: [{ message: "Expected string", path: ["orderId"] }] };
            }

            return { value: { orderId: candidate.orderId, priority: candidate.priority ?? "normal" } };
        },
        vendor: "lunora-test",
        version: 1,
    },
};

export type { OrderParams, OrderParamsInput };
export { orderParamsLog, orderParamsSchema };
