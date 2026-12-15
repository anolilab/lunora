import { createContext, runInContext, runInNewContext } from "node:vm";

import { resolveDocumentationUrl } from "@lunora/errors";
import errorOverlayPlugin from "@visulima/vite-overlay";
import type { ConfigEnv, HtmlTagDescriptor, Plugin, ResolvedConfig, UserConfig, ViteDevServer, WebSocketClient } from "vite";
import { describe, expect, it, vi } from "vitest";

import { resolveOverlayOption } from "../src/index";
import {
    OVERLAY_DOCS_EVENT,
    OVERLAY_ERROR_EVENT,
    overlayDocumentationLinkPlugin,
    recordOverlayDocumentationUrl,
    withOverlayDocumentationContext,
} from "../src/overlay-documentation-link";
import type { Solution, SolutionFinder } from "../src/solution-finders";
import { lunoraSolutionFinder, lunoraSolutionFinders } from "../src/solution-finders";

const clientScript = (base?: string, mode = "development", resolvedMode = mode): string => {
    const plugin = overlayDocumentationLinkPlugin(["error"]);

    (plugin.config as (config: UserConfig, environment: ConfigEnv) => void)({}, { command: "serve", mode });
    (plugin.configResolved as (config: ResolvedConfig) => void)({ base: base ?? "/", mode: resolvedMode } as ResolvedConfig);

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

type Listener = (data: unknown, client: WebSocketClient) => unknown;

interface Reported {
    message: string;
    name?: string;
    stack?: string;
}

/**
 * A dev server socket plus a stand-in for the overlay: its handler for a browser report runs
 * the finders only once `release` is called, the way the real one awaits source-map work first,
 * so several reports can be in flight at once.
 */
const createOverlayHarness = (finders: ReadonlyArray<SolutionFinder> = lunoraSolutionFinders) => {
    const listeners = new Map<string, Listener[]>();
    const on = (event: string, listener: Listener): void => {
        listeners.set(event, [...(listeners.get(event) ?? []), listener]);
    };
    const ws = { on };
    const server = { ws } as unknown as ViteDevServer;
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
        release = resolve;
    });
    const solutions: Promise<Solution | undefined>[] = [];
    const overlay: Plugin = {
        configureServer(devServer) {
            devServer.ws.on(OVERLAY_ERROR_EVENT, (data: unknown) => {
                solutions.push(released.then(() => overlaySolution(finders, (data as Reported).message)));
            });
        },
        name: "fake-overlay",
    };

    (withOverlayDocumentationContext(overlay).configureServer as (server: ViteDevServer) => void)(server);
    (overlayDocumentationLinkPlugin(["error"]).configureServer as (server: ViteDevServer) => void)(server);

    const emit = (event: string, data: unknown, client: WebSocketClient): void => {
        for (const listener of listeners.get(event) ?? []) {
            listener(data, client);
        }
    };
    const newClient = (): WebSocketClient => ({ send: () => undefined }) as unknown as WebSocketClient;

    return {
        newClient,
        /** What the page sends for one thrown error: Lunora's record (if it has a link), then the overlay's report. */
        throwError: (client: WebSocketClient, error: Reported, documentation?: { code?: string; docsUrl?: string }): void => {
            if (documentation !== undefined) {
                emit(OVERLAY_DOCS_EVENT, { ...documentation, ...error }, client);
            }

            emit(OVERLAY_ERROR_EVENT, { ...error }, client);
        },
        emit,
        settle: async (): Promise<(Solution | undefined)[]> => {
            release();

            return Promise.all(solutions);
        },
        ws,
    };
};

const SHARED = { message: "Only one document was expected", name: "LunoraError" };

