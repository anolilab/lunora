import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resolveOptions } from "../src/options";
import { LunoraRspackPlugin } from "../src/plugin";

describe("prepareDevSession", () => {
    let workdir: string;

    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-rspack-dev-session-"));
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
        rmSync(workdir, { force: true, recursive: true });
    });

    it("warns once and carries on when .dev.vars is a directory", async () => {
        expect.assertions(2);

        // `fillDevSecrets` read the directory and threw EISDIR out of the dev session.
        mkdirSync(join(workdir, ".dev.vars"));

        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

        vi.spyOn(console, "info").mockImplementation(() => {});

        await expect(new LunoraRspackPlugin(resolveOptions({ projectRoot: workdir })).prepareDevSession()).resolves.toBeUndefined();
        expect(warn.mock.calls.filter(([line]) => String(line).includes("EISDIR"))).toHaveLength(1);
    });

    it("writes no .dev.vars when the example it would scaffold from is unreadable", async () => {
        expect.assertions(1);

        mkdirSync(join(workdir, ".dev.vars.example"));
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "info").mockImplementation(() => {});

        await new LunoraRspackPlugin(resolveOptions({ projectRoot: workdir })).prepareDevSession();

        expect(existsSync(join(workdir, ".dev.vars"))).toBe(false);
    });

    it("prepares the project's own .dev.vars for celld, which runs without the wrangler flags", async () => {
        expect.assertions(2);

        const worker = join(workdir, "worker");

        mkdirSync(worker);
        writeFileSync(join(worker, "wrangler.jsonc"), JSON.stringify({ name: "app" }), "utf8");
        vi.stubEnv("CLOUDFLARE_ENV", "");
        vi.spyOn(console, "info").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});

        await new LunoraRspackPlugin(resolveOptions({ projectRoot: workdir, target: "celld" }), ["--config", "worker/wrangler.jsonc"]).prepareDevSession();

        expect(readFileSync(join(workdir, ".dev.vars"), "utf8")).toContain("LUNORA_ADMIN_TOKEN=");
        expect(existsSync(join(worker, ".dev.vars"))).toBe(false);
    });

    it("prepares the dev-vars file of the worker's --config and --env, not the shell's CLOUDFLARE_ENV", async () => {
        expect.assertions(4);

        const worker = join(workdir, "worker");

        mkdirSync(worker);
        writeFileSync(join(worker, "wrangler.jsonc"), JSON.stringify({ env: { staging: {} }, name: "app" }), "utf8");
        writeFileSync(join(worker, ".dev.vars"), "AUTH_SECRET=base\n", "utf8");
        writeFileSync(join(worker, ".dev.vars.staging"), "AUTH_SECRET=staging\n", "utf8");
        vi.stubEnv("CLOUDFLARE_ENV", "development");

        const info = vi.spyOn(console, "info").mockImplementation(() => {});

        vi.spyOn(console, "warn").mockImplementation(() => {});

        await new LunoraRspackPlugin(resolveOptions({ projectRoot: workdir }), ["--config", "worker/wrangler.jsonc", "--env", "staging"]).prepareDevSession();

        // `.dev.vars.staging` is what `env push --env staging` uploads, so it gets no generated secret; the base file and
        // the project root are not what this worker reads.
        expect(readFileSync(join(worker, ".dev.vars.staging"), "utf8")).not.toContain("LUNORA_ADMIN_TOKEN");
        expect(readFileSync(join(worker, ".dev.vars"), "utf8")).toBe("AUTH_SECRET=base\n");
        expect(existsSync(join(workdir, ".dev.vars"))).toBe(false);
        expect(info.mock.calls.some(([line]) => String(line).includes(`${join("worker", ".dev.vars.staging")} was left as it is`))).toBe(true);
    });
});
