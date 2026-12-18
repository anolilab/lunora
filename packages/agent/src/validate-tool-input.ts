import type { Schema } from "@ai-sdk/provider-utils";
import type { Schema as JsonSchema, SchemaDraft, Validator } from "@cfworker/json-schema";

/** The slice of a `jsonSchema(...)` result this module reads; a zod or standard schema has no `jsonSchema` key. */
interface JsonSchemaLike {
    jsonSchema?: Schema["jsonSchema"];
    validate?: unknown;
}

const validators = new WeakMap<object, Promise<Validator>>();

/**
 * The validator dialect a schema declares. An undeclared one gets 2019-09, the closest superset of
 * Draft 7 that also enforces `dependentRequired` and constraints beside a `$ref`.
 */
const draftOf = (schema: JsonSchema): SchemaDraft => {
    const declared = typeof schema.$schema === "string" ? schema.$schema : "";

    if (declared.includes("2020-12")) {
        return "2020-12";
    }

    // Draft 6 ignores keywords beside a `$ref` as Draft 7 does, and the validator has no 6 dialect.
    if (declared.includes("draft-07") || declared.includes("draft-06")) {
        return "7";
    }

    if (declared.includes("draft-04")) {
        return "4";
    }

    return "2019-09";
};

/**
 * Whether the SDK leaves this schema's arguments unchecked: a bare `jsonSchema(...)`, with a
 * `jsonSchema` key and no `validate`. The one condition both the loop (to skip a durable step)
 * and {@link toolInputProblem} rely on.
 */
const needsJsonSchemaCheck = (inputSchema: unknown): inputSchema is object => {
    if (typeof inputSchema !== "object" || inputSchema === null) {
        return false;
    }

    const { jsonSchema, validate } = inputSchema as JsonSchemaLike;

    return validate === undefined && jsonSchema !== undefined;
};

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
    if (!needsJsonSchemaCheck(inputSchema)) {
        return undefined;
    }

    const { jsonSchema } = inputSchema as JsonSchemaLike;

    // Per schema object: the `jsonSchema` getter resolves a lazy schema once and the validator
    // resolves `$ref`s up front, neither of which should repeat per call.
    let pending = validators.get(inputSchema);

    if (pending === undefined) {
        pending = (async () => {
            const { Validator: JsonSchemaValidator } = await import("@cfworker/json-schema");
            const resolved = (await jsonSchema) as JsonSchema;

            return new JsonSchemaValidator(resolved, draftOf(resolved));
        })();
        validators.set(inputSchema, pending);
    }

    let result: ReturnType<Validator["validate"]>;

    try {
        const validator = await pending;

        result = validator.validate(input);
    } catch {
        // A schema that cannot be built (an unresolvable `$ref`, a malformed keyword) is the
        // tool's fault, not the run's: fail closed with a tool result and let a later call retry.
        validators.delete(inputSchema);

        return "the tool's input schema could not be checked";
    }

    if (result.valid) {
        return undefined;
    }

    // The instance location names the argument; the value itself stays out of the text.
    return result.errors.map((error) => `${error.instanceLocation}: ${error.error}`).join("; ");
};

export { needsJsonSchemaCheck, toolInputProblem };
