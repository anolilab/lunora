/**
 * Shared "which findings are ERROR-level" read for a {@link CodegenResult}.
 *
 * Owns the filter + dedup + sort of the ERROR-level advisory and platform
 * diagnostic names for every caller that gates a run on codegen's output.
 * Presentation (wording, combining the two, strict/CI opt-outs) stays with callers.
 */
import type { Finding } from "@lunora/advisor";

import { compareCodeUnits } from "../../../shared/compare-code-units";
import type { PlatformDiagnostic } from "./platform-target";
import type { CodegenResult } from "./run-codegen";

const sortedUniqueNames = (names: Iterable<string>): ReadonlyArray<string> => [...new Set(names)].toSorted(compareCodeUnits);

/** Deduplicated, sorted names of every ERROR-level advisory in `advisories`. */
const errorAdvisoryNames = (advisories: ReadonlyArray<Pick<Finding, "level" | "name" | "suppressed">>): ReadonlyArray<string> =>
    sortedUniqueNames(advisories.filter((advisory) => advisory.level === "ERROR" && advisory.suppressed === undefined).map((advisory) => advisory.name));

/** Deduplicated, sorted names of every error-level platform diagnostic in `platformDiagnostics`. */
const errorPlatformDiagnosticNames = (platformDiagnostics: ReadonlyArray<Pick<PlatformDiagnostic, "level" | "name">>): ReadonlyArray<string> =>
    sortedUniqueNames(platformDiagnostics.filter((diagnostic) => diagnostic.level === "error").map((diagnostic) => diagnostic.name));

/**
 * Convenience read combining both categories from a full {@link CodegenResult} —
 * the shape the bundler plugins need, which (unlike the CLI's `lunora
 * codegen`/`lunora deploy`) folds ERROR-level advisories and platform
 * diagnostics into a single blocking message with no strict/CI opt-out.
 */
const describeErrorLevelFindings = (
    result: Pick<CodegenResult, "advisories" | "platformDiagnostics">,
): { advisoryNames: ReadonlyArray<string>; platformDiagnosticNames: ReadonlyArray<string> } => {
    return {
        advisoryNames: errorAdvisoryNames(result.advisories),
        platformDiagnosticNames: errorPlatformDiagnosticNames(result.platformDiagnostics),
    };
};

export { describeErrorLevelFindings, errorAdvisoryNames, errorPlatformDiagnosticNames, sortedUniqueNames };
