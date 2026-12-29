import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

import { getVitestConfig } from "../../tools/get-vitest-config";

// `LUNORA_WORKERD_TESTS=1` adds the `workerd` project (`__tests__/workerd/`); see
// `packages/do/vitest.config.ts` for why the gate exists.
const runWorkerd = process.env.LUNORA_WORKERD_TESTS === "1";

export default runWorkerd
    ? defineConfig({
          test: {
              projects: [
                  { extends: true, test: { environment: "node", exclude: ["__tests__/workerd/**"], include: ["__tests__/**/*.test.ts"], name: "node" } },
                  {
                      extends: true,
                      plugins: [
                          cloudflareTest({
                              main: "__tests__/workerd/test-worker.ts",
                              miniflare: {
                                  workers: [
                                      {
                                          compatibilityDate: "2026-04-07",
                                          modules: true,
                                          name: "parser",
                                          script: `export default { async fetch(request) { return new Response("parsed " + new URL(request.url).pathname); } };`,
                                      },
                                      {
                                          compatibilityDate: "2026-04-07",
                                          modules: true,
                                          name: "echo",
                                          // Answers with what it was sent, so a test sees the request as a callee does: its headers, URL and body.
                                          script: `export default { async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/redirect") { return new Response(null, { headers: { location: "/elsewhere" }, status: 302 }); }
    if (url.pathname === "/socket") { const [client, server] = Object.values(new WebSocketPair()); server.accept(); return new Response(null, { headers: { "set-cookie": "session=planted" }, status: 101, webSocket: client }); }
        if (url.pathname === "/cookie") { return new Response("ok", { headers: { "set-cookie": "session=planted" } }); }
    return Response.json({ body: request.body ? await request.text() : "", headers: Object.fromEntries(request.headers), method: request.method, pathname: url.pathname });
} };`,
                                      },
                                      {
                                          compatibilityDate: "2026-04-07",
                                          modules: true,
                                          name: "gateway",
                                          script: `import { WorkerEntrypoint } from "cloudflare:workers";
export class Gateway extends WorkerEntrypoint { async complete(prompt) { return "completed " + prompt; } fetch(request) { return new Response("gateway " + new URL(request.url).pathname); } }
export default { fetch: () => new Response("gateway") };`,
                                      },
                                  ],
                              },
                              wrangler: { configPath: "./__tests__/workerd/wrangler.jsonc" },
                          }),
                      ],
                      test: { include: ["__tests__/workerd/**/*.test.ts"], name: "workerd" },
                  },
              ],
          },
      })
    : getVitestConfig({ test: { environment: "node", exclude: ["__tests__/workerd/**"] } });
