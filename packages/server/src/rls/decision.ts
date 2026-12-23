import { LunoraError } from "@lunora/errors";

import { isPlainObject } from "../../../../shared/is-plain-object";
import type { Policy, PolicyContext, PolicyDecision } from "./types";
import { assertWhereShape } from "./where-match";

const isThenable = (value: unknown): boolean => typeof value === "object" && value !== null && typeof Reflect.get(value, "then") === "function";

const describeDecision = (decision: unknown): string => {
    if (isThenable(decision)) {
        return "a Promise (a policy's `when` must be synchronous)";
    }

    if (decision === null) {
        return "null";
    }

    return typeof decision === "object" ? "a non-plain object" : typeof decision;
};

/**
 * Run `policy.when` and accept only a decision the evaluators can read: `true`, `false`, `undefined`,
 * or a plain predicate object whose `AND`/`OR`/`NOT` are well formed.
 *
 * Anything else used to fall through to the predicate branch, where a Promise (an `async when`), a
 * `Date` or a `Map` has no own keys and reads as `{}`, which grants every row. A malformed group
 * compiled as allow-all in SQL but was denied by the row matcher. Both fail closed here, naming the
 * policy, so the author sees the mistake instead of an open table.
 */
const decide = <Context>(policy: Policy<Context>, context: PolicyContext<Context>): PolicyDecision => {
    const decision: unknown = policy.when(context);

    if (decision !== true && decision !== false && decision !== undefined) {
        const where = `${policy.effect === "forbid" ? "forbid " : ""}policy on "${policy.table}" (${policy.on})`;

        if (!isPlainObject(decision)) {
            throw new LunoraError(
                "INTERNAL",
                `${where} returned ${describeDecision(decision)}; a decision is true, false, undefined or a plain predicate object`,
            );
        }

        try {
            assertWhereShape(decision);
        } catch (error) {
            throw new LunoraError("INTERNAL", `${where} returned a malformed predicate: ${error instanceof Error ? error.message : String(error)}`);
        }
    }

    return decision;
};

export default decide;
