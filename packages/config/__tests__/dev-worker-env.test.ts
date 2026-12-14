import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { isDevelopmentEnvironment, isDevelopmentMarker } from "../../../shared/dev-environment";
import { parseDevVariableEntries } from "../src/dev-variables-format";
import { ensureDevWorkerEnv } from "../src/dev-worker-env";

/** The marker line, with or without the quotes the writer puts around the value. */
const MARKER = /^WORKER_ENV="?development"?$/mu;

/**
 * The marker has to land in the file wrangler actually loads. With a wrangler environment active
 * (`CLOUDFLARE_ENV`), `.dev.vars.<env>` is read INSTEAD of `.dev.vars`, so a marker in `.dev.vars` alone never reaches
 * the worker, and an app that declares a jurisdiction would throw on its first pin.
 */
/** `mkfifo` by absolute path, so nothing is looked up through PATH. */
const MKFIFO = "/usr/bin/mkfifo";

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

    describe("the base `.dev.vars` shared with runs that use no named environment", () => {
        it("is not given a marker by a named run when the base config sets WORKER_ENV itself", () => {
            expect.assertions(3);

            vi.stubEnv("CLOUDFLARE_ENV", "staging");
            writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=abc\n");
            writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ env: { staging: { vars: {} } }, name: "x", vars: { WORKER_ENV: "production" } }));

            ensureDevWorkerEnv(root, info);

            expect(read(".dev.vars")).not.toMatch(/WORKER_ENV/u);
            expect(info).toHaveBeenCalledTimes(1);
            expect(info).toHaveBeenCalledWith(expect.stringContaining("the top level of the wrangler config sets it"));
        });

        it("is not given a marker by a named run when another named environment that reads it sets WORKER_ENV", () => {
            expect.assertions(2);

            vi.stubEnv("CLOUDFLARE_ENV", "local");
            writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=abc\n");
            writeFileSync(
                join(root, "wrangler.jsonc"),
                JSON.stringify({ env: { local: { vars: {} }, staging: { vars: { WORKER_ENV: "production" } } }, name: "x" }),
            );

            ensureDevWorkerEnv(root, info);

            expect(read(".dev.vars")).not.toMatch(/WORKER_ENV/u);
            expect(info).toHaveBeenCalledWith(expect.stringContaining('environment "staging"'));
        });

        it("is not given a marker by a base run when a named environment that reads it sets WORKER_ENV", () => {
            expect.assertions(1);

            writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=abc\n");
            writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ env: { staging: { vars: { WORKER_ENV: "production" } } }, name: "x" }));

            ensureDevWorkerEnv(root, info);

            expect(read(".dev.vars")).not.toMatch(/WORKER_ENV/u);
        });

        it("is topped up when the named environment that sets WORKER_ENV reads a file of its own", () => {
            expect.assertions(1);

            writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=abc\n");
            writeFileSync(join(root, ".dev.vars.staging"), "LUNORA_ADMIN_TOKEN=def\n");
            writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ env: { staging: { vars: { WORKER_ENV: "production" } } }, name: "x" }));

            ensureDevWorkerEnv(root, info);

            expect(read(".dev.vars")).toMatch(MARKER);
        });

        it("is still topped up by a named run when the base config does not set WORKER_ENV", () => {
            expect.assertions(1);

            vi.stubEnv("CLOUDFLARE_ENV", "staging");
            writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=abc\n");
            writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ env: { staging: { vars: {} } }, name: "x", vars: { OTHER: "1" } }));

            ensureDevWorkerEnv(root, info);

            expect(read(".dev.vars")).toMatch(MARKER);
        });
    });

    describe("a wrangler `secrets` block, which drops file-sourced keys it does not list", () => {
        it.each([
            ["a top-level secrets block with no list", { name: "x", secrets: { required: ["LUNORA_ADMIN_TOKEN"] } }],
            ["an empty secrets block", { name: "x", secrets: {} }],
        ])("does not claim to add the marker under %s, and says how to declare it", (_name, config) => {
            expect.assertions(3);

            writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=abc\n");
            writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify(config));

            ensureDevWorkerEnv(root, info);

            expect(read(".dev.vars")).not.toMatch(/WORKER_ENV/u);
            expect(info).toHaveBeenCalledTimes(1);
            expect(info).toHaveBeenCalledWith(expect.stringContaining("`secrets` block"));
        });

        it("points to a dev-only config, never to a `secrets.required` the deployment would then have to satisfy", () => {
            expect.assertions(3);

            writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=abc\n");
            writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ name: "x", secrets: { required: ["LUNORA_ADMIN_TOKEN"] } }));

            ensureDevWorkerEnv(root, info);

            const message = String(info.mock.calls[0]?.[0]);

            expect(message).toContain("used only for local development");
            expect(message).toContain("not the one you deploy");
            expect(message).toContain("which would make it a secret the deployment must have");
        });

        it("does not send a Vite-owned worker to `lunora dev`, which passes it no `--var`", () => {
            expect.assertions(4);

            writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=abc\n");
            writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ name: "x", secrets: { required: ["LUNORA_ADMIN_TOKEN"] } }));

            ensureDevWorkerEnv(root, info);

            const message = String(info.mock.calls[0]?.[0]);

            expect(message).toContain("lunora({ cloudflare: { configPath } })");
            expect(message).toContain("only where it launches wrangler itself");
            expect(message).toContain("for a Vite-owned worker it runs the project's own dev script and passes none");
            expect(message).not.toContain("or run `lunora dev`");
        });

        it("writes the marker when the secrets block lists it", () => {
            expect.assertions(1);

            writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=abc\n");
            writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ name: "x", secrets: { required: ["LUNORA_ADMIN_TOKEN", "WORKER_ENV"] } }));

            ensureDevWorkerEnv(root, info);

            expect(read(".dev.vars")).toMatch(MARKER);
        });

        it("judges a named environment by its own secrets block", () => {
            expect.assertions(2);

            vi.stubEnv("CLOUDFLARE_ENV", "staging");
            writeFileSync(join(root, ".dev.vars.staging"), "LUNORA_ADMIN_TOKEN=def\n");
            writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ env: { staging: { secrets: { required: ["LUNORA_ADMIN_TOKEN"] } } }, name: "x" }));

            ensureDevWorkerEnv(root, info);

            expect(read(".dev.vars.staging")).not.toMatch(/WORKER_ENV/u);
            expect(info).toHaveBeenCalledWith(expect.stringContaining("`secrets` block"));
        });
    });

    describe("two wrangler configs in one directory, and the one the launcher runs", () => {
        /** The default config filters the marker out; the one the launcher selects does not. */
        const writeConfigs = (selected: object): string => {
            writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ name: "x", secrets: { required: ["LUNORA_ADMIN_TOKEN"] } }));
            writeFileSync(join(root, "wrangler.dev.jsonc"), JSON.stringify(selected));
            writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=abc\n");

            return join(root, "wrangler.dev.jsonc");
        };

        it("adds the marker when only the unused default config has a secrets block", () => {
            expect.assertions(2);

            const configPath = writeConfigs({ name: "x-dev" });

            ensureDevWorkerEnv(root, info, { configPath });

            expect(read(".dev.vars")).toMatch(MARKER);
            expect(info).toHaveBeenCalledWith(expect.stringContaining("set WORKER_ENV"));
        });

        it("still refuses when the selected config is the one with the secrets block", () => {
            expect.assertions(2);

            const configPath = writeConfigs({ name: "x-dev", secrets: { required: ["LUNORA_ADMIN_TOKEN"] } });

            ensureDevWorkerEnv(root, info, { configPath });

            expect(read(".dev.vars")).not.toMatch(/WORKER_ENV/u);
            expect(info).toHaveBeenCalledWith(expect.stringContaining("`secrets` block"));
        });

        it("judges the default config when the launcher selected none", () => {
            expect.assertions(2);

            writeConfigs({ name: "x-dev" });

            ensureDevWorkerEnv(root, info);

            expect(read(".dev.vars")).not.toMatch(/WORKER_ENV/u);
            expect(info).toHaveBeenCalledWith(expect.stringContaining("`secrets` block"));
        });

        it("takes the selected config's `vars` as the declaration, not the default config's", () => {
            expect.assertions(2);

            const configPath = writeConfigs({ name: "x-dev", vars: { WORKER_ENV: "development" } });

            ensureDevWorkerEnv(root, info, { configPath });

            expect(read(".dev.vars")).toBe("LUNORA_ADMIN_TOKEN=abc\n");
            expect(info).not.toHaveBeenCalled();
        });

        it("treats a selected config that is missing or unreadable as saying nothing", () => {
            expect.assertions(3);

            writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=abc\n");
            writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ name: "x", secrets: { required: ["LUNORA_ADMIN_TOKEN"] } }));
            mkdirSync(join(root, "wrangler.dir.jsonc"));

            expect(() => {
                ensureDevWorkerEnv(root, info, { configPath: join(root, "wrangler.dir.jsonc") });
            }).not.toThrow();
            expect(read(".dev.vars")).toMatch(MARKER);

            rmSync(join(root, ".dev.vars"));
            writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=abc\n");
            ensureDevWorkerEnv(root, info, { configPath: join(root, "missing.jsonc") });

            expect(read(".dev.vars")).toMatch(MARKER);
        });

        it("counts a `--var` the launcher passes as declared, and writes nothing", () => {
            expect.assertions(2);

            const configPath = writeConfigs({ name: "x-dev", secrets: { required: ["LUNORA_ADMIN_TOKEN"] } });

            ensureDevWorkerEnv(root, info, { configPath, vars: { WORKER_ENV: "development" } });

            expect(read(".dev.vars")).toBe("LUNORA_ADMIN_TOKEN=abc\n");
            expect(info).not.toHaveBeenCalled();
        });
    });

    describe("a wrangler config in a sub-directory, whose dev-vars files wrangler reads beside it", () => {
        const sub = "apps/web";

        /** A config in `sub` with its own dev-vars file, and a different `.dev.vars` in the project root that the worker never reads. */
        const writeSub = (config?: object): string => {
            mkdirSync(join(root, sub), { recursive: true });
            writeFileSync(join(root, sub, "wrangler.jsonc"), JSON.stringify(config ?? { name: "web" }));
            writeFileSync(join(root, sub, ".dev.vars"), "LUNORA_ADMIN_TOKEN=abc\n");
            writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=root\n");

            return join(root, sub, "wrangler.jsonc");
        };

        it("adds the marker to the file beside the config, and leaves the project root's alone", () => {
            expect.assertions(3);

            const configPath = writeSub();

            ensureDevWorkerEnv(root, info, { configPath });

            expect(read(`${sub}/.dev.vars`)).toMatch(MARKER);
            expect(read(".dev.vars")).toBe("LUNORA_ADMIN_TOKEN=root\n");
            expect(info).toHaveBeenCalledWith(expect.stringContaining(`in ${sub}/.dev.vars so the dev worker`));
        });

        it("writes to the project root when no config was selected", () => {
            expect.assertions(2);

            writeSub();

            ensureDevWorkerEnv(root, info);

            expect(read(".dev.vars")).toMatch(MARKER);
            expect(read(`${sub}/.dev.vars`)).toBe("LUNORA_ADMIN_TOKEN=abc\n");
        });

        it("creates a marker-only file beside the config when it has none, and leaves the root's alone", () => {
            expect.assertions(3);

            const configPath = writeSub();

            rmSync(join(root, sub, ".dev.vars"));
            ensureDevWorkerEnv(root, info, { configPath });

            expect(parseDevVariableEntries(read(`${sub}/.dev.vars`)).map((entry) => entry.key)).toStrictEqual(["WORKER_ENV"]);
            expect(lstatSync(join(root, sub, ".dev.vars")).mode.toString(8)).toMatch(/600$/u);
            expect(read(".dev.vars")).toBe("LUNORA_ADMIN_TOKEN=root\n");
        });

        it("creates no file that would hide the `.env` wrangler reads there instead, and says what to do", () => {
            expect.assertions(2);

            const configPath = writeSub();

            rmSync(join(root, sub, ".dev.vars"));
            writeFileSync(join(root, sub, ".env"), "API_URL=https://api.test\n");
            ensureDevWorkerEnv(root, info, { configPath });

            expect(existsSync(join(root, sub, ".dev.vars"))).toBe(false);
            expect(info).toHaveBeenCalledWith(expect.stringContaining("creating one would hide .env"));
        });

        it("says nothing when that `.env` already sets the marker", () => {
            expect.assertions(2);

            const configPath = writeSub();

            rmSync(join(root, sub, ".dev.vars"));
            writeFileSync(join(root, sub, ".env"), "WORKER_ENV=development\n");
            ensureDevWorkerEnv(root, info, { configPath });

            expect(existsSync(join(root, sub, ".dev.vars"))).toBe(false);
            expect(info).not.toHaveBeenCalled();
        });

        it("takes the named environment's file from the config's directory, not the root's", () => {
            expect.assertions(4);

            vi.stubEnv("CLOUDFLARE_ENV", "staging");

            const configPath = writeSub();

            writeFileSync(join(root, sub, ".dev.vars.staging"), "LUNORA_ADMIN_TOKEN=def\n");
            writeFileSync(join(root, ".dev.vars.staging"), "LUNORA_ADMIN_TOKEN=rs\n");

            ensureDevWorkerEnv(root, info, { configPath });

            expect(read(`${sub}/.dev.vars.staging`)).toMatch(MARKER);
            expect(read(`${sub}/.dev.vars`)).toBe("LUNORA_ADMIN_TOKEN=abc\n");
            expect(read(".dev.vars.staging")).toBe("LUNORA_ADMIN_TOKEN=rs\n");
            expect(read(".dev.vars")).toBe("LUNORA_ADMIN_TOKEN=root\n");
        });

        it("falls back to the config directory's `.dev.vars` when it has no file for the named environment, even if the root has one", () => {
            expect.assertions(2);

            vi.stubEnv("CLOUDFLARE_ENV", "staging");

            const configPath = writeSub();

            writeFileSync(join(root, ".dev.vars.staging"), "LUNORA_ADMIN_TOKEN=rs\n");

            ensureDevWorkerEnv(root, info, { configPath });

            expect(read(`${sub}/.dev.vars`)).toMatch(MARKER);
            expect(read(".dev.vars.staging")).toBe("LUNORA_ADMIN_TOKEN=rs\n");
        });

        it("judges the secrets allowlist of that same config, and names the file it left alone", () => {
            expect.assertions(3);

            const configPath = writeSub({ name: "web", secrets: { required: ["LUNORA_ADMIN_TOKEN"] } });

            ensureDevWorkerEnv(root, info, { configPath });

            expect(read(`${sub}/.dev.vars`)).toBe("LUNORA_ADMIN_TOKEN=abc\n");
            expect(info).toHaveBeenCalledTimes(1);
            expect(info).toHaveBeenCalledWith(expect.stringContaining(`was not added to ${sub}/.dev.vars: `));
        });

        it("reports a marker the config's `secrets` block drops, naming the file beside the config", () => {
            expect.assertions(2);

            const configPath = writeSub({ name: "web", secrets: { required: ["LUNORA_ADMIN_TOKEN"] } });

            const marked = ["LUNORA_ADMIN_TOKEN=abc", ["WORKER_ENV", "development"].join("="), ""].join("\n");

            writeFileSync(join(root, sub, ".dev.vars"), marked);
            ensureDevWorkerEnv(root, info, { configPath });

            expect(read(`${sub}/.dev.vars`)).toBe(marked);
            expect(info).toHaveBeenCalledWith(expect.stringContaining(`is in ${sub}/.dev.vars but will not reach the Worker`));
        });

        it("still refuses a file beside the config that is a link", () => {
            expect.assertions(3);

            const configPath = writeSub();

            rmSync(join(root, sub, ".dev.vars"));
            symlinkSync(join(root, ".dev.vars"), join(root, sub, ".dev.vars"));
            ensureDevWorkerEnv(root, info, { configPath });

            expect(lstatSync(join(root, sub, ".dev.vars")).isSymbolicLink()).toBe(true);
            expect(read(".dev.vars")).toBe("LUNORA_ADMIN_TOKEN=root\n");
            expect(info).toHaveBeenCalledWith(expect.stringContaining(`out of ${sub}/.dev.vars: it is a link`));
        });
    });

    describe("a marker already in the dev-vars file under a `secrets` block", () => {
        const withMarker = ["LUNORA_ADMIN_TOKEN=abc", ["WORKER_ENV", "development"].join("="), ""].join("\n");

        it("says it will not reach the Worker, and leaves the file unchanged", () => {
            expect.assertions(4);

            writeFileSync(join(root, ".dev.vars"), withMarker);
            writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ name: "x", secrets: { required: ["LUNORA_ADMIN_TOKEN"] } }));

            ensureDevWorkerEnv(root, info);

            expect(read(".dev.vars")).toBe(withMarker);
            expect(info).toHaveBeenCalledTimes(1);
            expect(info).toHaveBeenCalledWith(expect.stringContaining("is in .dev.vars but will not reach the Worker"));
            expect(String(info.mock.calls[0]?.[0])).toContain("used only for local development");
        });

        it.each([
            ["lists it in secrets.required", { name: "x", secrets: { required: ["WORKER_ENV"] } }],
            ["declares it in vars", { name: "x", secrets: { required: [] }, vars: { WORKER_ENV: "development" } }],
            ["has no secrets block", { name: "x" }],
        ])("stays silent when the scope %s", (_name, config) => {
            expect.assertions(2);

            writeFileSync(join(root, ".dev.vars"), "WORKER_ENV=development\n");
            writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify(config));

            ensureDevWorkerEnv(root, info);

            expect(read(".dev.vars")).toBe("WORKER_ENV=development\n");
            expect(info).not.toHaveBeenCalled();
        });

        it("judges the named environment's own secrets block", () => {
            expect.assertions(2);

            vi.stubEnv("CLOUDFLARE_ENV", "staging");
            writeFileSync(join(root, ".dev.vars.staging"), "WORKER_ENV=development\n");
            writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ env: { staging: { secrets: { required: ["OTHER"] } } }, name: "x" }));

            ensureDevWorkerEnv(root, info);

            expect(read(".dev.vars.staging")).toBe("WORKER_ENV=development\n");
            expect(info).toHaveBeenCalledWith(expect.stringContaining("is in .dev.vars.staging but will not reach the Worker"));
        });

        it("judges the selected config, not the default one", () => {
            expect.assertions(2);

            writeFileSync(join(root, ".dev.vars"), "WORKER_ENV=development\n");
            writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ name: "x", secrets: { required: ["OTHER"] } }));
            writeFileSync(join(root, "wrangler.dev.jsonc"), JSON.stringify({ name: "x-dev" }));

            ensureDevWorkerEnv(root, info, { configPath: join(root, "wrangler.dev.jsonc") });

            expect(read(".dev.vars")).toBe("WORKER_ENV=development\n");
            expect(info).not.toHaveBeenCalled();
        });
    });

    describe("a CLOUDFLARE_ENV that cannot name a dev-vars file", () => {
        it.each([["example"], ["Example"], ["../outside"], ["a/b"], [String.raw`..\outside`], ["staging.local"]])(
            "touches no file for the environment name %j",
            (name) => {
                expect.assertions(4);

                vi.stubEnv("CLOUDFLARE_ENV", name);
                writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=abc\n");
                writeFileSync(join(root, ".dev.vars.example"), "LUNORA_ADMIN_TOKEN=\n");

                ensureDevWorkerEnv(root, info);

                expect(read(".dev.vars")).toBe("LUNORA_ADMIN_TOKEN=abc\n");
                expect(read(".dev.vars.example")).toBe("LUNORA_ADMIN_TOKEN=\n");
                expect(readdirSync(root).toSorted((a, b) => a.localeCompare(b))).toStrictEqual([".dev.vars", ".dev.vars.example"]);
                expect(info).toHaveBeenCalledWith(expect.stringContaining("cannot name one"));
            },
        );

        it("still accepts an ordinary environment name", () => {
            expect.assertions(1);

            vi.stubEnv("CLOUDFLARE_ENV", "staging-2_b");
            writeFileSync(join(root, ".dev.vars.staging-2_b"), "LUNORA_ADMIN_TOKEN=def\n");

            ensureDevWorkerEnv(root, info);

            expect(read(".dev.vars.staging-2_b")).toMatch(MARKER);
        });
    });

    describe("a dev-vars entry that is not a regular file", () => {
        // `mkfifo` makes a named pipe, which a synchronous read blocks on for ever when nothing writes to it. Windows has none.
        it.skipIf(process.platform === "win32" || !existsSync(MKFIFO))("never reads a named pipe, so startup cannot hang on it, and says why", () => {
            expect.assertions(3);

            vi.stubEnv("CLOUDFLARE_ENV", "staging");
            execFileSync(MKFIFO, [join(root, ".dev.vars.staging")]);
            writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=abc\n");

            ensureDevWorkerEnv(root, info);

            expect(info).toHaveBeenCalledTimes(1);
            expect(info).toHaveBeenCalledWith(expect.stringContaining("not a regular file"));
            expect(read(".dev.vars")).not.toMatch(/WORKER_ENV/u);
        });
    });

    describe("a quoted multi-line secret that contains a WORKER_ENV= line", () => {
        // The inner line is part of the secret's value, not a binding. The whole-file parse sees no top-level WORKER_ENV, so the
        // marker has to be appended, and the secret left byte for byte as it was.
        const secret = ['PRIVATE_KEY="-----BEGIN KEY-----', "WORKER_ENV=inside-the-secret", '-----END KEY-----"'].join("\n");

        it("appends the marker to a named environment's file and leaves the secret intact", () => {
            expect.assertions(5);

            vi.stubEnv("CLOUDFLARE_ENV", "staging");
            writeFileSync(join(root, ".dev.vars.staging"), `${secret}\nOTHER=1\n`);

            ensureDevWorkerEnv(root, info);

            const written = read(".dev.vars.staging");
            const entries = Object.fromEntries(parseDevVariableEntries(written).map((entry) => [entry.key, entry.value]));

            expect(written.startsWith(`${secret}\nOTHER=1\n`)).toBe(true);
            expect(entries["PRIVATE_KEY"]).toContain("WORKER_ENV=inside-the-secret");
            expect(entries["WORKER_ENV"]).toBe("development");
            expect(Object.keys(entries)).toStrictEqual(["PRIVATE_KEY", "OTHER", "WORKER_ENV"]);
            expect(info).toHaveBeenCalledWith(expect.stringContaining("in .dev.vars.staging"));
        });

        it("adds a newline separator first when the file does not end with one", () => {
            expect.assertions(3);

            vi.stubEnv("CLOUDFLARE_ENV", "staging");
            writeFileSync(join(root, ".dev.vars.staging"), secret);

            ensureDevWorkerEnv(root, info);

            const written = read(".dev.vars.staging");

            expect(written.startsWith(`${secret}\n`)).toBe(true);
            expect(written).toMatch(MARKER);
            expect(parseDevVariableEntries(written).find((entry) => entry.key === "PRIVATE_KEY")?.value).toContain("WORKER_ENV=inside-the-secret");
        });

        it("still recognises a real top-level binding that follows the secret, and writes nothing", () => {
            expect.assertions(2);

            writeFileSync(join(root, ".dev.vars"), `${secret}\nWORKER_ENV=staging\n`);

            ensureDevWorkerEnv(root, info);

            expect(read(".dev.vars")).toBe(`${secret}\nWORKER_ENV=staging\n`);
            expect(info).not.toHaveBeenCalled();
        });
    });

    describe("a dev-vars file that is a link", () => {
        it("is not replaced by a copy when it is a symlink, and the link stays intact", () => {
            expect.assertions(4);

            vi.stubEnv("CLOUDFLARE_ENV", "staging");
            writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=abc\n");
            symlinkSync(join(root, ".dev.vars"), join(root, ".dev.vars.staging"));

            ensureDevWorkerEnv(root, info);

            expect(lstatSync(join(root, ".dev.vars.staging")).isSymbolicLink()).toBe(true);
            expect(read(".dev.vars")).not.toMatch(/WORKER_ENV/u);
            expect(info).toHaveBeenCalledTimes(1);
            expect(info).toHaveBeenCalledWith(expect.stringContaining("is a link to another file"));
        });

        it("is not rewritten when it is a hard link, so the other name keeps the same file", () => {
            expect.assertions(3);

            vi.stubEnv("CLOUDFLARE_ENV", "staging");
            writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=abc\n");
            linkSync(join(root, ".dev.vars"), join(root, ".dev.vars.staging"));

            ensureDevWorkerEnv(root, info);

            expect(lstatSync(join(root, ".dev.vars.staging")).ino).toBe(lstatSync(join(root, ".dev.vars")).ino);
            expect(read(".dev.vars.staging")).not.toMatch(/WORKER_ENV/u);
            expect(info).toHaveBeenCalledWith(expect.stringContaining("is a link to another file"));
        });

        it("is not rewritten when the base `.dev.vars` itself is a link", () => {
            expect.assertions(2);

            writeFileSync(join(root, "shared.vars"), "LUNORA_ADMIN_TOKEN=abc\n");
            symlinkSync(join(root, "shared.vars"), join(root, ".dev.vars"));

            ensureDevWorkerEnv(root, info);

            expect(lstatSync(join(root, ".dev.vars")).isSymbolicLink()).toBe(true);
            expect(read("shared.vars")).not.toMatch(/WORKER_ENV/u);
        });
    });

    it("creates a marker-only `.dev.vars` when there is no dev-vars file at all", () => {
        expect.assertions(1);

        ensureDevWorkerEnv(root, info);

        expect(read(".dev.vars")).toMatch(MARKER);
    });

    it("creates no file that would cut the worker off from the shell environment wrangler reads instead", () => {
        expect.assertions(2);

        vi.stubEnv("CLOUDFLARE_INCLUDE_PROCESS_ENV", "true");

        ensureDevWorkerEnv(root, info);

        expect(existsSync(join(root, ".dev.vars"))).toBe(false);
        expect(info).toHaveBeenCalledWith(expect.stringContaining("bindings from the shell environment"));
    });

    it("creates no file when a `secrets` block makes wrangler read the shell environment", () => {
        expect.assertions(1);

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ name: "x", secrets: { required: ["WORKER_ENV"] } }));

        ensureDevWorkerEnv(root, info);

        expect(existsSync(join(root, ".dev.vars"))).toBe(false);
    });

    it("leaves the shared `.dev.vars` alone when the default config beside a custom one sets WORKER_ENV", () => {
        expect.assertions(2);

        writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=abc\n");
        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ name: "x", vars: { WORKER_ENV: "production" } }));
        writeFileSync(join(root, "wrangler.custom.jsonc"), JSON.stringify({ name: "x-custom" }));

        ensureDevWorkerEnv(root, info, { configPath: join(root, "wrangler.custom.jsonc") });

        expect(read(".dev.vars")).not.toMatch(/WORKER_ENV/u);
        expect(info).toHaveBeenCalledWith(expect.stringContaining("top level of wrangler.jsonc sets it"));
    });

    it("creates nothing when the launcher passes the marker as a `--var`", () => {
        expect.assertions(2);

        ensureDevWorkerEnv(root, info, { vars: { WORKER_ENV: "development" } });

        expect(existsSync(join(root, ".dev.vars"))).toBe(false);
        expect(info).not.toHaveBeenCalled();
    });

    describe("a dev-vars file that cannot be written", () => {
        afterEach(() => {
            chmodSync(root, 0o700);
        });

        it("is reported, and startup goes on, when the directory is read-only", () => {
            expect.assertions(3);

            writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=abc\n");
            chmodSync(root, 0o500);

            expect(() => {
                ensureDevWorkerEnv(root, info);
            }).not.toThrow();
            expect(read(".dev.vars")).toBe("LUNORA_ADMIN_TOKEN=abc\n");
            expect(info).toHaveBeenCalledWith(expect.stringContaining("could not be written"));
        });

        it("is reported when a missing file cannot be created", () => {
            expect.assertions(2);

            chmodSync(root, 0o500);

            expect(() => {
                ensureDevWorkerEnv(root, info);
            }).not.toThrow();
            expect(info).toHaveBeenCalledWith(expect.stringContaining("could not be written"));
        });
    });
});

