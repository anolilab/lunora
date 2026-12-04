import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { isSecretKeyName } from "../../../shared/secret-key";
import { DEVELOPMENT_ONLY_SECRET_KEYS, MINTABLE_SECRET_KEYS, PACKAGE_SECRETS_REGISTRY, secretsForPackages } from "../src/package-secrets-registry";
import { buildPackageSecretsBlock, ensureDevVariables, ensureDevVarsExample, isPlaceholderValue } from "../src/scaffold-dev-variables";

/** Strip one layer of surrounding quotes from a raw value string. */
const stripQuotes = (raw: string): string =>
    raw.length >= 2 && ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) ? raw.slice(1, -1) : raw;

/**
 * Parse a `.dev.vars` block and return the unquoted values of every
 * secret-keyed assignment (keys {@link isSecretKeyName} accepts).
 * Uses a functional pipeline — no `if` branches in test scope.
 */
const secretEntryValues = (text: string): string[] =>
    text
        .split(/\r?\n/u)
        .map((line) => line.trim())
        .filter((trimmed) => trimmed.length > 0 && !trimmed.startsWith("#") && trimmed.includes("="))
        .map((trimmed) => {
            return { equalsIndex: trimmed.indexOf("="), trimmed };
        })
        .filter(({ equalsIndex }) => equalsIndex > 0)
        .map(({ trimmed, equalsIndex }) => {
            return { key: trimmed.slice(0, equalsIndex).trim(), rawValue: trimmed.slice(equalsIndex + 1).trim() };
        })
        .filter(({ key }) => isSecretKeyName(key))
        .map(({ rawValue }) => stripQuotes(rawValue));

// ─────────────────────────────────────────────────────────────────────────────
// secretsForPackages
// ─────────────────────────────────────────────────────────────────────────────

