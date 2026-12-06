/**
 * The `defineWorkflow({ params })` check, shared by every host's run entry so a
 * Cloudflare instance and a Node one reject the same payload the same way.
 * Node-safe: no `cloudflare:workers` import.
 */
import { LunoraError } from "@lunora/errors";
import { formatPath } from "@lunora/values";
import type { StandardSchemaV1 } from "@standard-schema/spec";

/** True when `value` carries a Standard Schema v1 `~standard` block with a `validate` function. */
const isStandardSchema = (value: unknown): value is StandardSchemaV1 => {
    if ((typeof value !== "object" && typeof value !== "function") || value === null) {
        return false;
    }

    const props = (value as { "~standard"?: { validate?: unknown; version?: unknown } })["~standard"];

    return props?.version === 1 && typeof props.validate === "function";
};

const issueLine = (issue: StandardSchemaV1.Issue): string => {
    const path = (issue.path ?? [])
        .map((segment) => (typeof segment === "object" ? segment.key : segment))
        .filter((key): key is number | string => typeof key === "string" || typeof key === "number");

    return path.length === 0 ? issue.message : `${formatPath(path)}: ${issue.message}`;
};

/**
 * Validate an instance's params against the workflow's schema and return the
 * schema's output. Async validators are awaited — unlike a procedure's args,
 * nothing here has to stay synchronous.
 *
 * A failure is a plain `VALIDATION_ERROR`, not a `NonRetryableError`: it is
 * thrown outside any step, where the engine errors the instance on the first
 * attempt either way, and Cloudflare replaces a `NonRetryableError`'s message
 * with a generic one — hiding the issue list from whoever started the instance.
 */
const parseWorkflowParams = async (schema: StandardSchemaV1, payload: unknown, exportName: string): Promise<unknown> => {
    const prefix = `@lunora/workflow: workflow "${exportName}" rejected its params`;
    let result: StandardSchemaV1.Result<unknown>;

    try {
        result = await schema["~standard"].validate(payload);
    } catch (error: unknown) {
        throw new LunoraError("VALIDATION_ERROR", `${prefix}: the schema threw`, { cause: error });
    }

    // Any defined `issues` is a failure, an empty array included: the spec treats only a
    // falsy `issues` as success, and the success arm's `value` would be absent here.
    if (result.issues !== undefined) {
        const detail = result.issues.length === 0 ? "validation failed" : result.issues.map((issue) => issueLine(issue)).join("; ");

        throw new LunoraError("VALIDATION_ERROR", `${prefix}: ${detail}`);
    }

    return result.value;
};

export { isStandardSchema, parseWorkflowParams };
