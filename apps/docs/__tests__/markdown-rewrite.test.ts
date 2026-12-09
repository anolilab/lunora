import { describe, expect, it } from "vitest";

import { rewriteMarkdownUrl } from "@/lib/markdown-rewrite";

const ORIGIN = "https://lunora.sh";

describe(rewriteMarkdownUrl, () => {
    it.each([
        ["/docs/getting-started.md", "/llms.mdx/docs/getting-started"],
        ["/docs/concepts/sharding.md", "/llms.mdx/docs/concepts/sharding"],
    ])("serves %s from the llms.mdx route", (path, expected) => {
        expect.assertions(1);

        expect(rewriteMarkdownUrl(new URL(path, ORIGIN))?.pathname).toBe(expected);
    });

    it.each(["/docs/concepts/sharding", "/docs", "/blog/post.md", "/docs/a.md/b"])("leaves %s to its own route", (path) => {
        expect.assertions(1);

        expect(rewriteMarkdownUrl(new URL(path, ORIGIN))).toBeUndefined();
    });

    it("keeps the query string", () => {
        expect.assertions(1);

        expect(rewriteMarkdownUrl(new URL("/docs/limits.md?v=1", ORIGIN))?.href).toBe(`${ORIGIN}/llms.mdx/docs/limits?v=1`);
    });
});
