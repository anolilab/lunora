/// <reference types="vitest" />
import codspeedPlugin from "@codspeed/vitest-plugin";
import type { ViteUserConfig } from "vitest/config";
import { defineConfig } from "vitest/config";

/**
 * Shared Vitest config for benchmark (`vitest bench`) runs.
 *
 * Kept separate from `get-vitest-config` because:
 *
 *  - The CodSpeed plugin must only load on bench runs (under CodSpeed CI it
 *    instruments the benches; locally it is a transparent pass-through).
 *  - Several packages (`@lunora/do`, `@lunora/d1`, `@lunora/runtime`,
 *    `@lunora/scheduler`) drive their main suite through the Cloudflare
 *    `vitest-plugin` and/or a `projects` config whose `include` is scoped
 *    to `__tests__/`. Benches must run in plain Node — workerd can't boot in CI
 *    — so they get this dedicated, pool-free config instead.
 *
 * `benchmark.include` covers both `.bench.ts` and `.bench.tsx` (mail renders
 * React Email templates), and JSX is compiled with the automatic runtime so
 * `.tsx` benches need no explicit `React` import.
 *
 * `codspeed` defaults to the root install of `@codspeed/vitest-plugin`. Under
 * CodSpeed it swaps in its own `benchmark.provider` and picks it by the version of
 * the `vitest` copy it resolves, so a package that resolves a different vitest
 * variant (`@lunora/vite`, on Vite 8, gets its own peer variant) passes the plugin
 * from its own config to keep the two on the same copy. Passing it does not help
 * when only an optional peer of vitest splits the variant (a package pinning
 * another `@noble/hashes` than jsdom's): pnpm still dedupes the plugin to the root
 * variant, so align the pin with the root graph instead.
 *
 * Benches are written as `test(name, async ({ bench }) => { await bench(name, fn).run(options) })`:
 * Vitest 5 has no top-level `bench` export. `vitest bench` runs only the files
 * `benchmark.include` matches, as a separate benchmark project; a plain `vitest run`
 * never picks them up, since the default test `include` does not match `*.bench.ts`.
 */
export const getBenchConfig = (options: ViteUserConfig = {}, codspeed: () => unknown = codspeedPlugin) =>
    defineConfig({
        ...options,
        esbuild: {
            jsx: "automatic",
            jsxImportSource: "react",
            ...options.esbuild,
        },
        // `unknown`, then cast: a caller's own plugin instance is typed against ITS
        // vite (the reason it passes one), not this file's, and the two `Plugin`
        // types differ only across vite majors, never at runtime.
        plugins: [codspeed() as NonNullable<ViteUserConfig["plugins"]>[number], ...(options.plugins ?? [])],
        test: {
            environment: "node",
            // CodSpeed instruments benches under cachegrind (~50-100x slower than
            // a normal run), so `beforeAll` seeding that finishes in well under a
            // second locally blows past Vitest's default 10s hook timeout in CI —
            // surfacing as "Hook timed out in 10000ms" and, when the seed never
            // lands, downstream "document not found" errors in patch/replace
            // benches. Give the hooks a generous ceiling.
            hookTimeout: 300_000,
            // Under Vitest 5 a bench is a `test`, so this timeout covers its whole
            // CodSpeed run: 7 warm-up calls and one measured call under cachegrind, which
            // a codegen, Vite config or Rspack build bench cannot finish in minutes. Not
            // `0`: Vitest builds the benchmark project with `max(60_000, testTimeout)`,
            // so "no timeout" became a 60s one and every heavy bench timed out. An hour
            // lets a slow bench finish; the workflow's job timeout bounds the whole run.
            testTimeout: 3_600_000,
            ...options.test,
            benchmark: {
                include: ["__bench__/**/*.bench.{ts,tsx}"],
                ...options.test?.benchmark,
            },
        },
    });
