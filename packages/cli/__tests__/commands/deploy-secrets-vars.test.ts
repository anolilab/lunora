import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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

    const writeBuildConfig = (vars: Record<string, string>): void => {
        writeFileSync(join(root, "dist", "server", "wrangler.json"), JSON.stringify({ main: "index.js", name: "app", vars }), "utf8");
    };

    // Interactive too: nothing can supply the value to a host without a secret store.
    it("aborts an interactive deploy when the build's vars lack a key the source config carries", async () => {
        expect.assertions(1);

        writeBuildConfig({});

        await expect(offerMissingSecrets(root, { logger }, true, resolveDeployDriver("celld"))).resolves.toStrictEqual({
            error: expect.stringMatching(/missing required secret\(s\) in the wrangler vars: .*LUNORA_ADMIN_TOKEN/u),
        });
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
        writeFileSync(join(root, ".dev.vars"), `${["DEV_PAYMENT_WEBHOOK_SECRET", "local"].join("=")}\n`, "utf8");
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
