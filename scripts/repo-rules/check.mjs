#!/usr/bin/env node
/**
 * Runs the repository rules (`rules.mjs`) over every tracked file and compares the findings with `baseline.json`.
 *
 * The baseline holds how many findings each file had when a rule was added. A file may not go above its number, so old code
 * can be cleaned up over time while new code has to follow the rule.
 *
 * node scripts/repo-rules/check.mjs            fail on a new finding
 * node scripts/repo-rules/check.mjs --update   write the baseline again, after a cleanup or a moved file
 *
 * With `--base <commit>`, as in CI, a file may also have as many findings as it has in that commit.
 */
/* oxlint-disable no-console */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { alreadyThere, commitTree, compareWithBaseline, countFindings, gitTree, mergeBaselines, runRules } from "./engine.mjs";
import rules from "./rules.mjs";

const BASELINE = join(import.meta.dirname, "baseline.json");
const ROOT = join(import.meta.dirname, "../..");
const findings = runRules(rules, gitTree(ROOT));
const { base, update } = parseArgs({ options: { base: { type: "string" }, update: { type: "boolean" } } }).values;

if (update) {
    writeFileSync(BASELINE, `${JSON.stringify(countFindings(findings), undefined, 4)}\n`);
    console.log(`repo-rules: wrote the baseline (${String(findings.length)} findings).`);
} else {
    const baseline = JSON.parse(readFileSync(BASELINE, "utf8"));
    let result = compareWithBaseline(findings, baseline);

    if (base !== undefined && result.excess.length > 0) {
        const known = mergeBaselines(baseline, alreadyThere(rules, commitTree(ROOT, base), result.excess));

        result = { ...compareWithBaseline(findings, known), lower: result.lower };
    }

    const { allowed, excess, lower } = result;

    if (lower.length > 0) {
        console.log(`repo-rules: ${String(lower.length)} baseline entries are higher than needed; run \`node scripts/repo-rules/check.mjs --update\`.`);
    }

    if (excess.length > 0) {
        for (const { line, message, path, rule } of excess) {
            const known = allowed(rule, path);

            console.error(`${path}:${String(line)} ${rule}\n    ${message}${known > 0 ? ` (${String(known)} in this file are older and allowed)` : ""}`);
        }

        console.error("\nFix the new ones. If a rule is wrong for one line, put `// repo-rule-disable-next-line <rule> -- <reason>` above it.");
        process.exitCode = 1;
    } else {
        console.log(`repo-rules: ${String(rules.length)} rules, no new findings (${String(findings.length)} known ones).`);
    }
}