describe("isDevelopmentMarker", () => {
    it.each([
        ["WORKER_ENV", "development"],
        ["WORKER_ENV", "dev"],
        ["WORKER_ENV", "local"],
        ["WORKER_ENV", "Development"],
        ["WORKER_ENV", "test"],
        ["NODE_ENV", "development"],
        ["CF_ENV", "local"],
        ["ENVIRONMENT", "test"],
    ])("recognises %s=%s, which no deployed worker should be sent", (key, value) => {
        expect.assertions(1);

        expect(isDevelopmentMarker(key, value)).toBe(true);
    });

    it.each([
        ["WORKER_ENV", "production"],
        ["WORKER_ENV", "staging"],
        ["WORKER_ENV", ""],
        ["WORKER_ENV", " development "],
        ["WORKER_ENV", "development\n"],
        ["NODE_ENV", "production"],
        ["ENVIRONMENT", "staging"],
        ["NODE_ENV", " development "],
        ["AUTH_SECRET", "development"],
        ["NOT_NODE_ENV", "development"],
    ])("leaves %s=%s alone", (key, value) => {
        expect.assertions(1);

        expect(isDevelopmentMarker(key, value)).toBe(false);
    });
});

describe("isDevelopmentMarker against the runtime's own rule", () => {
    it.each([
        "development",
        "dev",
        "local",
        "localhost",
        "test",
        "Development",
        "TEST",
        "production",
        "staging",
        "",
        " development ",
        "development\n",
        "devel",
    ])("agrees with isDevelopmentEnvironment for WORKER_ENV=%j", (value) => {
        expect.assertions(1);

        expect(isDevelopmentMarker("WORKER_ENV", value)).toBe(isDevelopmentEnvironment({ WORKER_ENV: value }));
    });
});