describe("overlayDocumentationLinkPlugin", () => {
    it("is dev-only, so the client script never reaches a production bundle", () => {
        expect.assertions(1);

        expect(overlayDocumentationLinkPlugin(["error"]).apply).toBe("serve");
    });

    it("listens for the client's docs event on the dev server socket", () => {
        expect.assertions(1);

        const on = vi.fn<(event: string, listener: (payload: unknown, client: WebSocketClient) => void) => void>();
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
        expect.assertions(5);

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
            Error,
            window: { __visulima_overlay__: overlayApi, addEventListener: () => undefined },
        });

        const error = Object.assign(new Error("caught"), { docsUrl: "https://lunora.sh/docs/errors#x" });
        const location = { filename: "a.ts" };
        const returned = overlayApi.sendError(error, location);

        expect(send).toHaveBeenCalledWith(OVERLAY_DOCS_EVENT, {
            code: undefined,
            docsUrl: "https://lunora.sh/docs/errors#x",
            message: "caught",
            name: "Error",
            stack: error.stack,
        });
        expect(original).toHaveBeenCalledWith(error, location);
        // The overlay's report takes the link, so the record has to reach the socket first.
        expect(send).toHaveBeenCalledBefore(original);
        expect(returned).toBe(overlayApi);
        expect(original).toHaveBeenCalledTimes(1);
    });

    it("keeps a throwing getter on a thrown error or rejection reason inside its window listener", () => {
        expect.assertions(5);

        const send = vi.fn<(event: string, payload: unknown) => void>();
        const listeners = new Map<string, (event: unknown) => void>();
        const body = clientScript().split("\n").slice(1).join("\n");

        // eslint-disable-next-line sonarjs/code-eval -- runs the generated client script, the one way to exercise it without a browser
        runInNewContext(body, {
            console: { error: () => undefined },
            createHotContext: () => {
                return { send };
            },
            Error,
            window: {
                addEventListener: (type: string, listener: (event: unknown) => void) => {
                    listeners.set(type, listener);
                },
            },
        });

        const docsUrl = vi.fn<() => string>(() => {
            throw new Error("getter");
        });
        const hostile = Object.defineProperty(new Error("boom"), "docsUrl", { get: docsUrl });

        const listener = (type: string): ((event: unknown) => void) => {
            const registered = listeners.get(type);

            if (registered === undefined) {
                throw new Error(`no ${type} listener registered`);
            }

            return registered;
        };
        const onError = listener("error");
        const onRejection = listener("unhandledrejection");

        expect(() => {
            onError({ error: hostile });
        }).not.toThrow();
        expect(docsUrl).toHaveBeenCalledTimes(1);
        expect(() => {
            onRejection({ reason: hostile });
        }).not.toThrow();
        expect(docsUrl).toHaveBeenCalledTimes(2);
        expect(send).not.toHaveBeenCalled();
    });

    it("sends nothing for a rejection reason that is not an Error, which the overlay reports as a generic one", () => {
        expect.assertions(2);

        const send = vi.fn<(event: string, payload: unknown) => void>();
        const listeners = new Map<string, (event: unknown) => void>();

        // eslint-disable-next-line sonarjs/code-eval -- runs the generated client script, the one way to exercise it without a browser
        runInNewContext(clientScript().split("\n").slice(1).join("\n"), {
            console: { error: () => undefined },
            createHotContext: () => {
                return { send };
            },
            Error,
            window: {
                addEventListener: (type: string, listener: (event: unknown) => void) => {
                    listeners.set(type, listener);
                },
            },
        });

        listeners.get("unhandledrejection")?.({ reason: { docsUrl: "https://lunora.sh/docs/errors#x", message: "rejected", name: "Error" } });
        listeners.get("unhandledrejection")?.({ reason: Object.assign(new Error("rejected"), { docsUrl: "https://lunora.sh/docs/errors#x" }) });

        expect(send).toHaveBeenCalledTimes(1);
        expect(send).toHaveBeenCalledWith(OVERLAY_DOCS_EVENT, expect.objectContaining({ message: "rejected", stack: expect.any(String) }));
    });
});

