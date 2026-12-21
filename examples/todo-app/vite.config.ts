import { lunora } from "@lunora/vite";
import { defineConfig, loadEnv } from "vite";

import { devPortsFor } from "../../shared/dev-ports";

export default defineConfig(({ mode }) => {
    const ports = devPortsFor(loadEnv(mode, process.cwd(), ""));

    return {
        // The WebAssembly build of SQLite finds its binary next to its own module, which pre-bundling would move.
        optimizeDeps: { exclude: ["@sqlite.org/sqlite-wasm"] },
        plugins: [lunora()],
        server: {
            // Fail rather than drift to the next port: a signed storage URL and an auth
            // callback both bind to the origin, so a silently-moved port breaks them.
            port: ports.playground,
            strictPort: true,
        },
    };
});
