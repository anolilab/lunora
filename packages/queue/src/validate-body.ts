/**
 * Standard Schema checks for queue and topic message bodies, shared by the
 * producer (`create-queues.ts`, `topics.ts`) and the consumer (`dispatch.ts`).
 * Always awaited, so a schema with an async `validate` works on both ends.
 */
import { LunoraError } from "@lunora/errors";
import type { StandardSchemaV1 } from "@standard-schema/spec";

/** The most issues spelled out in an error or log line; the rest are counted. */
const MAX_LISTED_ISSUES = 5;

/**
 * `error` spells out the validator's own messages for the caller that supplied the body. `safe` is
 * for logs and capture records, where the body came from elsewhere: validator messages, path keys
 * and exception text can quote body values, so it carries only a count or a fixed reason.
 */
type BodyVerdict = { error: string; kind: "invalid" | "threw"; safe: string } | { kind: "valid"; value: unknown };

const segmentKey = (segment: PropertyKey | StandardSchemaV1.PathSegment): string => String(typeof segment === "object" ? segment.key : segment);

/** `path: message` for each issue, capped. For the producer's own caller only; see {@link BodyVerdict}. */
const describeIssues = (issues: ReadonlyArray<StandardSchemaV1.Issue>): string => {
    const listed = issues.slice(0, MAX_LISTED_ISSUES).map((issue) => {
        const path = (issue.path ?? []).map((segment) => segmentKey(segment)).join(".");

        return path === "" ? issue.message : `${path}: ${issue.message}`;
    });
    const rest = issues.length - listed.length;

    return rest > 0 ? `${listed.join("; ")}; and ${String(rest)} more` : listed.join("; ");
};

/**
 * Run `schema` over `body`. A validator that throws is reported as `threw`, not
 * `invalid`: that is a defect in the schema rather than a verdict on the body, so
 * the consumer retries instead of discarding the message.
 */
const checkBody = async (schema: StandardSchemaV1, body: unknown): Promise<BodyVerdict> => {
    try {
        const result = await schema["~standard"].validate(body);

        // `issues` is the spec's discriminant, and an empty array still means failure.
        return result.issues === undefined
            ? { kind: "valid", value: result.value }
            : { error: describeIssues(result.issues), kind: "invalid", safe: `${String(result.issues.length)} schema issue(s)` };
    } catch (error) {
        return { error: error instanceof Error ? error.message : String(error), kind: "threw", safe: "the schema's validate threw" };
    }
};

/** Producer-side guard: refuse a body that fails `schema`, before anything reaches the binding. */
const assertBody = async (schema: StandardSchemaV1, body: unknown, where: string): Promise<void> => {
    const verdict = await checkBody(schema, body);

    if (verdict.kind === "valid") {
        return;
    }

    throw new LunoraError(
        verdict.kind === "invalid" ? "VALIDATION_ERROR" : "INTERNAL",
        `@lunora/queue: ${where} body ${verdict.kind === "invalid" ? "does not match the declared schema" : "could not be checked, the schema's validate threw"} (${verdict.error})`,
    );
};

/** Check every body of a batch before any is sent, naming the first message that fails. */
const assertBatchBodies = async (schema: StandardSchemaV1, messages: ReadonlyArray<{ body: unknown }>, where: string): Promise<void> => {
    for (const [index, message] of messages.entries()) {
        // eslint-disable-next-line no-await-in-loop -- stops at the first bad body, and a batch is at most 100
        await assertBody(schema, message.body, `${where} message ${String(index)}`);
    }
};

export type { BodyVerdict };
export { assertBatchBodies, assertBody, checkBody };