describe("overlay docs client script", () => {
    const runClient = (mode?: string, resolvedMode?: string) => {
        const send = vi.fn<(event: string, payload: unknown) => void>();
        const original = vi.fn<(...args: unknown[]) => undefined>();
        const consoleStub = { error: original };

        // eslint-disable-next-line sonarjs/code-eval -- runs the generated client script, the one way to exercise it without a browser
        runInNewContext(clientScript(undefined, mode, resolvedMode).split("\n").slice(1).join("\n"), {
            console: consoleStub,
            createHotContext: () => {
                return { send };
            },
            Error,
            window: { addEventListener: () => undefined },
        });

        return { consoleStub, original, send };
    };

    it("sends a logged error's docs record before the overlay's console wrapper sees it", () => {
        expect.assertions(3);

        const { consoleStub, original, send } = runClient();
        const error = Object.assign(new Error("caught"), { docsUrl: "https://lunora.sh/docs/errors#x" });

        consoleStub.error(error);

        expect(send).toHaveBeenCalledWith(OVERLAY_DOCS_EVENT, expect.objectContaining({ docsUrl: "https://lunora.sh/docs/errors#x" }));
        expect(original).toHaveBeenCalledWith(error);
        // The overlay's report takes the link, so the record has to reach the socket first.
        expect(send).toHaveBeenCalledBefore(original);
    });

    it("reads a docsUrl getter once when it logs its own error through the wrapped console", () => {
        expect.assertions(3);

        const { consoleStub, original, send } = runClient();
        const error = new Error("caught");
        const getter = vi.fn<() => string>(() => {
            consoleStub.error(error);

            return "https://lunora.sh/docs/errors#x";
        });

        Object.defineProperty(error, "docsUrl", { get: getter });

        consoleStub.error(error);

        expect(getter).toHaveBeenCalledTimes(1);
        expect(send).toHaveBeenCalledTimes(1);
        expect(original).toHaveBeenCalledTimes(2);
    });

    it("keeps the reported error's link when the same console call logs many more documented errors", async () => {
        expect.assertions(1);

        const { consoleStub, send } = runClient();
        const harness = createOverlayHarness();
        const client = harness.newClient();
        const documented = (index: number): Error =>
            Object.assign(new Error(`failure ${String(index)}`), { docsUrl: `https://lunora.sh/docs/errors#e${String(index)}` });
        const reported = documented(0);

        consoleStub.error(reported, ...Array.from({ length: 30 }, (_, index) => documented(index + 1)));

        for (const [event, payload] of send.mock.calls) {
            harness.emit(event, payload, client);
        }

        harness.emit(OVERLAY_ERROR_EVENT, { message: reported.message, name: reported.name, stack: reported.stack }, client);

        const [solution] = await harness.settle();

        expect(solution?.body).toBe("**Docs:** <https://lunora.sh/docs/errors#e0>");
    });

    const documented = (name: string): Error => Object.assign(new Error(name), { docsUrl: `https://lunora.sh/docs/errors#${name}` });
    const REPLAY = ["%c%s%c failed", "color: red", " Server ", ""];

    it.each([
        ["the first argument", [documented("a")], "a"],
        ["the second argument after a message", ["Request failed", documented("a")], "a"],
        ["only the first of two errors", [documented("a"), documented("b")], "a"],
        ["a replayed error in the fifth argument", [...REPLAY, documented("a")], "a"],
        ["nothing for an error in the third argument", ["Request failed: %s", 404, documented("a")], undefined],
        ["nothing for an error in the fourth argument", ["a", "b", "c", documented("a")], undefined],
        ["nothing for an error after an error-like first argument", [{ message: "m", name: "n" }, documented("a")], undefined],
        ["nothing for a fifth argument without the replay prefix", ["a", "b", "c", "d", documented("a")], undefined],
    ])("records %s, as the overlay reports it", (_label, args, reported) => {
        expect.assertions(1);

        const { consoleStub, send } = runClient();

        consoleStub.error(...args);

        expect(send.mock.calls.map(([, payload]) => (payload as { message: string }).message)).toStrictEqual(reported === undefined ? [] : [reported]);
    });

    it("records only a first-argument error in production mode, as the overlay does", () => {
        expect.assertions(1);

        const { consoleStub, send } = runClient("production");

        consoleStub.error("Request failed", documented("a"));
        consoleStub.error(...REPLAY, documented("b"));
        consoleStub.error(documented("c"));

        expect(send.mock.calls.map(([, payload]) => (payload as { message: string }).message)).toStrictEqual(["c"]);
    });

    it("picks the argument by the config-time mode the overlay reads, not a later override", () => {
        expect.assertions(1);

        const { consoleStub, send } = runClient("production", "development");

        consoleStub.error("Request failed", documented("a"));
        consoleStub.error(documented("c"));

        expect(send.mock.calls.map(([, payload]) => (payload as { message: string }).message)).toStrictEqual(["c"]);
    });

    it("forwards no catalog code from an error Lunora did not raise", () => {
        expect.assertions(1);

        const { consoleStub, send } = runClient();

        consoleStub.error(Object.assign(new Error("Not Found"), { code: "NOT_FOUND" }));

        expect(send).not.toHaveBeenCalled();
    });

    it.each([
        ["a branded LunoraError", "@lunora/errors/LunoraError"],
        ["a server verdict", "lunora.serverVerdict"],
    ])("forwards the catalog code of %s", (_label, brand) => {
        expect.assertions(2);

        const { consoleStub, send } = runClient();

        consoleStub.error(Object.defineProperty(Object.assign(new Error("Not Found"), { code: "NOT_FOUND" }), Symbol.for(brand), { value: true }));

        expect(send).toHaveBeenCalledTimes(1);
        expect(send).toHaveBeenCalledWith(OVERLAY_DOCS_EVENT, expect.objectContaining({ code: "NOT_FOUND" }));
    });
});

