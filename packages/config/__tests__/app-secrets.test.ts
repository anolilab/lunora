import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { isUnfilledValue, readAppSecretDeclarations } from "../src/app-secrets";
import { fillDevSecrets, planDevVariablesAugment, planDevVariablesScaffold } from "../src/scaffold-dev-variables";

describe("readAppSecretDeclarations", () => {
    let root: string;

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-app-secrets-"));
    });

    afterEach(() => {
        rmSync(root, { force: true, recursive: true });
    });

    const write = (name: string, content: string): void => {
        writeFileSync(join(root, name), content, "utf8");
    };

    it("declares nothing for a project with no wrangler config, example or lunora config", () => {
        expect.assertions(3);

        const declared = readAppSecretDeclarations({ projectRoot: root });

        expect(declared.required).toStrictEqual([]);
        expect(declared.optional.size).toBe(0);
        expect(declared.generate.size).toBe(0);
    });

    it("reads secrets.required of the top level, and of the named environment when it has one", () => {
        expect.assertions(4);

        write(
            "wrangler.jsonc",
            `{
                // a comment, as wrangler allows
                "name": "app",
                "secrets": { "required": ["STRIPE_SECRET_KEY", "WEBHOOK_SECRET"] },
                "env": { "staging": { "secrets": { "required": ["STAGING_ONLY"] } }, "bare": {} },
            }`,
        );

        expect(readAppSecretDeclarations({ projectRoot: root }).required).toStrictEqual(["STRIPE_SECRET_KEY", "WEBHOOK_SECRET"]);
        expect(readAppSecretDeclarations({ environment: "staging", projectRoot: root }).required).toStrictEqual(["STAGING_ONLY"]);
        // `secrets` is not inheritable in wrangler: an environment block that declares none requires none, whatever the top level lists.
        expect(readAppSecretDeclarations({ environment: "bare", projectRoot: root }).required).toStrictEqual([]);
        // The scope fallback `resolveLocalWorkerEnv` uses: a name that is no environment at all falls back to the top level.
        expect(readAppSecretDeclarations({ environment: "other", projectRoot: root }).required).toStrictEqual(["STRIPE_SECRET_KEY", "WEBHOOK_SECRET"]);
    });

    it("lists the names the active scope sets in vars", () => {
        expect.assertions(2);

        write(
            "wrangler.jsonc",
            JSON.stringify({ env: { staging: { vars: { STAGING_URL: "x" } } }, name: "app", vars: { AUTH_URL: "https://app.acme.dev", LOG_LEVEL: "info" } }),
        );

        expect([...readAppSecretDeclarations({ projectRoot: root }).vars]).toStrictEqual(["AUTH_URL", "LOG_LEVEL"]);
        expect([...readAppSecretDeclarations({ environment: "staging", projectRoot: root }).vars]).toStrictEqual(["STAGING_URL"]);
    });

    // A framework build's redirect names the config wrangler deploys: the declarations are read from that, not the source it was built from.
    it("reads the config a build redirect points to, not the source it was built from", () => {
        expect.assertions(2);

        write("wrangler.jsonc", JSON.stringify({ name: "app", secrets: { required: ["WEBHOOK_SECRET"] }, vars: { AUTH_URL: "https://app.acme.dev" } }));
        mkdirSync(join(root, ".wrangler", "deploy"), { recursive: true });
        mkdirSync(join(root, "dist"), { recursive: true });
        writeFileSync(join(root, ".wrangler", "deploy", "config.json"), JSON.stringify({ configPath: "../../dist/wrangler.json" }), "utf8");
        writeFileSync(join(root, "dist", "wrangler.json"), JSON.stringify({ name: "app", secrets: { required: ["PUBLIC_URL"] } }), "utf8");

        const declared = readAppSecretDeclarations({ projectRoot: root });

        expect(declared.required).toStrictEqual(["PUBLIC_URL"]);
        expect(declared.vars.has("AUTH_URL")).toBe(false);
    });

    // `vars` is plain text in the config, so it supplies a public setting once it has a value and never a credential.
    it("counts only a usable, non-credential var as supplied", () => {
        expect.assertions(1);

        write(
            "wrangler.jsonc",
            JSON.stringify({
                name: "app",
                vars: {
                    AUTH_SECRET: "a-real-looking-value",
                    AUTH_URL: "https://app.acme.dev",
                    BLANK_URL: "  ",
                    LUNORA_ADMIN_TOKEN: "changeme",
                    PORT: 8787,
                    TEMPLATE_URL: "<your-url>",
                },
            }),
        );

        expect([...readAppSecretDeclarations({ projectRoot: root }).vars]).toStrictEqual(["AUTH_URL", "PORT"]);
    });

    // A placeholder is the unset state for a public setting too: the Worker cannot use `changeme` as a URL.
    it("does not count a placeholder value as supplying a public setting", () => {
        expect.assertions(1);

        write("wrangler.jsonc", JSON.stringify({ name: "app", vars: { AUTH_URL: "changeme", CALLBACK_URL: "replace-me", SITE_URL: "https://app.acme.dev" } }));

        expect([...readAppSecretDeclarations({ projectRoot: root }).vars]).toStrictEqual(["SITE_URL"]);
    });

    // A name the packages mint is a credential whatever it is called: a renamed signing key is never a plain value.
    it("does not count a plain var as supplying a name the packages mint", () => {
        expect.assertions(1);

        write("wrangler.jsonc", JSON.stringify({ name: "app", vars: { AUTH_MATERIAL: "plaintext-signing-material", AUTH_URL: "https://app.acme.dev" } }));

        expect([...readAppSecretDeclarations({ credentials: new Set(["AUTH_MATERIAL"]), projectRoot: root }).vars]).toStrictEqual(["AUTH_URL"]);
    });

    it("drops entries that are not names and survives a config it cannot parse", () => {
        expect.assertions(2);

        write("wrangler.jsonc", '{ "secrets": { "required": ["OK", 3, "", null] } }');

        expect(readAppSecretDeclarations({ projectRoot: root }).required).toStrictEqual(["OK"]);

        write("wrangler.jsonc", "{ not json");

        expect(readAppSecretDeclarations({ projectRoot: root }).required).toStrictEqual([]);
    });

    // Only `--env` selects an environment: the deploy and the files it records minted values in follow it too.
    it("does not read CLOUDFLARE_ENV, so every command checks the scope --env names", () => {
        expect.assertions(1);

        write(
            "wrangler.jsonc",
            JSON.stringify({ env: { production: { secrets: { required: ["PROD_ONLY"] } } }, name: "app", secrets: { required: ["TOP_LEVEL"] } }),
        );
        vi.stubEnv("CLOUDFLARE_ENV", "production");

        try {
            expect(readAppSecretDeclarations({ projectRoot: root }).required).toStrictEqual(["TOP_LEVEL"]);
        } finally {
            vi.unstubAllEnvs();
        }
    });

    it("reads no markers from an example it cannot read, instead of throwing", () => {
        expect.assertions(1);

        mkdirSync(join(root, ".dev.vars.example"));

        expect(readAppSecretDeclarations({ projectRoot: root }).optional.size).toBe(0);
    });

    it("merges the example's markers with env.optional from lunora.config", () => {
        expect.assertions(2);

        write(".dev.vars.example", ["# lunora:optional", "SOMETHING_PREVIOUS=", "", "# lunora:generate", "ENGINE_SECRET=replace-me"].join("\n"));
        write("lunora.config.ts", "export default { env: { optional: ['OTHER_PREVIOUS'] } };\n");

        const declared = readAppSecretDeclarations({ projectRoot: root });

        expect([...declared.optional].toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["OTHER_PREVIOUS", "SOMETHING_PREVIOUS"]);
        expect([...declared.generate]).toStrictEqual(["ENGINE_SECRET"]);
    });
});

