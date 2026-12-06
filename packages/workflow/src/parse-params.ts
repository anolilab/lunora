/**
 * The `defineWorkflow({ params })` check, run by `resolveWorkflowParams` on
 * every host. Node-safe: no `cloudflare:workers` import.
 */
import { LunoraError } from "@lunora/errors";
import { formatPath, standardIssuePath } from "@lunora/values";
import type { StandardSchemaV1 } from "@standard-schema/spec";

const issueLine = (issue: StandardSchemaV1.Issue): string => {
    const path = standardIssuePath(issue.path);

    if (path.length === 0) {
        return issue.message;
    }

    const where = formatPath(path);

    // A `v.*` validator already names the path in its message ("Expected string at
    // orderId, …"); third-party ones mostly do not.
    return issue.message.includes(where) ? issue.message : `${where}: ${issue.message}`;
};

/**
 * Validate decoded params against the workflow's schema and return the schema's
 * output. Async validators are awaited — unlike a procedure's args, nothing here
 * has to stay synchronous.
 *
 * A failure is a plain `VALIDATION_ERROR`, not a `NonRetryableError`: it is
 * thrown outside any step, where the engine errors the instance on the first
 * attempt either way, and Cloudflare replaces a `NonRetryableError`'s message
 * with a generic one — hiding the issue list from whoever started the instance.
 */
const parseWorkflowParams = async <Output>(schema: StandardSchemaV1<unknown, Output>, payload: unknown, exportName: string): Promise<Output> => {
    const prefix = `@lunora/workflow: workflow "${exportName}" rejected its params`;
    let result: StandardSchemaV1.Result<Output>;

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

// eslint-disable-next-line import/prefer-default-export -- named export by package convention; run-context.ts imports it
export { parseWorkflowParams };