describe("recordOverlayDocumentationUrl", () => {
    it("resolves a catalog code to its reference section when the error has no docsUrl", async () => {
        expect.assertions(2);

        const expected = resolveDocumentationUrl({ code: "NOT_UNIQUE" });
        const harness = createOverlayHarness();

        harness.throwError(harness.newClient(), SHARED, { code: "NOT_UNIQUE" });

        const [solution] = await harness.settle();

        expect(expected).toBeDefined();
        expect(solution?.body).toBe(`**Docs:** <${String(expected)}>`);
    });

    it("drops a link that is not http(s), since it is rendered as Markdown", async () => {
        expect.assertions(1);

        const harness = createOverlayHarness();

        harness.throwError(harness.newClient(), SHARED, { docsUrl: "data:text/html,<b>x</b>" });

        await expect(harness.settle()).resolves.toStrictEqual([undefined]);
    });

    it("falls back to the catalog code's reference section when the explicit link is rejected", async () => {
        expect.assertions(1);

        const harness = createOverlayHarness();

        harness.throwError(harness.newClient(), SHARED, { code: "NOT_UNIQUE", docsUrl: "data:text/html,<b>x</b>" });

        const [solution] = await harness.settle();

        expect(solution?.body).toBe(`**Docs:** <${String(resolveDocumentationUrl({ code: "NOT_UNIQUE" }))}>`);
    });
});

