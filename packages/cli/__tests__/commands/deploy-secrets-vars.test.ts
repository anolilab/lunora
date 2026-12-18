import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { requiredSecrets, resolveDeployDriver } from "@lunora/config";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { offerMissingSecrets, warnDevVariablesNotPushed } from "../../src/commands/deploy/secrets";
import type { Logger } from "../../src/util/logger";

const logger: Logger = { error: () => {}, info: () => {}, success: () => {}, warn: () => {} };

/**
 * celld has no secret store, so the gate checks the `vars` celld actually
 * deploys. For a Vite virtual entry that is the build's config, not the
 * project's own `wrangler.jsonc`.
 */
describe("celld secrets gate", () => {
    let root: string;

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-celld-secrets-"));
        writeFileSync(
            join(root, "wrangler.jsonc"),
            JSON.stringify({ main: "virtual:lunora/worker", name: "app", vars: { LUNORA_ADMIN_TOKEN: "source-only" } }),
            "utf8",
        );
        mkdirSync(join(root, ".wrangler", "deploy"), { recursive: true });
        writeFileSync(join(root, ".wrangler", "deploy", "config.json"), JSON.stringify({ configPath: "../../dist/server/wrangler.json" }), "utf8");
        mkdirSync(join(root, "dist", "server"), { recursive: true });
    });

    afterEach(() => {
        rmSync(root, { force: true, recursive: true });
    });

    const writeBuildConfig = (vars: Record<string, string>, extra: Record<string, unknown> = {}): void => {
        writeFileSync(join(root, "dist", "server", "wrangler.json"), JSON.stringify({ main: "index.js", name: "app", vars, ...extra }), "utf8");
    };

    // Interactive too: nothing can supply the value to a host without a secret store.
    it("aborts an interactive deploy when the build's vars lack a key the source config carries", async () => {
        expect.assertions(1);

        writeBuildConfig({});

        await expect(offerMissingSecrets(root, { logger }, true, resolveDeployDriver("celld"))).resolves.toStrictEqual({
            error: expect.stringMatching(/missing required secret\(s\) in the wrangler vars: .*LUNORA_ADMIN_TOKEN/u),
        });
    });

    // The values are written into the config at deploy time, so the config a pull request's dry run reads rightly lacks them.
    it("names the missing key on a dry run without failing it", async () => {
        expect.assertions(2);

        writeBuildConfig({});

        const warnings: string[] = [];

        await expect(
            offerMissingSecrets(root, { dryRun: true, logger: { ...logger, warn: (message) => warnings.push(message) } }, false, resolveDeployDriver("celld")),
        ).resolves.toStrictEqual({});
        expect(warnings.join("\n")).toMatch(/^dry run: missing required secret\(s\) in the wrangler vars: LUNORA_ADMIN_TOKEN/u);
    });

    it("says on a dry run that the packages' secrets were not checked when the app's code could not be read", async () => {
        expect.assertions(2);

        writeBuildConfig({ LUNORA_ADMIN_TOKEN: "a-real-token-value" });
        mkdirSync(join(root, "lunora"), { recursive: true });
        symlinkSync(join(root, "gone.ts"), join(root, "lunora", "broken.ts"));

        const warnings: string[] = [];

        await expect(
            offerMissingSecrets(root, { dryRun: true, logger: { ...logger, warn: (message) => warnings.push(message) } }, false, resolveDeployDriver("celld")),
        ).resolves.toStrictEqual({});
        expect(warnings.join("\n")).toContain("were not checked, its code could not be read");
    });

    // A real URL that happens to contain a placeholder word is a value: the token heuristic judges secret-shaped keys only.
    it("passes when a required URL names a placeholder word", async () => {
        expect.assertions(1);

        mkdirSync(join(root, "lunora"), { recursive: true });
        writeFileSync(join(root, "lunora", "auth.ts"), 'import "@lunora/auth";\n', "utf8");
        writeBuildConfig(
            Object.fromEntries(requiredSecrets(["@lunora/auth"]).map((entry) => [entry.key, entry.key === "AUTH_URL" ? "https://todo.acme.com" : "set"])),
        );

        await expect(offerMissingSecrets(root, { logger }, true, resolveDeployDriver("celld"))).resolves.toStrictEqual({});
    });

    // Only the app knows how it reads its own secrets: on a host with no secret store that may be a secret manager at runtime.
    it("warns, and does not abort, for a secrets.required name the build's vars lack", async () => {
        expect.assertions(2);

        writeFileSync(
            join(root, "wrangler.jsonc"),
            JSON.stringify({
                main: "virtual:lunora/worker",
                name: "app",
                secrets: { required: ["WEBHOOK_SECRET"] },
                vars: { LUNORA_ADMIN_TOKEN: "source-only" },
            }),
            "utf8",
        );
        // The build's own config is what celld deploys, so it is the one that names the requirement.
        writeBuildConfig({ LUNORA_ADMIN_TOKEN: "set" }, { secrets: { required: ["WEBHOOK_SECRET"] } });

        const warnings: string[] = [];

        await expect(
            offerMissingSecrets(root, { logger: { ...logger, warn: (message) => warnings.push(message) } }, true, resolveDeployDriver("celld")),
        ).resolves.toStrictEqual({});
        expect(warnings.join("\n")).toContain("WEBHOOK_SECRET");
    });

    // A name only the source config requires is not the deployed Worker's requirement: the build's config is what runs.
    it("does not warn for a secrets.required name only the source config carries", async () => {
        expect.assertions(2);

        writeFileSync(
            join(root, "wrangler.jsonc"),
            JSON.stringify({ main: "virtual:lunora/worker", name: "app", secrets: { required: ["WEBHOOK_SECRET"] }, vars: {} }),
            "utf8",
        );
        writeBuildConfig({ LUNORA_ADMIN_TOKEN: "set" });

        const warnings: string[] = [];

        await expect(
            offerMissingSecrets(root, { logger: { ...logger, warn: (message) => warnings.push(message) } }, true, resolveDeployDriver("celld")),
        ).resolves.toStrictEqual({});
        expect(warnings.join("\n")).not.toContain("WEBHOOK_SECRET");
    });

    it("passes when the build's vars carry the key", async () => {
        expect.assertions(1);

        writeBuildConfig({ LUNORA_ADMIN_TOKEN: "set" });

        await expect(offerMissingSecrets(root, { logger }, true, resolveDeployDriver("celld"))).resolves.toStrictEqual({});
    });
});

