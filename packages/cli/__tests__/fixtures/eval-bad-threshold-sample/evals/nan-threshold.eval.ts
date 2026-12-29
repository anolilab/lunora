import { evaluate, exactMatchScorer } from "@lunora/testing";

/**
 * A trivially-passing eval whose `threshold` export is `NaN` — used by
 * `eval.test.ts` to prove an invalid per-eval `threshold` fails THAT eval
 * with a diagnosable error, and never even runs `run()`.
 */
export default {
    name: "nan-threshold",
    run: async () => evaluate([{ expected: "yes", input: "a" }], () => "yes", [exactMatchScorer()]),
    threshold: Number.NaN,
};