describe("withOverlayDocumentationContext", () => {
    it("gives each of two in-flight errors that share a message its own link", async () => {
        expect.assertions(1);

        const harness = createOverlayHarness();
        const client = harness.newClient();

        harness.throwError(client, { ...SHARED, stack: "at a.ts:1" }, { docsUrl: "https://lunora.sh/docs/errors#a" });
        harness.throwError(client, { ...SHARED, stack: "at b.ts:2" }, { docsUrl: "https://lunora.sh/docs/errors#b" });

        const solutions = await harness.settle();

        expect(solutions.map((solution) => solution?.body)).toStrictEqual([
            "**Docs:** <https://lunora.sh/docs/errors#a>",
            "**Docs:** <https://lunora.sh/docs/errors#b>",
        ]);
    });

    it("keeps one page's link off another page's error with the same message", async () => {
        expect.assertions(1);

        const harness = createOverlayHarness();
        const first = harness.newClient();
        const second = harness.newClient();

        harness.emit(OVERLAY_DOCS_EVENT, { ...SHARED, docsUrl: "https://lunora.sh/docs/errors#a" }, first);
        harness.throwError(second, SHARED, { docsUrl: "https://lunora.sh/docs/errors#b" });
        harness.emit(OVERLAY_ERROR_EVENT, SHARED, first);

        const solutions = await harness.settle();

        expect(solutions.map((solution) => solution?.body)).toStrictEqual([
            "**Docs:** <https://lunora.sh/docs/errors#b>",
            "**Docs:** <https://lunora.sh/docs/errors#a>",
        ]);
    });

    it("shows no link for an error without one, even after another error with its message had one", async () => {
        expect.assertions(1);

        const harness = createOverlayHarness();
        const client = harness.newClient();

        harness.throwError(client, SHARED, { docsUrl: "https://lunora.sh/docs/errors#a" });
        harness.throwError(client, SHARED);

        const solutions = await harness.settle();

        expect(solutions.map((solution) => solution?.body)).toStrictEqual(["**Docs:** <https://lunora.sh/docs/errors#a>", undefined]);
    });

    it("matches the reported error when one console call recorded several", async () => {
        expect.assertions(1);

        const harness = createOverlayHarness();
        const client = harness.newClient();
        const reported = { ...SHARED, stack: "at a.ts:1" };

        harness.emit(OVERLAY_DOCS_EVENT, { ...reported, docsUrl: "https://lunora.sh/docs/errors#a" }, client);
        harness.emit(OVERLAY_DOCS_EVENT, { ...SHARED, docsUrl: "https://lunora.sh/docs/errors#b", stack: "at b.ts:2" }, client);
        harness.emit(OVERLAY_ERROR_EVENT, reported, client);

        const solutions = await harness.settle();

        expect(solutions.map((solution) => solution?.body)).toStrictEqual(["**Docs:** <https://lunora.sh/docs/errors#a>"]);
    });

    it("keeps an outer error's link when its cause getter logs another error that is reported first", async () => {
        expect.assertions(1);

        const harness = createOverlayHarness();
        const client = harness.newClient();
        const outer = { ...SHARED, stack: "at outer.ts:1" };
        const inner = { message: "Not Found", name: "LunoraError", stack: "at inner.ts:2" };

        harness.emit(OVERLAY_DOCS_EVENT, { ...outer, docsUrl: "https://lunora.sh/docs/errors#outer" }, client);
        harness.emit(OVERLAY_DOCS_EVENT, { ...inner, docsUrl: "https://lunora.sh/docs/errors#inner" }, client);
        harness.emit(OVERLAY_ERROR_EVENT, inner, client);
        harness.emit(OVERLAY_ERROR_EVENT, outer, client);

        const solutions = await harness.settle();

        expect(solutions.map((solution) => solution?.body)).toStrictEqual([
            "**Docs:** <https://lunora.sh/docs/errors#inner>",
            "**Docs:** <https://lunora.sh/docs/errors#outer>",
        ]);
    });

    it("links each of two reports whose identical records agree on the link", async () => {
        expect.assertions(1);

        const harness = createOverlayHarness();
        const client = harness.newClient();
        const reported = { ...SHARED, stack: "at a.ts:1" };

        harness.emit(OVERLAY_DOCS_EVENT, { ...reported, docsUrl: "https://lunora.sh/docs/errors#a" }, client);
        harness.emit(OVERLAY_DOCS_EVENT, { ...reported, docsUrl: "https://lunora.sh/docs/errors#a" }, client);
        harness.emit(OVERLAY_ERROR_EVENT, reported, client);
        harness.emit(OVERLAY_ERROR_EVENT, reported, client);

        const solutions = await harness.settle();

        expect(solutions.map((solution) => solution?.body)).toStrictEqual([
            "**Docs:** <https://lunora.sh/docs/errors#a>",
            "**Docs:** <https://lunora.sh/docs/errors#a>",
        ]);
    });

    it("shows no link when records the report matches alike disagree on it", async () => {
        expect.assertions(1);

        const harness = createOverlayHarness();
        const client = harness.newClient();
        const reported = { ...SHARED, stack: "at a.ts:1" };

        harness.emit(OVERLAY_DOCS_EVENT, { ...reported, docsUrl: "https://lunora.sh/docs/errors#a" }, client);
        harness.emit(OVERLAY_DOCS_EVENT, { ...reported, docsUrl: "https://lunora.sh/docs/errors#b" }, client);
        harness.emit(OVERLAY_ERROR_EVENT, reported, client);

        await expect(harness.settle()).resolves.toStrictEqual([undefined]);
    });

    it("hands back the socket's own on() once the overlay is configured", () => {
        expect.assertions(1);

        const harness = createOverlayHarness();

        expect(Object.hasOwn(harness.ws, "on") && harness.ws.on.name).toBe("on");
    });

    it("carries the link into the installed overlay's own finder run", async () => {
        expect.assertions(1);

        const listeners = new Map<string, Listener>();
        const sent = Promise.withResolvers<{ err?: unknown; solution?: Solution }>();
        const client = { send: sent.resolve } as unknown as WebSocketClient;
        const server = {
            config: { logger: { error: () => undefined, info: () => undefined }, root: "/project" },
            moduleGraph: { idToModuleMap: new Map() },
            transformRequest: () => Promise.resolve(null),
            ws: {
                on: (event: string, listener: Listener) => {
                    listeners.set(event, listener);
                },
                send: () => undefined,
            },
        } as unknown as ViteDevServer;
        const overlay = errorOverlayPlugin({ interceptUnhandledRejection: false, solutionFinders: [...lunoraSolutionFinders] });

        (withOverlayDocumentationContext(overlay).configureServer as (server: ViteDevServer) => void)(server);
        (overlayDocumentationLinkPlugin(["error"]).configureServer as (server: ViteDevServer) => void)(server);

        const error = { message: "Only one document was expected", name: "LunoraError", stack: "LunoraError: Only one document was expected" };

        listeners.get(OVERLAY_DOCS_EVENT)?.({ ...error, docsUrl: "https://lunora.sh/docs/errors#not_unique" }, client);
        listeners.get(OVERLAY_ERROR_EVENT)?.(error, client);

        const payload = await sent.promise;

        expect(payload.solution?.body).toContain("https://lunora.sh/docs/errors#not_unique");
    });

    it("links an error reported through the overlay's browser API, running both real client scripts", async () => {
        expect.assertions(1);

        const listeners = new Map<string, Listener>();
        const sent = Promise.withResolvers<{ solution?: Solution }>();
        const client = { send: sent.resolve } as unknown as WebSocketClient;
        const server = {
            config: { logger: { error: () => undefined, info: () => undefined }, root: "/project", server: { port: 5173 } },
            moduleGraph: { idToModuleMap: new Map() },
            transformRequest: () => Promise.resolve(null),
            ws: {
                on: (event: string, listener: Listener) => {
                    listeners.set(event, listener);
                },
                send: () => undefined,
            },
        } as unknown as ViteDevServer;
        const overlay = errorOverlayPlugin({ interceptUnhandledRejection: false, solutionFinders: [...lunoraSolutionFinders] });

        (withOverlayDocumentationContext(overlay).configureServer as (server: ViteDevServer) => void)(server);
        (overlayDocumentationLinkPlugin(["error"]).configureServer as (server: ViteDevServer) => void)(server);

        const { tags } = await (overlay.transformIndexHtml as (html: string, context: unknown) => Promise<{ tags: HtmlTagDescriptor[] }>)("", {
            filename: "/project/index.html",
            path: "/",
        });
        // Both scripts share one page, each in its own module scope, and the HMR channel delivers each
        // send to the dev server socket in order.
        const hot = { on: () => undefined, send: (event: string, payload: unknown) => listeners.get(event)?.(payload, client) };
        const window: { __visulima_overlay__?: { sendError: (error: Error) => unknown } } = {};
        const page = createContext({
            console: { error: () => undefined, warn: () => undefined },
            createHotContext: () => hot,
            Error,
            window: Object.assign(window, { addEventListener: () => undefined }),
        });

        for (const script of [...tags.map((tag) => (typeof tag.children === "string" ? tag.children : "")), clientScript()]) {
            // eslint-disable-next-line sonarjs/code-eval -- runs the installed overlay's and Lunora's injected scripts, the one way to exercise them without a browser
            runInContext(`(() => {${script.replace(/^import \{ createHotContext \} from .+$/mu, "")}\n})();`, page);
        }

        // eslint-disable-next-line no-underscore-dangle -- the overlay's documented manual API global
        await window.__visulima_overlay__?.sendError(
            Object.assign(new Error("Only one document was expected"), { docsUrl: "https://lunora.sh/docs/errors#not_unique" }),
        );

        const { solution } = await sent.promise;

        expect(solution?.body).toContain('<a href="https://lunora.sh/docs/errors#not_unique">');
    });

    it.each([
        ["a fence it leaves open", "Run:\n\n```sh\npnpm lunora dev"],
        ["a fence it opens after carriage returns", "Run:\r\r```sh\rpnpm lunora dev"],
        ["a fence whose apparent closer ends in a nonbreaking space", "```sh\npnpm lunora dev\n```\u00A0\n```"],
        ["a fence that opens on a list item's bullet", "- ```sh\n  pnpm lunora dev\n  ```"],
        ["a fence left open inside a list item", "- Run:\n\n  ```sh\n  pnpm lunora dev"],
    ])("renders the link outside the code block of a user's fix with %s", async (_label, fix) => {
        expect.assertions(3);

        const listeners = new Map<string, Listener>();
        const sent = Promise.withResolvers<{ solution?: Solution }>();
        const client = { send: sent.resolve } as unknown as WebSocketClient;
        const server = {
            config: { logger: { error: () => undefined, info: () => undefined }, root: "/project" },
            moduleGraph: { idToModuleMap: new Map() },
            transformRequest: () => Promise.resolve(null),
            ws: {
                on: (event: string, listener: Listener) => {
                    listeners.set(event, listener);
                },
                send: () => undefined,
            },
        } as unknown as ViteDevServer;
        const custom: SolutionFinder = { handle: () => Promise.resolve({ body: fix }), name: "custom", priority: 200 };
        const resolved = resolveOverlayOption({ solutionFinders: [custom] });
        const overlay = errorOverlayPlugin({
            interceptUnhandledRejection: false,
            solutionFinders: resolved === false ? [] : [...(resolved.solutionFinders ?? [])],
        });

        (withOverlayDocumentationContext(overlay).configureServer as (server: ViteDevServer) => void)(server);
        (overlayDocumentationLinkPlugin(["error"]).configureServer as (server: ViteDevServer) => void)(server);

        listeners.get(OVERLAY_DOCS_EVENT)?.({ ...SHARED, docsUrl: "https://lunora.sh/docs/errors#not_unique" }, client);
        listeners.get(OVERLAY_ERROR_EVENT)?.(SHARED, client);

        const { solution } = await sent.promise;
        const body = solution?.body ?? "";
        const anchor = body.indexOf('<a href="https://lunora.sh/docs/errors#not_unique">');
        const before = body.slice(0, Math.max(anchor, 0));

        expect(anchor).toBeGreaterThanOrEqual(0);
        // Every code block opened before the link is closed before it, so the link is not code.
        expect(before.split("<pre")).toHaveLength(before.split("</pre>").length);
        expect(body).toMatch(/<pre[^>]*>(?:(?!<\/pre>)[\s\S])*pnpm lunora dev/u);
    });
});

