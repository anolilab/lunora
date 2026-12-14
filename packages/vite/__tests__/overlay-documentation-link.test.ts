import { resolveDocumentationUrl } from "@lunora/errors";
import type { HtmlTagDescriptor, ViteDevServer } from "vite";
import { describe, expect, it, vi } from "vitest";

import {
    OVERLAY_DOCS_EVENT,
    overlayDocumentationLinkPlugin,
    overlayDocumentationUrlFor,
    recordOverlayDocumentationUrl,
} from "../src/overlay-documentation-link";
import { lunoraSolutionFinder } from "../src/solution-finders";

describe("overlayDocumentationLinkPlugin", () => {
    it("is dev-only, so the client script never reaches a production bundle", () => {
        expect.assertions(1);

        expect(overlayDocumentationLinkPlugin(["error"]).apply).toBe("serve");
    });

    it("listens for the client's docs event on the dev server socket", () => {
        expect.assertions(1);

        const on = vi.fn<(event: string, listener: (payload: unknown) => void) => void>();
        const plugin = overlayDocumentationLinkPlugin(["error"]);

        (plugin.configureServer as (server: ViteDevServer) => void)({ ws: { on } } as unknown as ViteDevServer);

        expect(on).toHaveBeenCalledWith(OVERLAY_DOCS_EVENT, recordOverlayDocumentationUrl);
    });

    it("injects a client script that reports ahead of the overlay", () => {
        expect.assertions(4);

        const hook = overlayDocumentationLinkPlugin(["error", "warn"]).transformIndexHtml as { handler: () => HtmlTagDescriptor[]; order: string };
        const script = hook.handler()[0]?.children as string;

        expect(hook.order).toBe("post");
        expect(script).toContain(JSON.stringify(OVERLAY_DOCS_EVENT));
        expect(script).toContain('window.addEventListener("error", (event) => report(event.error), true);');
        expect(script).toContain('["error","warn"]');
    });
});

describe("recordOverlayDocumentationUrl", () => {
    it("resolves a catalog code to its reference section when the error has no docsUrl", () => {
        expect.assertions(2);

        const expected = resolveDocumentationUrl({ code: "NOT_UNIQUE" });

        recordOverlayDocumentationUrl({ code: "NOT_UNIQUE", message: "code only" });

        expect(expected).toBeDefined();
        expect(overlayDocumentationUrlFor("code only")).toBe(expected);
    });

    it("drops a link that is not http(s), since it is rendered as Markdown", () => {
        expect.assertions(1);

        recordOverlayDocumentationUrl({ docsUrl: "data:text/html,<b>x</b>", message: "data link" });

        expect(overlayDocumentationUrlFor("data link")).toBeUndefined();
    });
});

describe("lunoraSolutionFinder docs link", () => {
    it("shows the docs link of a Lunora error the client reported", async () => {
        expect.assertions(1);

        const message = "Only one document was expected";

        recordOverlayDocumentationUrl({ docsUrl: "https://lunora.sh/docs/errors#not_unique", message });

        const solution = await lunoraSolutionFinder.handle({ message, name: "LunoraError" }, { file: "", line: 0 });

        expect(solution?.body).toBe("**Docs:** <https://lunora.sh/docs/errors#not_unique>");
    });

    it("appends the docs link under a matched codegen solution", async () => {
        expect.assertions(2);

        const message = 'unique constraint violation on "todos"';

        recordOverlayDocumentationUrl({ docsUrl: "https://lunora.sh/docs/errors#conflict", message });

        const solution = await lunoraSolutionFinder.handle({ message, name: "LunoraError" }, { file: "", line: 0 });

        expect(solution?.header).toBeDefined();
        expect(solution?.body.endsWith("\n\n**Docs:** <https://lunora.sh/docs/errors#conflict>")).toBe(true);
    });
});
