import { runInNewContext } from "node:vm";

import { resolveDocumentationUrl } from "@lunora/errors";
import type { HtmlTagDescriptor, ResolvedConfig, ViteDevServer } from "vite";
import { describe, expect, it, vi } from "vitest";

import {
    OVERLAY_DOCS_EVENT,
    overlayDocumentationLinkPlugin,
    overlayDocumentationUrlFor,
    recordOverlayDocumentationUrl,
} from "../src/overlay-documentation-link";
import type { Solution, SolutionFinder } from "../src/solution-finders";
import { lunoraSolutionFinder, lunoraSolutionFinders } from "../src/solution-finders";

const clientScript = (base?: string): string => {
    const plugin = overlayDocumentationLinkPlugin(["error"]);

    if (base !== undefined) {
        (plugin.configResolved as (config: ResolvedConfig) => void)({ base } as ResolvedConfig);
    }

    return (plugin.transformIndexHtml as { handler: () => HtmlTagDescriptor[] }).handler()[0]?.children as string;
};

/** The overlay's own selection: every finder by descending priority, first answer wins. */
const overlaySolution = async (finders: ReadonlyArray<SolutionFinder>, message: string): Promise<Solution | undefined> => {
    for (const finder of finders.toSorted((a, b) => b.priority - a.priority)) {
        // eslint-disable-next-line no-await-in-loop -- the overlay runs finders one at a time and stops at the first answer
        const solution = await finder.handle({ message, name: "LunoraError" }, { file: "", line: 0 });

        if (solution !== undefined) {
            return solution;
        }
    }

    return undefined;
};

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

    it("imports the HMR client under the configured base, since a post-order tag is not rewritten", () => {
        expect.assertions(2);

        expect(clientScript().split("\n")[0]).toBe('import { createHotContext } from "/@vite/client";');
        expect(clientScript("/app/").split("\n")[0]).toBe('import { createHotContext } from "/app/@vite/client";');
    });

    it("reports an error passed to the overlay's manual sendError API, keeping its call intact", () => {
        expect.assertions(4);

        const send = vi.fn<(event: string, payload: unknown) => void>();
        const original = vi.fn<(this: unknown, error: unknown, location: unknown) => unknown>(function sendError(this: unknown) {
            return this;
        });
        const overlayApi = { sendError: original };
        const body = clientScript().split("\n").slice(1).join("\n");

        // eslint-disable-next-line sonarjs/code-eval -- runs the generated client script, the one way to exercise it without a browser
        runInNewContext(body, {
            console: { error: () => undefined },
            createHotContext: () => {
                return { send };
            },
            window: { __visulima_overlay__: overlayApi, addEventListener: () => undefined },
        });

        const error = Object.assign(new Error("caught"), { docsUrl: "https://lunora.sh/docs/errors#x" });
        const location = { filename: "a.ts" };
        const returned = overlayApi.sendError(error, location);

        expect(send).toHaveBeenCalledWith(OVERLAY_DOCS_EVENT, { code: undefined, docsUrl: "https://lunora.sh/docs/errors#x", message: "caught" });
        expect(original).toHaveBeenCalledWith(error, location);
        expect(returned).toBe(overlayApi);
        expect(original).toHaveBeenCalledTimes(1);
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
    it("shows the docs link alone when no finder has a fix for the error", async () => {
        expect.assertions(1);

        const message = "Only one document was expected";

        recordOverlayDocumentationUrl({ docsUrl: "https://lunora.sh/docs/errors#not_unique", message });

        const solution = await overlaySolution(lunoraSolutionFinders, message);

        expect(solution?.body).toBe("**Docs:** <https://lunora.sh/docs/errors#not_unique>");
    });

    it("leaves a lower-priority finder's fix in place when Lunora has only a docs link", async () => {
        expect.assertions(1);

        const message = "Only one row was expected";
        const builtIn: SolutionFinder = { handle: () => Promise.resolve({ body: "use .first()" }), name: "built-in", priority: 20 };

        recordOverlayDocumentationUrl({ docsUrl: "https://lunora.sh/docs/errors#not_unique", message });

        const solution = await overlaySolution([...lunoraSolutionFinders, builtIn], message);

        expect(solution?.body).toBe("use .first()");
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