describe("a key marked both optional and generate", () => {
    it("is minted, not optional", () => {
        expect.assertions(2);

        const root = mkdtempSync(join(tmpdir(), "lunora-app-secrets-both-"));

        try {
            writeFileSync(join(root, ".dev.vars.example"), ["# lunora:optional, generate", "BOTH_SECRET=", ""].join("\n"), "utf8");
            writeFileSync(join(root, "lunora.config.ts"), "export default { env: { optional: ['BOTH_SECRET'] } };\n", "utf8");

            const declared = readAppSecretDeclarations({ projectRoot: root });

            expect(declared.optional.has("BOTH_SECRET")).toBe(false);
            expect(declared.generate.has("BOTH_SECRET")).toBe(true);
        } finally {
            rmSync(root, { force: true, recursive: true });
        }
    });
});

describe("a key wrangler requires", () => {
    it("is never optional, whatever marks it", () => {
        expect.assertions(2);

        const root = mkdtempSync(join(tmpdir(), "lunora-app-secrets-required-"));

        try {
            writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ name: "app", secrets: { required: ["WEBHOOK_SECRET"] } }), "utf8");
            writeFileSync(
                join(root, ".dev.vars.example"),
                ["# lunora:optional", "WEBHOOK_SECRET=", "", "# lunora:optional", "OTHER_PREVIOUS=", ""].join("\n"),
                "utf8",
            );

            const declared = readAppSecretDeclarations({ projectRoot: root });

            expect(declared.optional.has("WEBHOOK_SECRET")).toBe(false);
            expect(declared.optional.has("OTHER_PREVIOUS")).toBe(true);
        } finally {
            rmSync(root, { force: true, recursive: true });
        }
    });
});

