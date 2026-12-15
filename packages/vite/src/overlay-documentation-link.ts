import { AsyncLocalStorage } from "node:async_hooks";

import { resolveDocumentationUrl } from "@lunora/errors";
import type { Plugin, ViteDevServer, WebSocketClient } from "vite";

/** The dev-only HMR event the injected client script sends for an error that carries a docs link. */
const OVERLAY_DOCS_EVENT = "lunora:overlay-docs";

/**
 * The event `@visulima/vite-overlay`'s client reports a browser error on. The package does not
 * export it; the integration test runs the installed overlay, so a rename fails there.
 */
const OVERLAY_ERROR_EVENT = "visulima:vite-overlay:error";

/** Bounds the records a page can send without a matching overlay report in between. */
const MAX_PENDING = 20;

interface ReportedError {
    message: string;
    name: string | undefined;
    stack: string | undefined;
}

interface DocumentedError extends ReportedError {
    url: string;
}

/**
 * Docs links the client sent and the overlay has not reported yet, per socket. The client sends
 * an error's record right before the overlay's own report of it on the same socket, and Vite
 * runs a socket's listeners in arrival order, so the overlay's next report takes these.
 */
const pendingByClient = new WeakMap<WebSocketClient, DocumentedError[]>();

/**
 * The docs link of the report the overlay is handling. Its finders run inside that report's
 * async chain and receive only `name`/`message`/`stack`, so this is how the link reaches them
 * without being matched to some other error that shares the message.
 */
const reportContext = new AsyncLocalStorage<DocumentedError | undefined>();

const optionalText = (value: unknown): string | undefined => (typeof value === "string" && value !== "" ? value : undefined);

/** Reads the fields both the client's record and the overlay's report carry for one error. */
const toReportedError = (payload: unknown): ReportedError | undefined => {
    if (payload === null || typeof payload !== "object") {
        return undefined;
    }

    const { message, name, stack } = payload as { message?: unknown; name?: unknown; stack?: unknown };

    return typeof message === "string" ? { message, name: optionalText(name), stack: optionalText(stack) } : undefined;
};

/** Only an http(s) link is rendered: the payload comes from the page and becomes Markdown. */
const toHttpUrl = (value: string): string | undefined => {
    try {
        const url = new URL(value);

        return url.protocol === "https:" || url.protocol === "http:" ? url.href : undefined;
    } catch {
        return undefined;
    }
};

const recordOverlayDocumentationUrl = (payload: unknown, client: WebSocketClient): void => {
    const reported = toReportedError(payload);

    if (reported === undefined) {
        return;
    }

    const { code, docsUrl } = payload as { code?: unknown; docsUrl?: unknown };
    // A rejected explicit link falls back to the code's reference page rather than hiding it.
    const explicit = typeof docsUrl === "string" ? toHttpUrl(docsUrl) : undefined;
    const url = explicit ?? resolveDocumentationUrl({ code: typeof code === "string" ? code : undefined });

    if (url === undefined) {
        return;
    }

    const pending = pendingByClient.get(client) ?? [];

    pending.push({ ...reported, url });
    pendingByClient.set(client, pending.slice(-MAX_PENDING));
};

/**
 * Consumes only a record this report matches. An earlier record can still await its own
 * report: the overlay reads an error's `cause` chain before sending it, so a getter there that
 * logs another error gets that inner report onto the socket first.
 */
const takeDocumentation = (client: WebSocketClient, payload: unknown): DocumentedError | undefined => {
    const pending = pendingByClient.get(client);
    const reported = toReportedError(payload);

    if (pending === undefined || reported === undefined) {
        return undefined;
    }

    const isMatch = (entry: DocumentedError): boolean => entry.message === reported.message && entry.name === reported.name && entry.stack === reported.stack;
    const matches = pending.filter((entry) => isMatch(entry));

    // Errors built at one call site can match the report alike; if their links differ, nothing says which one the overlay reported.
    if (matches.some((entry) => entry.url !== matches[0]?.url)) {
        pendingByClient.set(
            client,
            pending.filter((entry) => !isMatch(entry)),
        );

        return undefined;
    }

    // Identical records are interchangeable, so this report takes one and leaves the rest for theirs.
    pendingByClient.set(
        client,
        pending.filter((entry) => entry !== matches[0]),
    );

    return matches[0];
};

/**
 * The docs link for the error a finder was handed, if the overlay is handling a report that has
 * one. The message check keeps out any other error whose finders run in the same async chain.
 */
const overlayDocumentationUrlFor = (error: { message?: unknown }): string | undefined => {
    const documented = reportContext.getStore();

    return documented !== undefined && documented.message === error.message ? documented.url : undefined;
};

type OverlayErrorListener = (data: unknown, client: WebSocketClient) => unknown;

const inReportContext =
    (listener: OverlayErrorListener): OverlayErrorListener =>
    (data, client) =>
        reportContext.run(takeDocumentation(client, data), () => listener(data, client));

/**
 * Runs the overlay's handler for each browser error report inside that report's docs context.
 * The overlay registers the handler on `server.ws` while its `configureServer` runs, which is
 * synchronous, so `ws.on` is swapped for just that call.
 */
