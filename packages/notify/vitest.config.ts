import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

import { EXECUTION_OPTIONS, getVitestConfig } from "../../tools/get-vitest-config";

// `@lunora/notify` is a thin adapter over `@visulima/notification` — `createNotify`
// builds a `Notification` facade from edge-safe providers (Web Push, FCM, chat,
// in-app, webhook) and threads a subscription store. The unit suites run in plain
// Node against structural provider/store fakes.
//
// The `workerd` project runs the D1 subscription store against a real D1 binding,
// because the fake cannot say whether D1 accepts the store's SQL (the schema DDL
// travels as one `batch`), and the web-push transport on workerd's Web Crypto and
// `Request`. Opt-in behind `LUNORA_WORKERD_TESTS=1`, because
// `@cloudflare/vitest-plugin` cannot run under the coverage instrumentation.
const runWorkerd = process.env.LUNORA_WORKERD_TESTS === "1";

export default runWorkerd
    ? defineConfig({
          test: {
              projects: [
                  {
                      extends: false,
                      test: {
                          ...EXECUTION_OPTIONS,
                          environment: "node",
                          exclude: ["__tests__/workerd/**"],
                          include: ["__tests__/**/*.test.ts"],
                          name: "node",
                      },
                  },
                  {
                      extends: false,
                      plugins: [
                          cloudflareTest({
                              main: "__tests__/workerd/test-worker.ts",
                              wrangler: { configPath: "./__tests__/workerd/wrangler.jsonc" },
                          }),
                      ],
                      test: { ...EXECUTION_OPTIONS, include: ["__tests__/workerd/**/*.test.ts"], name: "workerd" },
                  },
              ],
          },
      })
    : // The workerd suites import `cloudflare:test`, which only resolves inside workerd.
      getVitestConfig({ test: { environment: "node", exclude: ["__tests__/workerd/**"] } });
