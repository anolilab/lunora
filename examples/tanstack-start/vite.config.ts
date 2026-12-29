import { cloudflare } from "@cloudflare/vite-plugin";
import { lunora } from "@lunora/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig, loadEnv } from "vite";

import type { DevPorts } from "../../shared/dev-ports";
import { devPortsFor, shiftedPort } from "../../shared/dev-ports";

/**
 * Tells the SSR loader which origin to call Lunora on.
 *
 * The browser can use `location.origin`; a server render has no page to be
 * relative to, so it needs an absolute URL. Hardcoding one means the app 500s
 * the moment it runs anywhere but that port — `vite --port 3000`, a second
 * example on the same machine, a preview deploy. Reading Vite's *resolved* port
 * covers all of those, and an explicit `VITE_LUNORA_URL` still wins.
 *
 * It runs on `serve` ONLY, so a production build bakes in no dev origin.
 */
const ssrOrigin = (ports: DevPorts): Plugin => ({
    apply: "serve",
    config(userConfig, { mode }) {
        // `.env` files are not in `process.env` while the config is evaluated.
        if (loadEnv(mode, userConfig.envDir ?? userConfig.root ?? process.cwd(), "VITE_")["VITE_LUNORA_URL"]) {
            return undefined;
        }

        // `--port` is merged into the config before plugin `config` hooks run,
        // so this is the port the server will actually bind.
        const port = userConfig.server?.port ?? ports.playground;

        // The `ssr` environment only: `localhost` in the client bundle would send a browser on another
        // machine to itself, and the client falls back to its page origin.
        return { environments: { ssr: { define: { "import.meta.env.VITE_LUNORA_URL": JSON.stringify(`http://localhost:${port}`) } } } };
    },
    name: "lunora-example-ssr-origin",
});

/**
 * Plugin order is load-bearing on Cloudflare:
 *
 * 1. `cloudflare()` must come first so it owns the `ssr` Vite environment before
 *    `tanstackStart()` configures it.
 * 2. `tanstackStart()` generates the SSR + client entries and the route tree.
 * 3. `react()` does the JSX transform.
 * 4. `lunora({ cloudflare: false })` adds codegen, wrangler validation and the
 *    studio overlay — `cloudflare: false` because the plugin is already at
 *    position 0.
 *
 * `wrangler.jsonc`'s `main` is `virtual:lunora/worker`, which Lunora's compose
 * plugin resolves into a worker that routes `/_lunora/*` to Lunora and
 * everything else to the TanStack Start SSR handler.
 */
export default defineConfig(({ mode }) => {
    const ports = devPortsFor(loadEnv(mode, process.cwd(), ""));

    return {
        plugins: [
            cloudflare({ inspectorPort: shiftedPort(9233, ports), viteEnvironment: { name: "ssr" } }),
            tanstackStart(),
            react(),
            lunora({ cloudflare: false }),
            ssrOrigin(ports),
        ],
        server: {
            // Pinned, and strict, so the SSR origin above never disagrees with the port the server binds.
            port: ports.playground,
            strictPort: true,
        },
        resolve: {
            // Vite 8 resolves tsconfig paths natively.
            tsconfigPaths: true,
        },
    };
});
