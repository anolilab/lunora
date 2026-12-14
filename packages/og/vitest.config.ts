import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

/**
 * The node suite is the default and resolves the package's Node entry. The `workerd` project imports the Workers
 * entry, whose `.wasm` imports only load as precompiled modules under the Cloudflare plugin, so it is the one
 * that proves the renderer starts on workerd at all. It is gated by `LUNORA_WORKERD_TESTS=1` like the other
 * packages' workerd projects, because a sandbox may not let workerd open its loopback. `scripts/test-workerd.sh`
 * runs it.
 */
const runWorkerd = process.env.LUNORA_WORKERD_TESTS === "1";

const NODE_EXCLUDE = ["**/node_modules/**", "**/dist/**", "__tests__/workerd/**"];

export default defineConfig({
    test: {
        projects: runWorkerd
            ? [
                  {
                      extends: true,
                      test: {
                          name: "node",
                          environment: "node",
                          include: ["__tests__/**/*.test.ts"],
                          exclude: NODE_EXCLUDE,
                      },
                  },
                  {
                      extends: true,
                      plugins: [
                          cloudflareTest({
                              main: "__tests__/workerd/test-worker.ts",
                              wrangler: { configPath: "./__tests__/workerd/wrangler.jsonc" },
                          }),
                      ],
                      test: {
                          name: "workerd",
                          include: ["__tests__/workerd/**/*.test.ts"],
                          exclude: ["**/node_modules/**", "**/dist/**"],
                      },
                  },
              ]
            : undefined,
        // Only the node-only run excludes the workerd directory. With the workerd project on, a root `exclude` would be
        // merged into that project and leave it with no tests.
        ...(runWorkerd ? {} : { environment: "node", exclude: NODE_EXCLUDE }),
    },
});