/** A project that imports the dev payment provider, with its development-only secret set in `.dev.vars`. */
describe("development-only secrets at deploy", () => {
    let root: string;

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-dev-only-secrets-"));
        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ main: "src/index.ts", name: "app" }), "utf8");
        mkdirSync(join(root, "lunora"), { recursive: true });
        writeFileSync(
            join(root, "lunora", "pay.ts"),
            'import { createDevPaymentProvider } from "@lunora/payment/dev";\nexport const dev = createDevPaymentProvider;\n',
            "utf8",
        );
        writeFileSync(join(root, ".dev.vars"), `${["LUNORA_DEV_PAYMENT_SECRET", "local"].join("=")}\n`, "utf8");
    });

    afterEach(() => {
        rmSync(root, { force: true, recursive: true });
    });

    it("does not remind to push a .dev.vars that holds only development-only keys", () => {
        expect.assertions(1);

        const warnings: string[] = [];

        warnDevVariablesNotPushed(root, { ...logger, warn: (message) => warnings.push(message) }, resolveDeployDriver("cloudflare"));

        expect(warnings).toStrictEqual([]);
    });

    it("requires nothing for it on a wrangler target, so a non-interactive deploy passes", async () => {
        expect.assertions(1);

        const names = requiredSecrets([]).map((entry) => entry.key);

        await expect(
            offerMissingSecrets(root, { logger, secretLister: () => Promise.resolve({ names, ok: true }) }, false, resolveDeployDriver("cloudflare")),
        ).resolves.toStrictEqual({});
    });

    it("neither asks to mint nor pushes it on an interactive wrangler deploy", async () => {
        expect.assertions(2);

        const names = requiredSecrets([]).map((entry) => entry.key);
        let asked = 0;
        const secretConfirm = () => {
            asked += 1;

            return Promise.resolve(false);
        };

        await expect(
            offerMissingSecrets(
                root,
                { logger, secretConfirm, secretLister: () => Promise.resolve({ names, ok: true }) },
                true,
                resolveDeployDriver("cloudflare"),
            ),
        ).resolves.toStrictEqual({});
        expect(asked).toBe(0);
    });

    it("requires nothing for it where there is no secret store", async () => {
        expect.assertions(1);

        mkdirSync(join(root, ".wrangler", "deploy"), { recursive: true });
        writeFileSync(
            join(root, "wrangler.jsonc"),
            JSON.stringify({ main: "index.js", name: "app", vars: Object.fromEntries(requiredSecrets([]).map((entry) => [entry.key, "set"])) }),
            "utf8",
        );

        await expect(offerMissingSecrets(root, { logger }, true, resolveDeployDriver("celld"))).resolves.toStrictEqual({});
    });
});

