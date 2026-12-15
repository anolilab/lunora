import { resolveDocumentationUrl } from "@lunora/errors";
import type { Plugin, ViteDevServer } from "vite";

/** The dev-only HMR event the injected client script sends for an error that carries a docs link. */
const OVERLAY_DOCS_EVENT = "lunora:overlay-docs";

/**
 * Enough for every error on screen at once; the oldest entry goes first so a long dev
 * session cannot grow the map without bound.
 */
const MAX_ENTRIES = 100;

/**
 * Docs links keyed by error message. `@visulima/vite-overlay` rebuilds a client error from
 * `name`/`message`/`stack` alone before its solution finders run, so a `LunoraError`'s
 * `code` and `docsUrl` never reach them; the message is the one field both sides still share.
 * Module scope because the overlay calls the exported finder, which has no plugin instance.
 */
const documentationUrls = new Map<string, string>();

/** Only an http(s) link is rendered: the payload comes from the page and becomes Markdown. */
const toHttpUrl = (value: string): string | undefined => {
    try {
        const url = new URL(value);

        return url.protocol === "https:" || url.protocol === "http:" ? url.href : undefined;
    } catch {
        return undefined;
    }
};

const recordOverlayDocumentationUrl = (payload: unknown): void => {
    if (payload === null || typeof payload !== "object") {
        return;
    }

    const { code, docsUrl, message } = payload as { code?: unknown; docsUrl?: unknown; message?: unknown };

    if (typeof message !== "string") {
        return;
    }

    const resolved = resolveDocumentationUrl({ code: typeof code === "string" ? code : undefined, docsUrl });
    const url = resolved === undefined ? undefined : toHttpUrl(resolved);

    if (url === undefined) {
        return;
    }

    documentationUrls.delete(message);
    documentationUrls.set(message, url);

    if (documentationUrls.size > MAX_ENTRIES) {
        const [oldest] = documentationUrls.keys();

        if (oldest !== undefined) {
            documentationUrls.delete(oldest);
        }
    }
};

const overlayDocumentationUrlFor = (message: string): string | undefined => documentationUrls.get(message);

/**
 * The browser half. It has to send before the overlay's own report of the same error so the
 * link is recorded by the time the finder runs: Vite delivers one socket's messages in order,
 * the window listeners use the capture phase (which runs before the overlay's bubble-phase
 * ones), and the console wrappers are installed after the overlay's, so they run first. The
 * overlay's tag also precedes this one, so its manual API already exists when it is wrapped.
 */
const buildClientScript = (
    consoleMethods: ReadonlyArray<string>,
    base: string,
): string => `import { createHotContext } from ${JSON.stringify(`${base}@vite/client`)};

const hot = createHotContext("/@lunora/overlay-docs");

const report = (error) => {
    if (error === null || typeof error !== "object" || typeof error.message !== "string") {
        return;
    }

    const code = typeof error.code === "string" ? error.code : undefined;
    const docsUrl = typeof error.docsUrl === "string" ? error.docsUrl : undefined;

    if (code !== undefined || docsUrl !== undefined) {
        hot.send(${JSON.stringify(OVERLAY_DOCS_EVENT)}, { code, docsUrl, message: error.message });
    }
};

// The overlay's documented manual API calls its internal sender directly, past every hook above.
const overlayApi = window.__visulima_overlay__;

if (overlayApi !== undefined && typeof overlayApi.sendError === "function") {
    const sendError = overlayApi.sendError;

    overlayApi.sendError = function (...args) {
        try {
            report(args[0]);
        } catch {}

        return sendError.apply(this, args);
    };
}

window.addEventListener("error", (event) => report(event.error), true);
window.addEventListener("unhandledrejection", (event) => report(event.reason), true);

for (const method of ${JSON.stringify(consoleMethods)}) {
    const original = console[method];

    console[method] = (...args) => {
        try {
            args.forEach(report);
        } catch {}

        return original.apply(console, args);
    };
}
`;

/**
 * Carries a Lunora error's docs link to the dev error overlay, which drops every field but
 * `name`/`message`/`stack`. Dev-only (`apply: "serve"`), and the client half is an
 * `index.html` tag, so nothing reaches a production bundle.
 */
const overlayDocumentationLinkPlugin = (consoleMethods: ReadonlyArray<string>): Plugin => {
    // A post-order tag skips Vite's HTML import rewriting, so the client URL must carry the base itself.
    let base = "/";

    return {
        apply: "serve",
        configResolved(config) {
            base = config.base;
        },
        configureServer(server: ViteDevServer) {
            server.ws.on(OVERLAY_DOCS_EVENT, recordOverlayDocumentationUrl);
        },
        name: "lunora:overlay-docs",
        transformIndexHtml: {
            handler: () => [{ attrs: { type: "module" }, children: buildClientScript(consoleMethods, base), injectTo: "head", tag: "script" }],
            // After the overlay's own tag (it is `enforce: "pre"`), so these console wrappers wrap its.
            order: "post",
        },
    };
};

export { OVERLAY_DOCS_EVENT, overlayDocumentationLinkPlugin, overlayDocumentationUrlFor, recordOverlayDocumentationUrl };
