import { fileURLToPath } from "node:url";

import { cloudflareTest } from "@cloudflare/vitest-plugin";
import type { TestProjectInlineConfiguration } from "vitest/config";
import { configDefaults, coverageConfigDefaults, defineConfig } from "vitest/config";

/**
 * Coverage needs both this block and `package.json`'s `test:coverage` script: vis
 * synthesizes no target without the script, which leaves this app out of the
 * repo's coverage gate. Generated code and vendored shadcn are excluded.
 */

/**
 * The `workerd` project — a real `BoxSessionDO` over a real hibernatable
 * WebSocket (`__tests__/workerd/`) — runs only with `LUNORA_WORKERD_TESTS=1`,
 * the same gate as the packages' workerd projects (`packages/do/vitest.config.ts`
 * has the rationale): coverage cannot run inside workerd, and some sandboxes
 * cannot boot it at all. The node project is the default `pnpm run test`.
 */
const runWorkerd = process.env.LUNORA_WORKERD_TESTS === "1";

const nodeProject: TestProjectInlineConfiguration = {
    extends: true,
    resolve: {
        alias: {
            // `BoxSessionDO` extends the workerd-only `cloudflare:workers` `DurableObject`;
            // under node it is a minimal stub, so the session's logic tests with fakes.
            "cloudflare:workers": fileURLToPath(new URL("__tests__/__stubs__/cloudflare-workers.ts", import.meta.url)),
            // tsconfig's `@/*` path, for the studio components a test renders (vite.config.ts resolves it for the app).
            "@": fileURLToPath(new URL("src", import.meta.url)),
        },
    },
    test: { environment: "node", exclude: [...configDefaults.exclude, "__tests__/workerd/**"], name: "node" },
};

export default defineConfig({
    test: {
        coverage: {
            ...coverageConfigDefaults,
            exclude: [
                ...(coverageConfigDefaults.exclude ?? []),
                "**/_generated/**",
                "src/components/ui/**",
                "src/routeTree.gen.ts",
                "**/node_modules/**",
                "**/dist/**",
            ],
            include: ["src", "lunora"],
            provider: "v8" as const,
            reporter: ["clover", "cobertura", "lcov", "text"],
        },
        projects: runWorkerd
            ? [
                  nodeProject,
                  {
                      extends: true,
                      plugins: [cloudflareTest({ main: "__tests__/workerd/test-worker.ts", wrangler: { configPath: "./__tests__/workerd/wrangler.jsonc" } })],
                      test: {
                          // Writes the emergency stop's generated stub module the test worker hosts.
                          globalSetup: ["__tests__/workerd/generate-halt-stub.ts"],
                          include: ["__tests__/workerd/**/*.workerd.test.ts"],
                          name: "workerd",
                      },
                  },
              ]
            : [nodeProject],
    },
});
