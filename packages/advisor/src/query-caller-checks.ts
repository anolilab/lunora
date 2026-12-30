/**
 * One live query that checks its caller inside its handler and then reads rows that do not depend on
 * them: the input of the `caller_check_in_query` lint. Produced by the codegen feeder, which records a
 * query only when it can read every use of the caller in it. Runtime callers don't supply this, so the
 * lint finds nothing there.
 */
export interface AdvisorQueryCallerCheck {
    /** The first check, as written: `await requireMember(ctx, channelId)`, or the condition of an `if`. */
    check: string;
    /** The exported query. */
    exportName: string;
    /** Source file relative to the lunora dir, without extension. */
    file: string;
    /** 1-based line of the check. */
    line: number;
}
