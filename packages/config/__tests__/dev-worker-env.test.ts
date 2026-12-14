import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ensureDevWorkerEnv, isDevelopmentMarker } from "../src/dev-worker-env";

/** The marker line, with or without the quotes the writer puts around the value. */
const MARKER = /^WORKER_ENV="?development"?$/mu;

/**
 * The marker has to land in the file wrangler actually loads. With a wrangler environment active
 * (`CLOUDFLARE_ENV`), `.dev.vars.<env>` is read INSTEAD of `.dev.vars`, so a marker in `.dev.vars` alone never reaches
 * the worker, and an app that declares a jurisdiction would throw on its first pin.
 */
describe("ensureDevWorkerEnv", () => {
    let root: string;
    const info = vi.fn<(message: string) => void>();

    const read = (file: string): string => readFileSync(join(root, file), "utf8");

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-dev-worker-env-"));
        info.mockClear();
        vi.stubEnv("CLOUDFLARE_ENV", "");
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        rmSync(root, { force: true, recursive: true });
    });

    it("writes the marker to `.dev.vars` when no wrangler environment is active", () => {
        expect.assertions(2);

        writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=abc\n");

        ensureDevWorkerEnv(root, info);

        expect(read(".dev.vars")).toMatch(MARKER);
        expect(info).toHaveBeenCalledWith(expect.stringContaining("in .dev.vars"));
    });

    it("writes the marker to the active environment's file, which shadows `.dev.vars`", () => {
        expect.assertions(3);

        vi.stubEnv("CLOUDFLARE_ENV", "staging");
        writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=abc\n");
        writeFileSync(join(root, ".dev.vars.staging"), "LUNORA_ADMIN_TOKEN=def\n");

        ensureDevWorkerEnv(root, info);

        expect(read(".dev.vars.staging")).toMatch(MARKER);
        expect(read(".dev.vars")).not.toMatch(/WORKER_ENV/u);
        expect(info).toHaveBeenCalledWith(expect.stringContaining("in .dev.vars.staging"));
    });

    it("falls back to `.dev.vars` when the active environment has no file of its own", () => {
        expect.assertions(1);

        vi.stubEnv("CLOUDFLARE_ENV", "staging");
        writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=abc\n");

        ensureDevWorkerEnv(root, info);

        expect(read(".dev.vars")).toMatch(MARKER);
    });

    it("leaves a marker the developer already declared for the active environment", () => {
        expect.assertions(2);

        vi.stubEnv("CLOUDFLARE_ENV", "staging");
        writeFileSync(join(root, ".dev.vars.staging"), "WORKER_ENV=staging\n");

        ensureDevWorkerEnv(root, info);

        expect(read(".dev.vars.staging")).toBe("WORKER_ENV=staging\n");
        expect(info).not.toHaveBeenCalled();
    });

    it("honours the active environment's wrangler `vars`, which are not inherited from the top level", () => {
        expect.assertions(2);

        vi.stubEnv("CLOUDFLARE_ENV", "staging");
        writeFileSync(join(root, ".dev.vars.staging"), "LUNORA_ADMIN_TOKEN=def\n");
        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ env: { staging: { vars: { WORKER_ENV: "staging" } } }, name: "x", vars: {} }));

        ensureDevWorkerEnv(root, info);

        // The staging block declares it, so nothing is written.
        expect(read(".dev.vars.staging")).not.toMatch(MARKER);

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ env: { staging: { vars: {} } }, name: "x", vars: { WORKER_ENV: "production" } }));

        ensureDevWorkerEnv(root, info);

        // The top-level `vars` do not apply to the active environment, so the marker is added.
        expect(read(".dev.vars.staging")).toMatch(MARKER);
    });

    it("does nothing when there is no dev-vars file at all", () => {
        expect.assertions(1);

        ensureDevWorkerEnv(root, info);

        expect(info).not.toHaveBeenCalled();
    });
});

describe("isDevelopmentMarker", () => {
    it.each([
        ["WORKER_ENV", "development"],
        ["WORKER_ENV", "dev"],
        ["WORKER_ENV", "local"],
        ["WORKER_ENV", " Development "],
        ["WORKER_ENV", "test"],
    ])("recognises %s=%s, which no deployed worker should be sent", (key, value) => {
        expect.assertions(1);

        expect(isDevelopmentMarker(key, value)).toBe(true);
    });

    it.each([
        ["WORKER_ENV", "production"],
        ["WORKER_ENV", "staging"],
        ["WORKER_ENV", ""],
        ["NODE_ENV", "development"],
        ["AUTH_SECRET", "development"],
    ])("leaves %s=%s alone", (key, value) => {
        expect.assertions(1);

        expect(isDevelopmentMarker(key, value)).toBe(false);
    });
});
