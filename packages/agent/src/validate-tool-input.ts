import type { Schema } from "@ai-sdk/provider-utils";
import type { Schema as JsonSchema, Validator } from "@cfworker/json-schema";

/** The slice of a `jsonSchema(...)` result this module reads; a zod or standard schema has no `jsonSchema` key. */
interface JsonSchemaLike {
    jsonSchema?: Schema["jsonSchema"];
    validate?: unknown;
}

const validators = new WeakMap<object, Promise<Validator>>();

/**
 * Check a model's tool arguments against the tool's JSON Schema, for a schema the AI SDK cannot
 * check itself.
 *
 * The SDK validates through `schema.validate`, which a bare `jsonSchema(...)` does not have, so
 * `safeValidateTypes` waves its arguments straight through to `execute`. That covers every
 * built-in tool here and the documented `functionTool` shape. A schema that does carry `validate`
 * (or is a zod or standard schema) was already checked by the SDK, which marks a failing call
 * `invalid` before the loop sees it, so those are skipped.
 *
 * `@cfworker/json-schema` interprets the schema without code generation. Ajv compiles with
 * `new Function`, which workerd refuses.
 * @returns the failure text for the model, or `undefined` when the input is acceptable.
 */
const toolInputProblem = async (inputSchema: unknown, input: unknown): Promise<string | undefined> => {
    if (typeof inputSchema !== "object" || inputSchema === null) {
        return undefined;
    }

    const { jsonSchema, validate } = inputSchema as JsonSchemaLike;

    if (validate !== undefined || jsonSchema === undefined) {
        return undefined;
    }

    // Per schema object: the `jsonSchema` getter resolves a lazy schema once and the validator
    // resolves `$ref`s up front, neither of which should repeat per call.
    let pending = validators.get(inputSchema);

    if (pending === undefined) {
        pending = (async () => {
            const { Validator: JsonSchemaValidator } = await import("@cfworker/json-schema");

            // Draft 7 is what the AI SDK and MCP servers emit.
            const resolved = (await jsonSchema) as JsonSchema;

            return new JsonSchemaValidator(resolved, "7");
        })();
        validators.set(inputSchema, pending);
    }

    const validator = await pending;
    const result = validator.validate(input);

    if (result.valid) {
        return undefined;
    }

    // The instance location names the argument; the value itself stays out of the text.
    return result.errors.map((error) => `${error.instanceLocation}: ${error.error}`).join("; ");
};

// eslint-disable-next-line import/prefer-default-export -- named export by package convention
export { toolInputProblem };
