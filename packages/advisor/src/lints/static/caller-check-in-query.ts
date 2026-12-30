import emit from "../../finding";
import type { Lint } from "../../types";

/**
 * Suggests `.guard()` for a public query whose handler checks who is asking and then reads the same rows for
 * everyone who passes.
 *
 * A handler that reads its caller is run once per subscriber on every write, because the runtime cannot know that the
 * rows came out the same. With the check in a `.guard()` step, the handler runs once for all of them.
 *
 * INFO: the query is correct as written, and the author knows better than the analysis whether the rows are shared.
 */
const callerCheckInQuery: Lint = {
    categories: ["PERFORMANCE"],
    description:
        "A public `query` checks its caller inside the handler and then reads rows that do not depend on who is asking. Each write runs such a query again for every subscriber.",
    facing: "INTERNAL",
    level: "INFO",
    name: "caller_check_in_query",
    remediation:
        "Move the check into a `.guard()` step in front of `.query(...)`. It gets `{ args, ctx }` and throws to refuse the caller. To answer without rows instead of refusing, return a value such as `{ signedIn: false }`, which the handler receives as `grant`. The handler then runs once for everyone with the same grant.",
    run: (context) =>
        (context.queryCallerChecks ?? []).map(({ check, exportName, file, line }) =>
            emit(callerCheckInQuery, {
                cacheKey: `caller_check_in_query:${file}:${exportName}`,
                detail: `\`${exportName}\` (${file}:${line.toString()}) checks its caller with \`${check}\` and then reads the same rows for everyone who passes, so each write runs it again for every subscriber. Move the check to \`.guard()\` to run it once.`,
                metadata: { check, exportName, file, line },
            }),
        ),
    source: "static",
    title: "Caller check inside a shared query",
};

export default callerCheckInQuery;
