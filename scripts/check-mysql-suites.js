// @ts-check
/**
 * Keeps `@lunora/hyperdrive`'s MySQL job honest about which suites it runs.
 *
 * The job names its suites by path (`packages/hyperdrive/__tests__/mysql-suites.txt`), so a new
 * suite written against the MySQL harness would not be picked up and nothing else would notice,
 * and a listed path that vitest never collects (a typo, a moved file) is absent from the report
 * rather than failed. The suites also skip themselves where mysqld is unobtainable, so a run of
 * nothing reports green unless something counts the cases.
 *
 *   node scripts/check-mysql-suites.js list              print the listed suites, one per line
 *   node scripts/check-mysql-suites.js coverage          fail unless the list is exactly the suites
 *                                                        importing the MySQL harness
 *   node scripts/check-mysql-suites.js report <json>     fail unless the vitest JSON report passed at
 *                                                        least one case, skipped none, and ran every
 *                                                        listed suite
 *
 * Node builtins only, so every mode runs on a checkout without `node_modules`.
 */

import { appendFileSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const packageDir = join(rootDir, "packages/hyperdrive");
const listPath = "packages/hyperdrive/__tests__/mysql-suites.txt";
const harness = /_helpers\/(?:mysql-mem|rename-engines)/u;

const fail = (message) => {
    console.error(`::error file=${listPath}::${message}`);
    process.exit(1);
};

const listed = readFileSync(join(rootDir, listPath), "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));

const [mode, reportPath] = process.argv.slice(2);

if (mode === "list") {
    if (listed.length === 0) {
        fail("The MySQL suite list is empty.");
    }

    console.log(listed.join("\n"));
} else if (mode === "coverage") {
    const declared = readdirSync(join(packageDir, "__tests__"))
        .filter((name) => name.endsWith(".test.ts") && harness.test(readFileSync(join(packageDir, "__tests__", name), "utf8")))
        .map((name) => `__tests__/${name}`);
    const unlisted = declared.filter((suite) => !listed.includes(suite));
    const extra = listed.filter((suite) => !declared.includes(suite));

    if (unlisted.length > 0 || extra.length > 0) {
        fail(
            `The list must name exactly the suites using the MySQL harness. Not listed: [${unlisted.join(" ")}]. Listed but not using the harness: [${extra.join(" ")}].`,
        );
    }

    console.log(`The list names all ${declared.length} suites using the MySQL harness.`);
} else if (mode === "report" && reportPath !== undefined) {
    const report = JSON.parse(readFileSync(reportPath, "utf8"));
    const passed = report.numPassedTests;
    const skipped = report.numPendingTests + report.numTodoTests;

    if (process.env.GITHUB_STEP_SUMMARY) {
        appendFileSync(
            process.env.GITHUB_STEP_SUMMARY,
            `- MySQL parity on \`@lunora/hyperdrive\`: **${passed} cases executed** against a real mysqld (${skipped} skipped).\n`,
        );
    }

    if (passed === 0 || skipped > 0) {
        fail(`The MySQL suites passed ${passed} and skipped ${skipped} cases. This job exists so the gate cannot pass by skipping.`);
    }

    // vitest reports each file by absolute path.
    const reported = new Set(report.testResults.map((result) => result.name));
    const missing = listed.filter((suite) => !reported.has(resolve(packageDir, suite)));

    if (missing.length > 0) {
        fail(`The list names ${missing.join(", ")}, which the run did not execute.`);
    }

    console.log(`All ${listed.length} listed suites ran: ${passed} cases passed.`);
} else {
    console.error("Usage: node scripts/check-mysql-suites.js list | coverage | report <vitest-json>");
    process.exit(2);
}