const withOverlayDocumentationContext = (overlay: Plugin): Plugin => {
    const hook = overlay.configureServer;

    if (hook === undefined) {
        return overlay;
    }

    const handler = typeof hook === "function" ? hook : hook.handler;

    const configureServer: typeof handler = function configureServer(this: ThisParameterType<typeof handler>, server: ViteDevServer) {
        const { ws } = server;
        const originalOn = Object.getOwnPropertyDescriptor(ws, "on");
        const on = ws.on.bind(ws) as (event: string, listener: OverlayErrorListener) => void;

        const wrappedOn = (event: string, listener: OverlayErrorListener): void => {
            on(event, event === OVERLAY_ERROR_EVENT ? inReportContext(listener) : listener);
        };

        ws.on = wrappedOn as typeof ws.on;

        try {
            return handler.call(this, server);
        } finally {
            if (originalOn === undefined) {
                delete (ws as Partial<typeof ws>).on;
            } else {
                Object.defineProperty(ws, "on", originalOn);
            }
        }
    };

    return { ...overlay, configureServer: typeof hook === "function" ? configureServer : { ...hook, handler: configureServer } };
};

/**
 * The browser half. It has to send right before the overlay's own report of the same error so
 * that report takes the link: Vite delivers one socket's messages in order, the window
 * listeners use the capture phase (which runs before the overlay's bubble-phase ones), and the
 * console wrappers are installed after the overlay's, so they run first. The overlay's tag also
 * precedes this one, so its manual API already exists when it is wrapped.
 */
const buildClientScript = (
    consoleMethods: ReadonlyArray<string>,
    base: string,
    mode: string,
): string => `import { createHotContext } from ${JSON.stringify(`${base}@vite/client`)};

const hot = createHotContext("/@lunora/overlay-docs");

// Never throws: any of these reads can hit a throwing getter, and a throw from a window listener
// would raise a second uncaught error while the overlay reports the first.
// A catalog code marks a Lunora failure only on an error Lunora raised, since other libraries reuse
// codes like NOT_FOUND: a LunoraError's cross-copy brand, or the client's server-verdict mark.
const isLunoraError = (error) => error[Symbol.for("@lunora/errors/LunoraError")] === true || error[Symbol.for("lunora.serverVerdict")] === true;

// A getter read below can log its own error, which re-enters through a console wrapper; without
// this mark each re-entry reads that getter again until the stack runs out.
const inspecting = new WeakSet();

const report = (error) => {
    try {
        // The overlay reports any other value as a generic error, which no record could match.
        if (!(error instanceof Error) || inspecting.has(error)) {
            return;
        }

        inspecting.add(error);

        try {
            if (typeof error.message !== "string") {
                return;
            }

            const { code, docsUrl } = error;
            const lunoraCode = typeof code === "string" && isLunoraError(error) ? code : undefined;
            const explicitUrl = typeof docsUrl === "string" ? docsUrl : undefined;

            if (lunoraCode !== undefined || explicitUrl !== undefined) {
                hot.send(${JSON.stringify(OVERLAY_DOCS_EVENT)}, {
                    code: lunoraCode,
                    docsUrl: explicitUrl,
                    message: error.message,
                    name: error.name,
                    stack: error.stack,
                });
            }
        } finally {
            inspecting.delete(error);
        }
    } catch {}
};

// The overlay's documented manual API calls its internal sender directly, past every hook above.
const overlayApi = window.__visulima_overlay__;

if (overlayApi !== undefined && typeof overlayApi.sendError === "function") {
    const sendError = overlayApi.sendError;

    overlayApi.sendError = function (...args) {
        report(args[0]);

        return sendError.apply(this, args);
    };
}

window.addEventListener("error", (event) => report(event.error), true);
window.addEventListener("unhandledrejection", (event) => report(event.reason), true);

const isErrorLike = (value) => typeof value === "object" && value !== null && "name" in value && "message" in value;

// The one argument the overlay's console wrapper reports, picked by its own rules: a replayed
// error in args[4], else args[0], else args[1], and only args[0] in production mode. Any other
// argument stays in the page, so it gets no record either.
const reportedArgument = (args) => {
    if (${JSON.stringify(mode)} === "production") {
        return args[0];
    }

    const replay =
        args.length > 3 &&
        typeof args[0] === "string" &&
        args[0].startsWith("%c%s%c") &&
        typeof args[1] === "string" &&
        typeof args[2] === "string" &&
        typeof args[3] === "string";

    if (replay && isErrorLike(args[4])) {
        return args[4];
    }

    return isErrorLike(args[0]) ? args[0] : args[1];
};

for (const method of ${JSON.stringify(consoleMethods)}) {
    const original = console[method];

    console[method] = (...args) => {
        try {
            report(reportedArgument(args));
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
    // The overlay picks a console call's error by mode, so the client script has to know it too.
    let mode = "development";

    return {
        apply: "serve",
        // The overlay reads the mode here, before a later config hook can change the resolved one.
        config(_config, environment) {
            mode = environment.mode || "development";
        },
        configResolved(config) {
            base = config.base;
        },
        configureServer(server: ViteDevServer) {
            server.ws.on(OVERLAY_DOCS_EVENT, recordOverlayDocumentationUrl);
        },
        name: "lunora:overlay-docs",
        transformIndexHtml: {
            handler: () => [{ attrs: { type: "module" }, children: buildClientScript(consoleMethods, base, mode), injectTo: "head", tag: "script" }],
            // After the overlay's own tag (it is `enforce: "pre"`), so these console wrappers wrap its.
            order: "post",
        },
    };
};

export {
    OVERLAY_DOCS_EVENT,
    OVERLAY_ERROR_EVENT,
    overlayDocumentationLinkPlugin,
    overlayDocumentationUrlFor,
    recordOverlayDocumentationUrl,
    withOverlayDocumentationContext,
};