describe("isUnfilledValue", () => {
    const optional = new Set(["SOMETHING_PREVIOUS"]);

    it("exempts only an empty value of an optional key", () => {
        expect.assertions(4);

        expect(isUnfilledValue("SOMETHING_PREVIOUS", "", optional)).toBe(false);
        expect(isUnfilledValue("SOMETHING_PREVIOUS", "  ", optional)).toBe(false);
        // The marker excuses an empty value, not a forgotten one.
        expect(isUnfilledValue("SOMETHING_PREVIOUS", "changeme", optional)).toBe(true);
        expect(isUnfilledValue("REQUIRED_KEY", "", optional)).toBe(true);
    });
});

// The example is the app's own file, so a `# lunora:generate` key is minted by the same paths that mint a package's.
describe("a key marked # lunora:generate", () => {
    const example = ["# lunora:generate", "ENGINE_SECRET=replace-me", "", "PAYMENT_KEY=replace-me"].join("\n");

    it("is minted when .dev.vars is scaffolded from the example, and a provider key is not", () => {
        expect.assertions(3);

        const plan = planDevVariablesScaffold({ devVarsExists: false, exampleContent: example, randomHex: () => "a".repeat(64) });

        expect(plan.status).toBe("generate");
        expect("generatedKeys" in plan && plan.generatedKeys).toStrictEqual(["ENGINE_SECRET"]);
        expect("content" in plan && plan.content).toContain("PAYMENT_KEY=replace-me");
    });

    it("is minted when it is added to an existing .dev.vars", () => {
        expect.assertions(1);

        const plan = planDevVariablesAugment({ exampleContent: example, existingContent: "", randomHex: () => "b".repeat(64) });

        expect(plan.generatedKeys).toStrictEqual(["ENGINE_SECRET"]);
    });
});

describe("a package's key marked # lunora:optional", () => {
    it("is not minted when .dev.vars is scaffolded from the example, and its neighbours still are", () => {
        expect.assertions(1);

        const example = ["# lunora:optional", "AUTH_SECRET=", "", "STORAGE_SIGNING_SECRET="].join("\n");
        const plan = planDevVariablesScaffold({ devVarsExists: false, exampleContent: example, randomHex: () => "a".repeat(64) });

        expect("generatedKeys" in plan && plan.generatedKeys).toStrictEqual(["STORAGE_SIGNING_SECRET"]);
    });
});

describe("scaffolding and an example that marks a key optional", () => {
    it("does not prompt to add an optional key that .dev.vars leaves out", () => {
        expect.assertions(2);

        const example = ["# lunora:optional", "SOMETHING_PREVIOUS=", "", "REAL_KEY=replace-me"].join("\n");
        const plan = planDevVariablesAugment({ exampleContent: example, existingContent: "", randomHex: () => "a".repeat(64) });

        expect(plan.missingKeys).toStrictEqual(["REAL_KEY"]);
        expect(plan.additions.join("\n")).not.toContain("SOMETHING_PREVIOUS");
    });

    it("does not append an optional admin token when it fills .dev.vars", () => {
        expect.assertions(2);

        const root = mkdtempSync(join(tmpdir(), "lunora-app-secrets-fill-"));

        try {
            writeFileSync(join(root, ".dev.vars.example"), ["# lunora:optional", "LUNORA_ADMIN_TOKEN=", ""].join("\n"), "utf8");
            writeFileSync(join(root, ".dev.vars"), 'OTHER="x"\n', "utf8");

            const result = fillDevSecrets({ cwd: root, randomHex: () => "a".repeat(64) });

            expect(result.addedKeys).toStrictEqual([]);
            expect(result.status).toBe("unchanged");
        } finally {
            rmSync(root, { force: true, recursive: true });
        }
    });
});
