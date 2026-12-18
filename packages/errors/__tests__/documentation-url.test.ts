import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { ERROR_CATALOG, isInternalCode, LunoraError, resolveDocumentationUrl, toErrorBody } from "../src";

const publishedCodes = Object.keys(ERROR_CATALOG).filter((code) => !isInternalCode(code));

describe(resolveDocumentationUrl, () => {
    it("links a published catalog code to its section of the error reference", () => {
        expect.assertions(1);

        expect(resolveDocumentationUrl({ code: "NOT_UNIQUE" })).toBe("https://lunora.sh/docs/errors#not_unique");
    });

    it("keeps an explicit docsUrl over the default", () => {
        expect.assertions(1);

        expect(resolveDocumentationUrl({ code: "CONFLICT", docsUrl: "https://example.com/runbook" })).toBe("https://example.com/runbook");
    });

    it("ignores a docsUrl that is not a string", () => {
        expect.assertions(1);

        expect(resolveDocumentationUrl({ code: "CONFLICT", docsUrl: { href: "https://example.com" } })).toBe("https://lunora.sh/docs/errors#conflict");
    });

    it("gives no link for an internal or an uncatalogued code, which have no section", () => {
        expect.assertions(2);

        expect(resolveDocumentationUrl({ code: "INTERNAL" })).toBeUndefined();
        expect(resolveDocumentationUrl({ code: "MY_APP_SPECIFIC_CODE" })).toBeUndefined();
    });

    it("points every published code at a heading the reference page actually has", () => {
        expect.hasAssertions();

        const page = readFileSync(fileURLToPath(new URL("../../../apps/docs/src/content/docs/errors.mdx", import.meta.url)), "utf8");
        const headings = new Set([...page.matchAll(/^### `([A-Z0-9_]+)`$/gmu)].map((match) => match[1]));

        for (const code of publishedCodes) {
            // github-slugger lowercases and keeps `_`, so the lowercased code is the heading id only while codes stay in this alphabet.
            expect(code).toMatch(/^[A-Z0-9_]+$/u);
            expect(headings.has(code)).toBe(true);
            expect(resolveDocumentationUrl({ code })).toBe(`https://lunora.sh/docs/errors#${code.toLowerCase()}`);
        }
    });
});

describe("toErrorBody docsUrl default", () => {
    it("puts the reference link on a catalog error that set no docsUrl", () => {
        expect.assertions(1);

        expect(toErrorBody(new LunoraError("CONFLICT", "stale")).body.docsUrl).toBe("https://lunora.sh/docs/errors#conflict");
    });

    it("leaves docsUrl off an uncatalogued code and off a redacted body", () => {
        expect.assertions(2);

        expect(toErrorBody(new LunoraError("MY_APP_SPECIFIC_CODE", "nope", { status: 400 })).body.docsUrl).toBeUndefined();
        expect(toErrorBody(new LunoraError("INTERNAL", "unknown table: users")).body.docsUrl).toBeUndefined();
    });
});
