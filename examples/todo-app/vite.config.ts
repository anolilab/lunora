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
            // Fail rather than drift to the next port: the OPFS replica is per origin.
            port: ports.playground,
            strictPort: true,
        },
    };
});