describe("secretsForPackages", () => {
    it("returns entries for known packages in declaration order", () => {
        expect.assertions(3);

        const entries = secretsForPackages(["@lunora/auth"]);

        expect(entries.length).toBeGreaterThan(0);
        // First key is AUTH_SECRET, as declared in the registry.
        expect(entries[0]?.key).toBe("AUTH_SECRET");
        // All entries have description and docsUrl populated.
        expect(entries.every((entry) => entry.description.length > 0 && entry.docsUrl.length > 0)).toBe(true);
    });

    it("returns entries for multiple packages in the order supplied", () => {
        expect.assertions(2);

        const entries = secretsForPackages(["@lunora/auth", "@lunora/payment/stripe"]);
        const keys = entries.map((entry) => entry.key);

        // Auth entries come before payment entries.
        const firstAuthIndex = keys.indexOf("AUTH_SECRET");
        const firstPaymentIndex = keys.indexOf("STRIPE_SECRET_KEY");

        expect(firstAuthIndex).toBeGreaterThanOrEqual(0);
        expect(firstAuthIndex).toBeLessThan(firstPaymentIndex);
    });

    it("silently ignores unknown package names", () => {
        expect.assertions(1);

        const entries = secretsForPackages(["@lunora/does-not-exist", "@lunora/also-unknown"]);

        expect(entries).toStrictEqual([]);
    });

    it("returns no entries for an empty list", () => {
        expect.assertions(1);

        expect(secretsForPackages([])).toStrictEqual([]);
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// packageSecretsRegistry — placeholder-only invariant
// ─────────────────────────────────────────────────────────────────────────────

describe("packageSecretsRegistry", () => {
    it("secret-keyed entries have placeholder values (never a real secret)", () => {
        expect.hasAssertions();

        // Reviewer-visible assertion: the registry can never emit a real secret
        // value for secret-named keys. Non-secret keys
        // (like AUTH_URL) may carry real default values (e.g. a localhost URL).
        const secretEntries = Object.values(PACKAGE_SECRETS_REGISTRY)
            .flat()
            .filter((entry) => isSecretKeyName(entry.key));

        for (const entry of secretEntries) {
            expect(isPlaceholderValue(entry.placeholderValue), `${entry.key}.placeholderValue must be a placeholder`).toBe(true);
        }
    });

    it("every entry has a non-empty description and an https docsUrl", () => {
        expect.assertions(1);

        const entries = Object.values(PACKAGE_SECRETS_REGISTRY).flat();

        expect(entries.every((entry) => entry.description.length > 0 && entry.docsUrl.startsWith("https://"))).toBe(true);
    });

    it("stripe and polar link to their own docs pages, not anchors on the payment index", () => {
        expect.assertions(2);

        for (const provider of ["stripe", "polar"]) {
            const urls = new Set(PACKAGE_SECRETS_REGISTRY[`@lunora/payment/${provider}`]?.map((entry) => entry.docsUrl));

            expect([...urls]).toStrictEqual([`https://lunora.sh/docs/packages/payment/${provider}`]);
        }
    });

    it("every payment provider names its webhook secret *_WEBHOOK_SECRET", () => {
        expect.assertions(4);

        for (const provider of ["creem", "dodopayments", "polar", "stripe"]) {
            const keys = PACKAGE_SECRETS_REGISTRY[`@lunora/payment/${provider}`]?.map((entry) => entry.key) ?? [];

            expect(keys.filter((key) => key.includes("WEBHOOK"))).toStrictEqual([expect.stringMatching(/_WEBHOOK_SECRET$/)]);
        }
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// buildPackageSecretsBlock
// ─────────────────────────────────────────────────────────────────────────────

describe("buildPackageSecretsBlock", () => {
    it("contributes no package secrets when no packages have requirements (core token already present)", () => {
        expect.assertions(1);

        // `LUNORA_ADMIN_TOKEN` is an always-included core secret; mark it present
        // so this asserts only that the package itself contributes nothing.
        expect(buildPackageSecretsBlock(["@lunora/runtime"], new Set(["LUNORA_ADMIN_TOKEN"]))).toBe("");
    });

    it("contributes no package secrets for an empty package list (core token already present)", () => {
        expect.assertions(1);

        expect(buildPackageSecretsBlock([], new Set(["LUNORA_ADMIN_TOKEN"]))).toBe("");
    });

    it("always emits the core LUNORA_ADMIN_TOKEN even with no package secrets", () => {
        expect.assertions(1);

        expect(buildPackageSecretsBlock([], new Set())).toContain("LUNORA_ADMIN_TOKEN=");
    });

    it("includes key=placeholder lines for each secret of the given packages", () => {
        expect.assertions(2);

        const block = buildPackageSecretsBlock(["@lunora/auth"], new Set());

        expect(block).toContain("AUTH_SECRET=");
        expect(block).toContain("AUTH_URL=");
    });

    it("includes description comment and docs URL above each entry", () => {
        expect.assertions(2);

        const block = buildPackageSecretsBlock(["@lunora/auth"], new Set());

        // Description comment must appear.
        expect(block).toMatch(/^#.+/mu);
        // Docs URL comment must appear.
        expect(block).toContain("# Docs:");
    });

    it("skips keys that are already present in existingKeys", () => {
        expect.assertions(2);

        const block = buildPackageSecretsBlock(["@lunora/auth"], new Set(["AUTH_SECRET"]));

        // AUTH_SECRET is already present — should not appear.
        expect(block).not.toContain("AUTH_SECRET=");
        // AUTH_URL is not in existingKeys — should appear.
        expect(block).toContain("AUTH_URL=");
    });

    it("returns empty string when all keys are already present", () => {
        expect.assertions(1);

        // Include the always-present core token so the block is genuinely empty.
        const authKeys = new Set([...secretsForPackages(["@lunora/auth"]).map((entry) => entry.key), "LUNORA_ADMIN_TOKEN"]);

        expect(buildPackageSecretsBlock(["@lunora/auth"], authKeys)).toBe("");
    });

    it("never emits a real secret value — secret-keyed entries have placeholder values", () => {
        expect.assertions(1);

        const block = buildPackageSecretsBlock(["@lunora/auth", "@lunora/payment/stripe"], new Set());
        const values = secretEntryValues(block);

        expect(values.every((value) => isPlaceholderValue(value))).toBe(true);
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// ensureDevVarsExample
// ─────────────────────────────────────────────────────────────────────────────

describe("ensureDevVarsExample", () => {
    let dir: string;

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), "lunora-devvars-example-"));
    });

    afterEach(() => {
        rmSync(dir, { force: true, recursive: true });
    });

    it("creates .dev.vars.example when it does not exist", () => {
        expect.assertions(3);

        const added = ensureDevVarsExample(dir, ["@lunora/auth"]);

        expect(added.length).toBeGreaterThan(0);
        expect(existsSync(join(dir, ".dev.vars.example"))).toBe(true);
        expect(readFileSync(join(dir, ".dev.vars.example"), "utf8")).toContain("AUTH_SECRET=");
    });

    it("appends missing secrets to an existing .dev.vars.example", () => {
        expect.assertions(3);

        writeFileSync(join(dir, ".dev.vars.example"), 'AUTH_SECRET="replace-me"\n', "utf8");

        const added = ensureDevVarsExample(dir, ["@lunora/auth"]);

        // AUTH_SECRET was already there; the core admin token + AUTH_URL are added.
        expect(added).toStrictEqual(["LUNORA_ADMIN_TOKEN", "AUTH_URL"]);

        const content = readFileSync(join(dir, ".dev.vars.example"), "utf8");

        expect(content).toContain('AUTH_SECRET="replace-me"');
        expect(content).toContain("AUTH_URL=");
    });

    it("is idempotent — re-running does not duplicate keys", () => {
        expect.assertions(2);

        ensureDevVarsExample(dir, ["@lunora/auth"]);
        const firstContent = readFileSync(join(dir, ".dev.vars.example"), "utf8");

        ensureDevVarsExample(dir, ["@lunora/auth"]);
        const secondContent = readFileSync(join(dir, ".dev.vars.example"), "utf8");

        expect(secondContent).toBe(firstContent);

        // Count occurrences of AUTH_SECRET= — should be exactly 1.
        const occurrences = (secondContent.match(/AUTH_SECRET=/gu) ?? []).length;

        expect(occurrences).toBe(1);
    });

    it("returns an empty array when all secrets are already present", () => {
        expect.assertions(1);

        // Pre-populate with all auth entries plus the always-present core token.
        const authEntries = secretsForPackages(["@lunora/auth"]);
        const existing = `LUNORA_ADMIN_TOKEN="x"\n${authEntries.map((entry) => `${entry.key}="${entry.placeholderValue}"`).join("\n")}\n`;

        writeFileSync(join(dir, ".dev.vars.example"), existing, "utf8");

        const added = ensureDevVarsExample(dir, ["@lunora/auth"]);

        expect(added).toStrictEqual([]);
    });

    it("produces entries for multiple packages (auth + payment)", () => {
        expect.assertions(4);

        const added = ensureDevVarsExample(dir, ["@lunora/auth", "@lunora/payment", "@lunora/payment/creem"]);

        expect(added).toContain("AUTH_SECRET");
        expect(added).toContain("CREEM_API_KEY");
        // Only the imported adapter's secrets, not every provider's (#1022).
        expect(added).not.toContain("STRIPE_SECRET_KEY");

        const content = readFileSync(join(dir, ".dev.vars.example"), "utf8");

        expect(content).toContain("AUTH_SECRET=");
    });

    it("scaffolds the dev payment provider's webhook secret", () => {
        expect.assertions(1);

        expect(ensureDevVarsExample(dir, ["@lunora/payment/dev"])).toContain("LUNORA_DEV_PAYMENT_SECRET");
    });

    it("marks the dev payment provider's secret development-only, yet still scaffolded and mintable", () => {
        expect.assertions(4);

        expect(DEVELOPMENT_ONLY_SECRET_KEYS.has("LUNORA_DEV_PAYMENT_SECRET")).toBe(true);
        expect(MINTABLE_SECRET_KEYS.has("LUNORA_DEV_PAYMENT_SECRET")).toBe(true);
        expect(ensureDevVarsExample(dir, ["@lunora/payment/dev"])).toContain("LUNORA_DEV_PAYMENT_SECRET");
        // Only the entries marked so: a provider's real secret is never withheld from a deploy.
        expect([...DEVELOPMENT_ONLY_SECRET_KEYS]).toStrictEqual(["LUNORA_DEV_PAYMENT_SECRET"]);
    });

    it("emits only the configured notify channel's secrets (#1039)", () => {
        expect.assertions(2);

        const added = ensureDevVarsExample(dir, ["@lunora/notify", "@lunora/notify:webPush"]);

        expect(added).toStrictEqual(expect.arrayContaining(["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"]));
        expect(added.filter((key) => key.startsWith("FCM_"))).toStrictEqual([]);
    });

    it("emits only the core LUNORA_ADMIN_TOKEN for packages with no registered secrets", () => {
        expect.assertions(2);

        const added = ensureDevVarsExample(dir, ["@lunora/runtime", "@lunora/client"]);

        // The packages contribute nothing, but the always-present core token is written.
        expect(added).toStrictEqual(["LUNORA_ADMIN_TOKEN"]);
        expect(existsSync(join(dir, ".dev.vars.example"))).toBe(true);
    });

    it("never writes a real secret value — secret-keyed entries have placeholder values", () => {
        expect.assertions(1);

        ensureDevVarsExample(dir, ["@lunora/auth", "@lunora/payment/stripe", "@lunora/mail"]);

        const content = readFileSync(join(dir, ".dev.vars.example"), "utf8");
        const values = secretEntryValues(content);

        expect(values.every((value) => isPlaceholderValue(value))).toBe(true);
    });

    it("produces RESEND_API_KEY for a mail-using project (LOW 3 regression)", () => {
        expect.assertions(3);

        const added = ensureDevVarsExample(dir, ["@lunora/mail"]);

        expect(added).toContain("RESEND_API_KEY");

        const content = readFileSync(join(dir, ".dev.vars.example"), "utf8");

        expect(content).toContain("RESEND_API_KEY=");

        // Must be a placeholder, not a real key.
        const values = secretEntryValues(content);

        expect(values.every((value) => isPlaceholderValue(value))).toBe(true);
    });

    it("includes description comments and docs URLs in the output", () => {
        expect.assertions(2);

        ensureDevVarsExample(dir, ["@lunora/auth"]);

        const content = readFileSync(join(dir, ".dev.vars.example"), "utf8");

        expect(content).toMatch(/^#.+/mu);
        expect(content).toContain("# Docs: https://lunora.sh/docs/packages/auth");
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// End-to-end: example → real .dev.vars carries the core admin token
// ─────────────────────────────────────────────────────────────────────────────

describe("dev admin-token end-to-end", () => {
    let dir: string;

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), "lunora-devvars-e2e-"));
    });

    afterEach(() => {
        rmSync(dir, { force: true, recursive: true });
    });

    /**
     * Regression guard for the studio login gate appearing in dev. `lunora add`
     * writes `.dev.vars.example` (the core `LUNORA_ADMIN_TOKEN` is always
     * included), then the dev flow scaffolds the real `.dev.vars` from it with
     * the secret auto-filled. The `@lunora/vite` studio host reads that token to
     * skip its login page — so this whole pipeline MUST carry it through, even
     * for a project that pulled in NO add-on packages.
     */
    it("scaffolds a real .dev.vars with a filled admin token from an example with no add-on packages", async () => {
        expect.assertions(3);

        // 1. `lunora add` (no add-on packages) — only the core token is required.
        const added = ensureDevVarsExample(dir, []);

        expect(added).toStrictEqual(["LUNORA_ADMIN_TOKEN"]);

        // 2. dev scaffolds the real `.dev.vars` from the example, auto-filling secrets.
        const result = await ensureDevVariables({
            confirm: async () => true,
            cwd: dir,
            info: () => undefined,
            randomHex: (bytes) => "a".repeat(bytes * 2),
        });

        expect(result.generatedKeys).toContain("LUNORA_ADMIN_TOKEN");

        const devVars = readFileSync(join(dir, ".dev.vars"), "utf8");

        // The token is present AND filled with a real generated value (the 64-char
        // hex), not left as a placeholder — a placeholder/empty token would
        // re-trigger the studio login gate in dev.
        expect(devVars).toContain(`LUNORA_ADMIN_TOKEN="${"a".repeat(64)}"`);
    });
});
