/**
 * The `vinext` templates' dev-origin plugin, EXECUTED. Like the `saas` template's
 * (`saas-template-vite-config.test.ts`), the origin it injects must never reach the
 * client bundle: `localhost` there is the machine of whoever opens the page.
 *
 * The plugins the config composes are stubbed: only the plugin under test is real.
 */
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { describe, expect, it, vi } from "vitest";

const stub = vi.hoisted(() => (name: string) => () => {
    return { name };
});

// eslint-disable-next-line vitest/prefer-import-in-mock -- the package is not a dependency of this one, so it cannot be resolved as a type
vi.mock("@lunora/vite", () => {
    return { lunora: stub("lunora") };
});
// eslint-disable-next-line vitest/prefer-import-in-mock -- the package is not a dependency of this one, so it cannot be resolved as a type
vi.mock("@cloudflare/vite-plugin", () => {
    return { cloudflare: stub("cloudflare") };
});
// eslint-disable-next-line vitest/prefer-import-in-mock -- the package is not a dependency of this one, so it cannot be resolved as a type
vi.mock("vinext", () => {
    return { default: stub("vinext") };
});
// eslint-disable-next-line vitest/prefer-import-in-mock -- the package is not a dependency of this one, so it cannot be resolved as a type
vi.mock("vite", () => {
    return { defineConfig: (config: unknown) => config };
});

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
// eslint-disable-next-line no-secrets/no-secrets -- an env-var define key, not a secret
const KEY = "import.meta.env.VITE_LUNORA_URL";

const resolvedConfig = (env: Record<string, string> = {}) => {
    // One object everywhere, as Vite may hand it out: a write to it would reach the client.
    const define: Record<string, unknown> = { SHARED: "1" };

    return { define, env, environments: { client: { define }, rsc: { define }, ssr: { define } }, server: { port: 4321 } };
};

describe.each(["vinext", "vinext-pages"])("%s template dev origin", (template) => {
    const originPlugin = async () => {
        const loaded = (await import(pathToFileURL(join(root, "templates", template, "vite.config.ts")).href)) as {
            default: { plugins: { apply?: string; configResolved?: (config: unknown) => void; name: string }[] };
        };

        return loaded.default.plugins.find(({ name }) => name === "lunora-ssr-origin");
    };

    it("defines the origin for the server environments only, on serve", async () => {
        expect.assertions(4);

        const plugin = await originPlugin();
        const config = resolvedConfig();

        plugin?.configResolved?.(config);

        expect(plugin?.apply).toBe("serve");
        expect(config.environments.ssr.define).toStrictEqual({ [KEY]: '"http://localhost:4321"', SHARED: "1" });
        expect(config.environments.rsc.define).toStrictEqual({ [KEY]: '"http://localhost:4321"', SHARED: "1" });
        expect([config.define, config.environments.client.define]).toStrictEqual([{ SHARED: "1" }, { SHARED: "1" }]);
    });

    it("leaves an explicit VITE_LUNORA_URL alone", async () => {
        expect.assertions(1);

        const plugin = await originPlugin();
        const config = resolvedConfig({ VITE_LUNORA_URL: "https://api.example.com" });

        plugin?.configResolved?.(config);

        expect(config.environments.ssr.define).toStrictEqual({ SHARED: "1" });
    });
});