describe("lunoraSolutionFinder docs link", () => {
    it("shows the docs link alone when no finder has a fix for the error", async () => {
        expect.assertions(1);

        const harness = createOverlayHarness();

        harness.throwError(harness.newClient(), SHARED, { docsUrl: "https://lunora.sh/docs/errors#not_unique" });

        const [solution] = await harness.settle();

        expect(solution?.body).toBe("**Docs:** <https://lunora.sh/docs/errors#not_unique>");
    });

    it("leaves a lower-priority finder's fix in place when Lunora has only a docs link", async () => {
        expect.assertions(1);

        const builtIn: SolutionFinder = { handle: () => Promise.resolve({ body: "use .first()" }), name: "built-in", priority: 20 };
        const harness = createOverlayHarness([...lunoraSolutionFinders, builtIn]);

        harness.throwError(harness.newClient(), SHARED, { docsUrl: "https://lunora.sh/docs/errors#not_unique" });

        const [solution] = await harness.settle();

        expect(solution?.body).toBe("use .first()");
    });

    it("puts the docs link above the fix of a user's finder that outranks Lunora's", async () => {
        expect.assertions(1);

        const custom: SolutionFinder = { handle: () => Promise.resolve({ body: "use .first()" }), name: "custom", priority: 200 };
        const resolved = resolveOverlayOption({ solutionFinders: [custom] });
        const harness = createOverlayHarness(resolved === false ? [] : resolved.solutionFinders);

        harness.throwError(harness.newClient(), SHARED, { docsUrl: "https://lunora.sh/docs/errors#not_unique" });

        const [solution] = await harness.settle();

        expect(solution?.body).toBe("**Docs:** <https://lunora.sh/docs/errors#not_unique>\n\nuse .first()");
    });

    it("shows one docs line on a user's fix when the resolved options are resolved again", async () => {
        expect.assertions(1);

        const custom: SolutionFinder = { handle: () => Promise.resolve({ body: "use .first()" }), name: "custom", priority: 200 };
        const once = resolveOverlayOption({ solutionFinders: [custom] });
        const twice = resolveOverlayOption(once);
        const harness = createOverlayHarness(twice === false ? [] : twice.solutionFinders);

        harness.throwError(harness.newClient(), SHARED, { docsUrl: "https://lunora.sh/docs/errors#not_unique" });

        const [solution] = await harness.settle();

        expect(solution?.body).toBe("**Docs:** <https://lunora.sh/docs/errors#not_unique>\n\nuse .first()");
    });

    it("shows one docs line when the user's finders include Lunora's own", async () => {
        expect.assertions(2);

        const resolved = resolveOverlayOption({ solutionFinders: [...lunoraSolutionFinders] });
        const finders = resolved === false ? [] : (resolved.solutionFinders ?? []);
        const harness = createOverlayHarness(finders);

        harness.throwError(harness.newClient(), { message: "no fix for this one", name: "LunoraError" }, { docsUrl: "https://lunora.sh/docs/errors#x" });

        const [solution] = await harness.settle();

        expect(solution?.body).toBe("**Docs:** <https://lunora.sh/docs/errors#x>");
        expect(finders).toHaveLength(lunoraSolutionFinders.length);
    });

    it("keeps the docs link on the fix of a user's finder that rewrites the error's message", async () => {
        expect.assertions(1);

        const custom: SolutionFinder = {
            handle: (error: { message: string }) => {
                Object.assign(error, { message: "normalized" });

                return Promise.resolve({ body: "use .first()" });
            },
            name: "custom",
            priority: 200,
        };
        const resolved = resolveOverlayOption({ solutionFinders: [custom] });
        const harness = createOverlayHarness(resolved === false ? [] : resolved.solutionFinders);

        harness.throwError(harness.newClient(), SHARED, { docsUrl: "https://lunora.sh/docs/errors#not_unique" });

        const [solution] = await harness.settle();

        expect(solution?.body).toBe("**Docs:** <https://lunora.sh/docs/errors#not_unique>\n\nuse .first()");
    });

    it("leaves a user's lowest-priority fix in place of a docs-only answer", async () => {
        expect.assertions(2);

        for (const priority of [Number.MIN_SAFE_INTEGER, Number.NEGATIVE_INFINITY]) {
            const custom: SolutionFinder = { handle: () => Promise.resolve({ body: "use .first()" }), name: "custom", priority };
            const resolved = resolveOverlayOption({ solutionFinders: [custom] });
            const harness = createOverlayHarness(resolved === false ? [] : resolved.solutionFinders);

            harness.throwError(harness.newClient(), SHARED, { docsUrl: "https://lunora.sh/docs/errors#not_unique" });

            // eslint-disable-next-line no-await-in-loop -- each priority gets its own harness, settled before the next
            const [solution] = await harness.settle();

            expect(solution?.body).toBe("**Docs:** <https://lunora.sh/docs/errors#not_unique>\n\nuse .first()");
        }
    });

    it("keeps a class-based user finder's prototype priority, so it still outranks Lunora's fix", async () => {
        expect.assertions(2);

        class CustomFinder {
            readonly #fix = "custom fix";

            readonly #label = "custom";

            readonly #rank = 200;

            public get name(): string {
                return this.#label;
            }

            public get priority(): number {
                return this.#rank;
            }

            public handle(): Promise<Solution> {
                return Promise.resolve({ body: this.#fix });
            }
        }

        const resolved = resolveOverlayOption({ solutionFinders: [new CustomFinder()] });
        const finders = resolved === false ? [] : (resolved.solutionFinders ?? []);
        const harness = createOverlayHarness(finders);

        harness.throwError(harness.newClient(), { message: 'unique constraint violation on "todos"', name: "LunoraError" });

        const [solution] = await harness.settle();

        expect(finders.at(-2)).toMatchObject({ name: "custom", priority: 200 });
        expect(solution?.body).toBe("custom fix");
    });

    it("keeps a class-based solution's prototype header when it adds the docs link", async () => {
        expect.assertions(2);

        class CustomSolution {
            public readonly body = "use .first()";

            readonly #heading = "Custom";

            public get header(): string {
                return this.#heading;
            }
        }

        const custom: SolutionFinder = { handle: () => Promise.resolve(new CustomSolution()), name: "custom", priority: 200 };
        const resolved = resolveOverlayOption({ solutionFinders: [custom] });
        const harness = createOverlayHarness(resolved === false ? [] : resolved.solutionFinders);

        harness.throwError(harness.newClient(), SHARED, { docsUrl: "https://lunora.sh/docs/errors#not_unique" });

        const [solution] = await harness.settle();

        expect(solution?.header).toBe("Custom");
        expect(solution?.body).toBe("**Docs:** <https://lunora.sh/docs/errors#not_unique>\n\nuse .first()");
    });

    it("puts the docs link above a matched codegen solution", async () => {
        expect.assertions(2);

        const harness = createOverlayHarness([lunoraSolutionFinder]);

        harness.throwError(
            harness.newClient(),
            { message: 'unique constraint violation on "todos"', name: "LunoraError" },
            {
                docsUrl: "https://lunora.sh/docs/errors#conflict",
            },
        );

        const [solution] = await harness.settle();

        expect(solution?.header).toBeDefined();
        expect(solution?.body.startsWith("**Docs:** <https://lunora.sh/docs/errors#conflict>\n\n")).toBe(true);
    });
});
