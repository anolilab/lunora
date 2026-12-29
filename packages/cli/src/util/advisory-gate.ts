/**
 * The ERROR-advisory gate shared by `lunora codegen` and `lunora deploy`, opted out of with
 * `--no-strict-advisories`; strictness defaults to CI detection.
 */
import type { Finding } from "@lunora/advisor";
import { errorAdvisoryNames } from "@lunora/codegen";

interface AdvisoryGateOptions {
    /** The command's own `--strict-advisories`/`--no-strict-advisories` option; `undefined` falls back to CI detection. */
    strictAdvisories?: boolean;
}

interface AdvisoryGateResult<TAdvisory extends Pick<Finding, "level" | "name" | "suppressed">> {
    /** Every unsuppressed ERROR-level advisory found, regardless of `strict` — callers report the count even when not blocking. */
    errorAdvisories: ReadonlyArray<TAdvisory>;
    /** Deduplicated, sorted names of `errorAdvisories`, ready to join into a message. */
    names: ReadonlyArray<string>;
    /** True when `errorAdvisories` is non-empty AND the gate is strict — the caller's abort signal. */
    shouldBlock: boolean;
}

/**
 * CI is the default gate: a pipeline should fail on an ERROR advisory, a
 * local run should not have its workflow interrupted by one.
 */
const resolveStrictAdvisories = (options: AdvisoryGateOptions): boolean =>
    options.strictAdvisories ?? (process.env["CI"] !== undefined && process.env["CI"] !== "");

/**
 * Filter, dedup+sort names, and decide whether `strict` mode should block the
 * run. Callers append their own remediation tail to the message they build
 * from `names`/`errorAdvisories.length`.
 *
 * Generic over the advisory shape (rather than pinned to `@lunora/advisor`'s
 * full `Finding`) because `lunora codegen`'s own result type re-maps
 * `Finding` down to a plain `{ detail, level, name, remediation }` for its
 * JSON output — this only ever reads `level`/`name`, so it accepts either.
 */
const evaluateAdvisoryGate = <TAdvisory extends Pick<Finding, "level" | "name" | "suppressed">>(
    advisories: ReadonlyArray<TAdvisory>,
    strict: boolean,
): AdvisoryGateResult<TAdvisory> => {
    const errorAdvisories = advisories.filter((advisory) => advisory.level === "ERROR" && advisory.suppressed === undefined);

    return { errorAdvisories, names: errorAdvisoryNames(advisories), shouldBlock: errorAdvisories.length > 0 && strict };
};

export { evaluateAdvisoryGate, resolveStrictAdvisories };
