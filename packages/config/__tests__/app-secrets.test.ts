import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { isUnfilledValue, readAppSecretDeclarations } from "../src/app-secrets";
import { planDevVariablesAugment, planDevVariablesScaffold } from "../src/scaffold-dev-variables";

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

    it("drops entries that are not names and survives a config it cannot parse", () => {
        expect.assertions(2);

        write("wrangler.jsonc", '{ "secrets": { "required": ["OK", 3, "", null] } }');

        expect(readAppSecretDeclarations({ projectRoot: root }).required).toStrictEqual(["OK"]);

        write("wrangler.jsonc", "{ not json");

        expect(readAppSecretDeclarations({ projectRoot: root }).required).toStrictEqual([]);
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
