import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import effectiveEnvironment from "../../src/util/effective-environment";

/** A dotenv file that sets the key to `value`. */
const dotenv = (value: string, key = "CLOUDFLARE_ENV"): string => `${key}=${value}\n`;

describe(effectiveEnvironment, () => {
    let root: string;

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-effective-env-"));
        vi.stubEnv("CLOUDFLARE_ENV", "");
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        rmSync(root, { force: true, recursive: true });
    });

    it("is undefined when nothing names an environment", () => {
        expect.assertions(1);

        expect(effectiveEnvironment(undefined, root)).toBeUndefined();
    });

    it("takes the environment CLOUDFLARE_ENV names", () => {
        expect.assertions(1);

        vi.stubEnv("CLOUDFLARE_ENV", "production");

        expect(effectiveEnvironment(undefined, root)).toBe("production");
    });

    it("lets an explicit --env win over the variable", () => {
        expect.assertions(1);

        vi.stubEnv("CLOUDFLARE_ENV", "production");

        expect(effectiveEnvironment("staging", root)).toBe("staging");
    });

    // Wrangler loads the project's `.env` files as well as the process environment, and a later file wins.
    it("reads the .env files, the later one winning", () => {
        expect.assertions(1);

        writeFileSync(join(root, ".env"), dotenv("staging"), "utf8");
        writeFileSync(join(root, ".env.local"), dotenv("production"), "utf8");

        expect(effectiveEnvironment(undefined, root)).toBe("production");
    });

    it("prefers the process environment to the .env files", () => {
        expect.assertions(1);

        writeFileSync(join(root, ".env"), dotenv("staging"), "utf8");
        vi.stubEnv("CLOUDFLARE_ENV", "production");

        expect(effectiveEnvironment(undefined, root)).toBe("production");
    });

    it("reads an empty assignment in a later .env file as clearing an earlier one", () => {
        expect.assertions(1);

        writeFileSync(join(root, ".env"), dotenv("production"), "utf8");
        writeFileSync(join(root, ".env.local"), dotenv(""), "utf8");

        expect(effectiveEnvironment(undefined, root)).toBeUndefined();
    });

    // Wrangler expands `${NAME}` in the `.env` files before it reads the variable, so the name must be the expanded one.
    it("expands a variable reference in .env to the environment it names", () => {
        expect.assertions(1);

        writeFileSync(join(root, ".env"), ["STAGE=staging", `CLOUDFLARE_ENV="\${STAGE}"`, ""].join("\n"), "utf8");

        expect(effectiveEnvironment(undefined, root)).toBe("staging");
    });

    it("expands a reference that points through another variable, the way wrangler does", () => {
        expect.assertions(1);

        writeFileSync(join(root, ".env"), ["BASE=staging", `STAGE=\${BASE}`, `CLOUDFLARE_ENV="\${STAGE}"`, ""].join("\n"), "utf8");

        expect(effectiveEnvironment(undefined, root)).toBe("staging");
    });

    it("reads a reference that resolves to nothing as no environment, not as the reference", () => {
        expect.assertions(1);

        writeFileSync(join(root, ".env"), `CLOUDFLARE_ENV=\${UNSET_STAGE}\n`, "utf8");

        expect(effectiveEnvironment(undefined, root)).toBeUndefined();
    });

    // Windows treats variable names as case-insensitive, and wrangler follows; on other platforms another case is another variable.
    it.each([
        ["win32", "production"],
        ["linux", undefined],
    ])("reads a differently cased key from .env on %s", (platform, expected) => {
        expect.assertions(1);

        writeFileSync(join(root, ".env"), dotenv("production", "cloudflare_env"), "utf8");

        const original = Object.getOwnPropertyDescriptor(process, "platform");

        Object.defineProperty(process, "platform", { value: platform });

        try {
            expect(effectiveEnvironment(undefined, root)).toBe(expected);
        } finally {
            Object.defineProperty(process, "platform", original ?? { value: platform });
        }
    });
});
