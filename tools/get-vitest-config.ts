/// <reference types="vitest" />
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";

import type { ViteUserConfig } from "vitest/config";
import { configDefaults, coverageConfigDefaults, defineConfig } from "vitest/config";

const VITEST_SEQUENCE_SEED = Date.now();

/**
 * Worker cap per vitest instance, so concurrent instances do not oversubscribe
 * the machine between them.
 *
 * Vitest defaults to roughly one worker per core. That is right for ONE instance
 * and wrong for how this repo runs its suite: `vis` starts several package tasks
 * at a time, so the instances starve each other and time-bounded tests fail.
 *
 * Keyed on `VIS_TASK_SLOTS`, which vis sets in every task it spawns to declare
 * how many it runs at once. Reading it rather than mirroring `vis.config.ts`
 * means the two cannot drift, and a STANDALONE run
 * (`pnpm --filter <pkg> run test`) sees no variable and keeps vitest's default —
 * which matters, because the cap makes a single-package run about twice as slow
 * and that is the inner dev loop.
 *
 * The divisor is `availableParallelism()`, not `cpus().length`: the two agree on
 * a developer machine but not inside a CPU-limited container, which is what a CI
 * runner is. `cpus()` reports the HOST's processors, so a 2-core executor on a
 * 64-core host would compute a cap of 12 and rebuild the oversubscription this
 * exists to prevent.
 */
const visTaskSlots = Number.parseInt(process.env["VIS_TASK_SLOTS"] ?? "", 10);
export const MAX_WORKERS = Number.isFinite(visTaskSlots) && visTaskSlots > 1 ? Math.max(1, Math.floor((availableParallelism() || visTaskSlots) / visTaskSlots)) : undefined;

export interface CoverageThresholds {
    branches?: number;
    functions?: number;
    lines?: number;
    statements?: number;
}

/**
 * Default coverage floor for every package on the shared config. Packages that
 * sit below it get an explicit lower override at their call site (with a
 * `// ratchet:` comment) and raise it over time instead of blocking.
 *
 * Thresholds only apply when coverage is enabled (`vitest run --coverage`, the
 * `test:coverage` scripts); plain `vitest run` is unaffected. `workerd` projects
 * run without coverage (v8/`node:inspector` is unsupported in
 * `@cloudflare/vitest-plugin`), so they do not inherit this floor.
 */
export const DEFAULT_COVERAGE_THRESHOLDS: Required<CoverageThresholds> = {
    branches: 70,
    functions: 80,
    lines: 80,
    statements: 80,
};

/**
 * The timeouts and worker cap every suite runs under. `getVitestConfig` spreads them into the root
 * `test`; an inline project with `extends: false` inherits nothing from the root, so it spreads them
 * into its own `test` instead.
 */
export const EXECUTION_OPTIONS = {
    hookTimeout: 30_000,
    testTimeout: 30_000,
    ...(MAX_WORKERS === undefined ? {} : { maxWorkers: MAX_WORKERS }),
};

// https://vitejs.dev/config/
export const getVitestConfig = (options: ViteUserConfig = {}, coverageThresholds: CoverageThresholds = {}) => {
    console.log("VITEST_SEQUENCE_SEED", VITEST_SEQUENCE_SEED);

    return defineConfig({
        ...options,
        test: {
            ...configDefaults,
            coverage: {
                ...coverageConfigDefaults,
                provider: "v8",
                reporter: ["clover", "cobertura", "lcov", "text", "html"],
                include: ["src"],
                exclude: [
                    ...(coverageConfigDefaults.exclude ?? []),
                    "__fixtures__/**",
                    "__bench__/**",
                    "scripts/**",
                    "src/**/types.ts",
                    "src/module.d.ts",
                    "src/reset.d.ts",
                    "e2e",
                    "**/node_modules/**",
                    "**/dist/**",
                ],
                thresholds: {
                    ...DEFAULT_COVERAGE_THRESHOLDS,
                    ...coverageThresholds,
                },
            },
            environment: "node",
            // Node 25+ ships Web Storage on by default: `globalThis.localStorage`
            // and `sessionStorage` exist as getters that return `undefined` unless
            // `--localstorage-file` is given. Vitest's jsdom environment only
            // installs a window property the Node global does not already have, so
            // jsdom's Storage is never wired in and every `localStorage.*` call
            // throws. In a component suite that throw lands in an `afterEach`,
            // which skips Testing Library's cleanup: trees pile up across tests
            // ("Found multiple elements") and roots left mounted can run React
            // work after jsdom is torn down ("window is not defined"). Turning the
            // Node implementation off restores jsdom's; the flag is accepted (and
            // a no-op) on every Node the `engines` range allows.
            execArgv: ["--no-experimental-webstorage"],
            hideSkippedTests: true,
            // Not keyed on CI: a local run is the more contended environment. The
            // worker cap (see MAX_WORKERS) is the fix, these timeouts the backstop.
            ...EXECUTION_OPTIONS,
            reporters: process.env.CI
                ? process.env.CI_PREFLIGHT
                    ? ["dot", "github-actions"]
                    : ["dot"]
                : ["default"],
            sequence: {
                seed: VITEST_SEQUENCE_SEED,
                // `seed` is inert without `shuffle` — Vitest only consumes the seed when it
                // is randomizing. File-level only: within-file order is legitimately
                // load-bearing in some suites.
                ...(process.env.LUNORA_SHUFFLE === "1" ? { shuffle: { files: true, tests: false } } : {}),
            },
            silent: process.env.CI ? "passed-only" : false,
            typecheck: {
                enabled: false,
            },
            ...options.test,
            exclude: [...configDefaults.exclude, "__fixtures__/**", ...(options.test?.exclude ?? [])],
            setupFiles: [
                ...(process.env.LUNORA_TEST_RUNTIME === undefined ? [] : [fileURLToPath(new URL("assert-test-runtime.mjs", import.meta.url))]),
                ...[options.test?.setupFiles ?? []].flat(),
            ],
        },
    });
};
