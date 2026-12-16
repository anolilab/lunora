import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { resolveDeployedOrigin } from "../../src/util/deployed-origin";

const WORKERS_DEV_OUTPUT = "Deployed app triggers\n  https://app.acme.workers.dev\n";
const CUSTOM_DOMAIN_OUTPUT = "Deployed app triggers (4.18 sec)\n  app.example.com (custom domain)\n";
const CUSTOM = { custom_domain: true, pattern: "app.example.com" };

describe("resolveDeployedOrigin", () => {
    let workdir: string;

    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-origin-"));
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    const resolve = (config: Record<string, unknown>, stdout: string | undefined = WORKERS_DEV_OUTPUT, env?: string) => {
        const path = join(workdir, "wrangler.jsonc");

        writeFileSync(path, JSON.stringify({ name: "app", ...config }), "utf8");

        return resolveDeployedOrigin({ environment: env, path, stdout });
    };

    it("reads the workers.dev URL from the output when the config has no route", () => {
        expect.assertions(1);

        expect(resolve({})).toStrictEqual({ customDomain: false, url: "https://app.acme.workers.dev" });
    });

    it("takes a custom domain from the config, which wrangler prints without a scheme", () => {
        expect.assertions(1);

        expect(resolve({ routes: [CUSTOM], workers_dev: false }, CUSTOM_DOMAIN_OUTPUT)).toStrictEqual({ customDomain: true, url: "https://app.example.com" });
    });

    it("prefers the custom domain to a plain route and to workers.dev", () => {
        expect.assertions(1);

        expect(resolve({ routes: ["www.example.com/*", CUSTOM], workers_dev: true })?.url).toBe("https://app.example.com");
    });

    it.each([
        ["a string", "www.example.com/*"],
        ["a string with a scheme", "https://www.example.com/*"],
        ["an object", { pattern: "www.example.com/*", zone_name: "example.com" }],
    ])("takes the host of a whole-host route given as %s", (_label, route) => {
        expect.assertions(2);

        expect(resolve({ routes: [route] }, "")).toStrictEqual({ customDomain: false, url: "https://www.example.com" });
        expect(resolve({ route }, "")?.url).toBe("https://www.example.com");
    });

    it.each([
        ["a wildcard host", "*.example.com/*"],
        ["a host with a trailing wildcard", "example.com*"],
        ["one path", "example.com/api/*"],
        ["a bare host, which matches only its root", "example.com"],
        ["plain http", "http://example.com/*"],
        ["a custom domain with production disabled", { ...CUSTOM, enabled: false }],
        ["no pattern", {}],
        ["null", null],
    ])("does not take an origin from a route with %s", (_label, route) => {
        expect.assertions(1);

        // `workers_dev` defaults to off once there is a route, so the output's URL is not used either.
        expect(resolve({ routes: [route] })).toBeUndefined();
    });

    it("falls back to the workers.dev URL beside an unusable route only when workers_dev is on", () => {
        expect.assertions(2);

        expect(resolve({ routes: ["example.com/api/*"], workers_dev: true })?.url).toBe("https://app.acme.workers.dev");
        expect(resolve({ routes: [], workers_dev: false })).toBeUndefined();
    });

    it("never takes another https URL from the output", () => {
        expect.assertions(1);

        expect(resolve({}, "warning: see https://developers.cloudflare.com/workers/ for details\n")).toBeUndefined();
    });

    it("reads the deployed environment's own routes, and inherits the top level's when it sets none", () => {
        expect.assertions(4);

        const config = {
            env: {
                bare: {},
                preview: { routes: [], workers_dev: true },
                single: { route: "single.example.com/*" },
                staging: { routes: [{ custom_domain: true, pattern: "staging.example.com" }] },
            },
            routes: [CUSTOM],
            workers_dev: false,
        };

        expect(resolve(config, WORKERS_DEV_OUTPUT, "staging")?.url).toBe("https://staging.example.com");
        expect(resolve(config, WORKERS_DEV_OUTPUT, "bare")?.url).toBe("https://app.example.com");
        expect(resolve(config, WORKERS_DEV_OUTPUT, "preview")?.url).toBe("https://app.acme.workers.dev");
        // Wrangler inherits `routes` and `route` separately and deploys `routes` when it has both.
        expect(resolve(config, WORKERS_DEV_OUTPUT, "single")?.url).toBe("https://app.example.com");
    });
});
