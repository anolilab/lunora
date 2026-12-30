import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { parse } from "jsonc-parser";
import { describe, expect, it } from "vitest";

interface WorkerConfig {
    env: { staging: { compatibility_flags?: string[]; vars?: Record<string, string> } };
    name: string;
}

const read = (file: string): WorkerConfig => parse(readFileSync(fileURLToPath(new URL(`../${file}`, import.meta.url)), "utf8")) as WorkerConfig;

/**
 * Staging has no hostname of its own, so its Workers reach the control plane on workers.dev. A URL that does not name the
 * control plane's Worker, or a caller without the flag that lets it fetch a neighbour, deploys green and then fails at runtime.
 */
describe("staging on workers.dev", () => {
    const controlPlane = read("wrangler.jsonc");
    const dispatcher = read("dispatcher.wrangler.jsonc");
    const tail = read("tail.wrangler.jsonc");
    const outbound = read("outbound.wrangler.jsonc");

    it("names one origin for the control plane, that of the Worker the deploy publishes", () => {
        const origin = controlPlane.env.staging.vars?.["LUNORA_ORIGIN_URL"] ?? "";

        expect(new URL(origin).hostname).toMatch(new RegExp(String.raw`^${controlPlane.name}-staging\.[\w-]+\.workers\.dev$`, "u"));
        expect(controlPlane.env.staging.vars?.["LUNORA_OTLP_ENDPOINT"]).toBe(origin);
        expect(dispatcher.env.staging.vars?.["CONTROL_PLANE_URL"]).toBe(origin);
        expect(tail.env.staging.vars?.["LUNORA_CONTROL_PLANE_URL"]).toBe(origin);
    });

    it.each([controlPlane, dispatcher, tail, outbound])("lets $name fetch another Worker on the same subdomain", (config) => {
        expect(config.env.staging.compatibility_flags).toStrictEqual(["nodejs_compat", "global_fetch_strictly_public"]);
    });
});