/** The app's own declarations join the gate: `secrets.required`, `# lunora:optional` and `# lunora:generate`. */
describe("secrets gate and the app's own declarations", () => {
    let root: string;
    const core = requiredSecrets([]).map((entry) => entry.key);

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-app-secrets-gate-"));
    });

    afterEach(() => {
        rmSync(root, { force: true, recursive: true });
    });

    const gate = (names: string[], interactive = false, extra: Record<string, unknown> = {}) =>
        offerMissingSecrets(
            root,
            { logger, secretLister: () => Promise.resolve({ names, ok: true }), ...extra },
            interactive,
            resolveDeployDriver("cloudflare"),
        );

    // The development-only exemption is for keys Lunora infers; a name wrangler itself lists is the app's own requirement.
    it("requires a development-only name that wrangler lists in secrets.required", async () => {
        expect.assertions(1);

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ name: "app", secrets: { required: ["LUNORA_DEV_PAYMENT_SECRET"] } }), "utf8");

        await expect(gate(core)).resolves.toStrictEqual({ error: expect.stringContaining("LUNORA_DEV_PAYMENT_SECRET") });
    });

    // A public URL set in `vars` is a plain value, never in `wrangler secret list`.
    it("counts a name the config sets in vars as supplied", async () => {
        expect.assertions(2);

        mkdirSync(join(root, "lunora"), { recursive: true });
        writeFileSync(join(root, "lunora", "auth.ts"), 'import "@lunora/auth";\n', "utf8");

        const withoutAuthUrl = requiredSecrets(["@lunora/auth"])
            .map((entry) => entry.key)
            .filter((key) => key !== "AUTH_URL");

        await expect(gate(withoutAuthUrl)).resolves.toStrictEqual({ error: expect.stringContaining("AUTH_URL") });

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ name: "app", vars: { AUTH_URL: "https://app.acme.dev" } }), "utf8");

        await expect(gate(withoutAuthUrl)).resolves.toStrictEqual({});
    });

    // A credential in `vars` is a placeholder or a leak, never the stored secret the Worker is required to have.
    it("does not count a credential set in vars as supplied", async () => {
        expect.assertions(1);

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ name: "app", vars: { LUNORA_ADMIN_TOKEN: "placeholder-token-value" } }), "utf8");

        await expect(gate(core.filter((key) => key !== "LUNORA_ADMIN_TOKEN"))).resolves.toStrictEqual({ error: expect.stringContaining("LUNORA_ADMIN_TOKEN") });
    });

    it("does not count an empty var as supplied", async () => {
        expect.assertions(1);

        mkdirSync(join(root, "lunora"), { recursive: true });
        writeFileSync(join(root, "lunora", "auth.ts"), 'import "@lunora/auth";\n', "utf8");
        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ name: "app", vars: { AUTH_URL: "" } }), "utf8");

        const withoutAuthUrl = requiredSecrets(["@lunora/auth"])
            .map((entry) => entry.key)
            .filter((key) => key !== "AUTH_URL");

        await expect(gate(withoutAuthUrl)).resolves.toStrictEqual({ error: expect.stringContaining("AUTH_URL") });
    });

    // A key Lunora cannot mint is the operator's to set: a terminal deploy must stop on it, and not offer to mint the rest first.
    it("refuses an interactive deploy whose target lacks a provider key, before offering to mint anything", async () => {
        expect.assertions(3);

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ name: "app", secrets: { required: ["WEBHOOK_SECRET"] } }), "utf8");

        let asked = 0;
        const outcome = await gate(core, true, {
            secretConfirm: () => {
                asked += 1;

                return Promise.resolve(true);
            },
        });

        expect(outcome.error).toMatch(/missing required secret\(s\) on the deploy target: WEBHOOK_SECRET/u);
        expect(outcome.error).toContain("wrangler secret put WEBHOOK_SECRET");
        expect(asked).toBe(0);
    });

    it("repeats a --target override in the deploy command it suggests, and not in wrangler's", async () => {
        expect.assertions(2);

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ name: "app", secrets: { required: ["WEBHOOK_SECRET"] } }), "utf8");

        const outcome = await gate([], true, { target: "cloudflare" });

        expect(outcome.error).toContain("`lunora deploy --target cloudflare`");
        expect(outcome.error).toContain("`wrangler secret put WEBHOOK_SECRET`");
    });

    // A framework build's redirect is what wrangler deploys, so the gate reads the config it points at, not the source it was built from.
    const writeRedirect = (built: Record<string, unknown>): void => {
        mkdirSync(join(root, ".wrangler", "deploy"), { recursive: true });
        mkdirSync(join(root, "dist"), { recursive: true });
        writeFileSync(join(root, ".wrangler", "deploy", "config.json"), JSON.stringify({ configPath: "../../dist/wrangler.json" }), "utf8");
        writeFileSync(join(root, "dist", "wrangler.json"), JSON.stringify({ name: "app", ...built }), "utf8");
    };

    it("does not require a secrets.required name that the built config leaves out", async () => {
        expect.assertions(1);

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ name: "app", secrets: { required: ["WEBHOOK_SECRET"] } }), "utf8");
        writeRedirect({});

        await expect(gate(core)).resolves.toStrictEqual({});
    });

    it("does not count a var that only the source config sets as supplied to the built Worker", async () => {
        expect.assertions(1);

        writeFileSync(
            join(root, "wrangler.jsonc"),
            JSON.stringify({ name: "app", secrets: { required: ["PUBLIC_URL"] }, vars: { PUBLIC_URL: "https://app.acme.dev" } }),
            "utf8",
        );
        writeRedirect({ secrets: { required: ["PUBLIC_URL"] } });

        await expect(gate(core)).resolves.toStrictEqual({ error: expect.stringContaining("PUBLIC_URL") });
    });

    it("refuses a deploy whose target lacks a secrets.required name", async () => {
        expect.assertions(2);

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ name: "app", secrets: { required: ["WEBHOOK_SECRET"] } }), "utf8");

        const outcome = await gate(core);

        expect(outcome.error).toMatch(/missing required secret\(s\) on the deploy target: WEBHOOK_SECRET/u);
        expect(outcome.error).toContain('`wrangler secret bulk < secrets.json`, where secrets.json is {"WEBHOOK_SECRET":"<value>"}');
    });

    it("passes once the target has it", async () => {
        expect.assertions(1);

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ name: "app", secrets: { required: ["WEBHOOK_SECRET"] } }), "utf8");

        await expect(gate([...core, "WEBHOOK_SECRET"])).resolves.toStrictEqual({});
    });

    it("reads the required names of the --env being deployed", async () => {
        expect.assertions(2);

        writeFileSync(
            join(root, "wrangler.jsonc"),
            JSON.stringify({ env: { staging: { secrets: { required: ["STAGING_ONLY"] } } }, name: "app", secrets: { required: ["TOP_LEVEL"] } }),
            "utf8",
        );

        await expect(gate(core, false, { env: "staging" })).resolves.toStrictEqual({ error: expect.stringContaining("STAGING_ONLY") });
        await expect(gate([...core, "STAGING_ONLY"], false, { env: "staging" })).resolves.toStrictEqual({});
    });

    // Wrangler refuses a deploy that lacks a `secrets.required` name, so marking it optional cannot excuse it.
    it("still requires a secrets.required name the app also marks optional", async () => {
        expect.assertions(1);

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ name: "app", secrets: { required: ["WEBHOOK_SECRET"] } }), "utf8");
        writeFileSync(join(root, ".dev.vars.example"), ["# lunora:optional", "WEBHOOK_SECRET=", ""].join("\n"), "utf8");

        await expect(gate(core)).resolves.toStrictEqual({ error: expect.stringContaining("WEBHOOK_SECRET") });
    });

    it("does not offer an optional marker for a package's key that secrets.required also lists", async () => {
        expect.assertions(2);

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ name: "app", secrets: { required: core } }), "utf8");

        const { error } = await gate([]);

        expect(error).toContain(`${core.join(", ")}: required by \`secrets.required\``);
        expect(error).not.toContain("lunora:optional");
    });

    it("offers a required name the example marks # lunora:generate for minting, and leaves an unmarked one to wrangler", async () => {
        expect.assertions(2);

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ name: "app", secrets: { required: ["ENGINE_SECRET", "PAYMENT_KEY"] } }), "utf8");
        writeFileSync(join(root, ".dev.vars.example"), ["# lunora:generate", "ENGINE_SECRET=replace-me", "PAYMENT_KEY=replace-me", ""].join("\n"), "utf8");

        const outcome = await gate(core);

        expect(outcome.error).toContain("ENGINE_SECRET can be any random value");
        expect(outcome.error).not.toMatch(/PAYMENT_KEY can be/u);
    });

    it("does not require an optional key that .dev.vars names", async () => {
        expect.assertions(2);

        writeFileSync(join(root, ".dev.vars"), 'SOMETHING_SECRET_PREVIOUS=""\n', "utf8");

        await expect(gate(core)).resolves.toStrictEqual({ error: expect.stringContaining("SOMETHING_SECRET_PREVIOUS") });

        writeFileSync(join(root, ".dev.vars.example"), ["# lunora:optional", "SOMETHING_SECRET_PREVIOUS=", ""].join("\n"), "utf8");

        await expect(gate(core)).resolves.toStrictEqual({});
    });

    // An app that passes `secret: env.BETTER_AUTH_SECRET` never reads the package's own `AUTH_SECRET`.
    it("lets an app that reads a package's secret under another name drop the package's key", async () => {
        expect.assertions(3);

        mkdirSync(join(root, "lunora"), { recursive: true });
        writeFileSync(join(root, "lunora", "auth.ts"), 'import "@lunora/auth";\n', "utf8");

        const names = [...core, "BETTER_AUTH_SECRET"];

        await expect(gate(names)).resolves.toStrictEqual({ error: expect.stringContaining("AUTH_SECRET") });

        writeFileSync(join(root, ".dev.vars.example"), ["# lunora:optional", "AUTH_SECRET=", "", "# lunora:optional", "AUTH_URL=", ""].join("\n"), "utf8");

        await expect(gate(names)).resolves.toStrictEqual({});

        // `env.optional` is the same statement without touching the example file.
        rmSync(join(root, ".dev.vars.example"));
        writeFileSync(join(root, "lunora.config.ts"), "export default { env: { optional: ['AUTH_SECRET', 'AUTH_URL'] } };\n", "utf8");

        await expect(gate(names)).resolves.toStrictEqual({});
    });

    it("tells a pipeline the one command that sets every missing secret, and how to opt out, never to use a terminal", async () => {
        expect.assertions(6);

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ env: { staging: { secrets: { required: ["WEBHOOK_SECRET"] } } }, name: "app" }), "utf8");
        writeFileSync(join(root, ".dev.vars"), `${["STRIPE_API_KEY", "sk_local_value"].join("=")}\n`, "utf8");

        const { error } = await gate([], false, { env: "staging" });

        expect(error).toContain(
            `\`wrangler secret bulk --env staging < secrets.json\`, where secrets.json is ${JSON.stringify({ LUNORA_ADMIN_TOKEN: "<value>", WEBHOOK_SECRET: "<value>", STRIPE_API_KEY: "<value>" })}`,
        );
        expect(error).toContain("If the app does not read LUNORA_ADMIN_TOKEN, STRIPE_API_KEY, mark the key `# lunora:optional`");
        expect(error).toContain("WEBHOOK_SECRET: required by `secrets.required`");
        expect(error).toContain("`env.optional`");
        expect(error).not.toContain("terminal");
        expect(error).not.toContain("sk_local_value");
    });

    it("refuses an interactive deploy whose offer to generate a missing secret is declined", async () => {
        expect.assertions(1);

        await expect(gate([], true, { secretConfirm: () => Promise.resolve(false) })).resolves.toStrictEqual({
            error: expect.stringContaining("missing required secret(s) on the deploy target: LUNORA_ADMIN_TOKEN"),
        });
    });

    it("names the same missing secrets interactively as in a pipeline", async () => {
        expect.assertions(2);

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ name: "app", secrets: { required: ["WEBHOOK_SECRET"] } }), "utf8");

        const named = /missing required secret\(s\) on the deploy target: LUNORA_ADMIN_TOKEN, WEBHOOK_SECRET\./u;

        await expect(gate([], true)).resolves.toStrictEqual({ error: expect.stringMatching(named) });
        await expect(gate([], false)).resolves.toStrictEqual({ error: expect.stringMatching(named) });
    });

    it("does not ask for a Resend key when mail goes through the send_email binding of the --env being deployed", async () => {
        expect.assertions(2);

        mkdirSync(join(root, "lunora"), { recursive: true });
        writeFileSync(
            join(root, "lunora", "mail.ts"),
            'import { env } from "cloudflare:workers";\nimport { createMailerFromEnv } from "@lunora/mail";\nexport const mailer = () => createMailerFromEnv(env, env.SEND_EMAIL ? { cloudflareSend: () => {} } : {});\n',
            "utf8",
        );
        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ env: { production: { send_email: [{ name: "SEND_EMAIL" }] } }, name: "app" }), "utf8");

        await expect(gate(core, false, { env: "production" })).resolves.toStrictEqual({});
        await expect(gate(core)).resolves.toStrictEqual({ error: expect.stringContaining("RESEND_API_KEY") });
    });

    describe("on a dry run", () => {
        /** A dry run that records what it said and fails the test if it asks or spawns. */
        const dryGate = async (interactive: boolean, extra: Record<string, unknown> = {}) => {
            const said: string[] = [];
            const acted: string[] = [];
            const record = (message: string): void => {
                said.push(message);
            };
            const outcome = await gate([], interactive, {
                dryRun: true,
                logger: { error: record, info: record, success: record, warn: record },
                secretConfirm: () => {
                    acted.push("confirm");

                    return Promise.resolve(true);
                },
                spawner: () => {
                    acted.push("spawn");

                    return Promise.resolve({ code: 0 });
                },
                ...extra,
            });

            return { acted, outcome, said: said.join("\n") };
        };

        it("fails where a pipeline deploy would, naming the missing secrets", async () => {
            expect.assertions(2);

            const { acted, outcome } = await dryGate(false);

            expect(outcome.error).toContain("missing required secret(s) on the deploy target: LUNORA_ADMIN_TOKEN");
            expect(acted).toStrictEqual([]);
        });

        it("warns from a terminal about a secret a deploy would offer to generate, without asking or pushing", async () => {
            expect.assertions(4);

            const { acted, outcome, said } = await dryGate(true);

            expect(outcome).toStrictEqual({});
            expect(said).toContain("not set on the target: LUNORA_ADMIN_TOKEN");
            expect(acted).toStrictEqual([]);
            expect(existsSync(join(root, ".dev.vars"))).toBe(false);
        });

        it("fails from a terminal where a deploy would refuse to generate the secret", async () => {
            expect.assertions(3);

            writeFileSync(join(root, ".dev.vars"), "", "utf8");
            // eslint-disable-next-line sonarjs/no-os-command-from-path -- `git` must resolve from PATH; fixed args, no shell.
            execFileSync("git", ["init", "--quiet"], { cwd: root });
            // eslint-disable-next-line sonarjs/no-os-command-from-path -- `git` must resolve from PATH; fixed args, no shell.
            execFileSync("git", ["add", ".dev.vars"], { cwd: root });

            const { acted, outcome } = await dryGate(true);

            expect(outcome.error).toContain("git rm --cached .dev.vars");
            expect(acted).toStrictEqual([]);
            expect(existsSync(join(root, ".gitignore"))).toBe(false);
        });

        it("fails from a terminal where a deploy would refuse because git does not read .gitignore", async () => {
            expect.assertions(3);

            writeFileSync(join(root, "ignore-rules"), "", "utf8");
            symlinkSync(join(root, "ignore-rules"), join(root, ".gitignore"));

            const { acted, outcome } = await dryGate(true);

            expect(outcome.error).toContain(".gitignore is a symlink, which git does not read");
            expect(acted).toStrictEqual([]);
            expect(readFileSync(join(root, "ignore-rules"), "utf8")).toBe("");
        });

        it("does not claim every secret is set when the app's code could not be read", async () => {
            expect.assertions(3);

            mkdirSync(join(root, "lunora"), { recursive: true });
            // A link whose target is gone is listed as a source file and fails to read.
            symlinkSync(join(root, "gone.ts"), join(root, "lunora", "broken.ts"));

            const { outcome, said } = await dryGate(false, { secretLister: () => Promise.resolve({ names: core, ok: true }) });

            expect(outcome).toStrictEqual({});
            expect(said).toContain("were not checked, its code could not be read");
            expect(said).not.toContain("every required secret is set");
        });

        it("says when every required secret is set", async () => {
            expect.assertions(2);

            const { outcome, said } = await dryGate(false, { secretLister: () => Promise.resolve({ names: core, ok: true }) });

            expect(outcome).toStrictEqual({});
            expect(said).toContain("every required secret is set");
        });

        it.each([
            ["the listing fails", () => Promise.resolve({ error: "\n\u001B[31m✘ [ERROR] Not logged in.\u001B[0m\n\nmore\n", names: [], ok: false })],
            ["the listing throws", () => Promise.reject(new Error("✘ [ERROR] Not logged in."))],
        ])("says the secrets were not checked, and why, when %s", async (_label, secretLister) => {
            expect.assertions(2);

            const { outcome, said } = await dryGate(false, { secretLister });

            expect(outcome).toStrictEqual({});
            expect(said).toBe("dry run: required secrets not checked, the target's secrets could not be listed: ✘ [ERROR] Not logged in.");
        });

        it.each([
            ["a temporary deploy, whose account does not exist yet", { temporary: true }, "not checked"],
            ["`lunora build`, whose artifact has no target yet", { commandName: "build" }, ""],
        ])("lists no secrets for %s", async (_label, extra, expected) => {
            expect.assertions(3);

            let listed = 0;
            const { outcome, said } = await dryGate(false, {
                ...extra,
                secretLister: () => {
                    listed += 1;

                    return Promise.resolve({ names: [], ok: true });
                },
            });

            expect(outcome).toStrictEqual({});
            expect(listed).toBe(0);
            expect(said).toContain(expected);
        });
    });
});
