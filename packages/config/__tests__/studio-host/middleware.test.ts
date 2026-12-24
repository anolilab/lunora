import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";

import { runCodegen } from "@lunora/codegen";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createStudioMiddleware, isNonLoopbackHost, requestPathname, STUDIO_PATH, studioMountPath } from "../../src/studio-host/middleware";

/**
 * The prebuilt `@lunora/studio` bundle, stood in so the asset routes are tested
 * against a known bundle rather than whatever the workspace last built.
 */
const assets = vi.hoisted(() => {
    return { available: true, chunks: new Map([["studio.js", "console.log('studio');"]]) };
});

vi.mock(import("../../src/studio-host/assets"), async (importOriginal) => {
    const actual = await importOriginal();

    return {
        ...actual,
        loadStudioAssets: () => (assets.available ? { script: Buffer.from("studio"), styles: Buffer.from(".studio{}") } : undefined),
        readStandaloneAsset: (fileName: string) => {
            const chunk = assets.chunks.get(fileName);

            return chunk === undefined ? undefined : Buffer.from(chunk);
        },
        studioAssetsStamp: () => 1,
    };
});

vi.mock(import("@lunora/codegen"), async (importOriginal) => {
    const actual = await importOriginal();

    return { ...actual, runCodegen: vi.fn<typeof actual.runCodegen>(actual.runCodegen) };
});

/** Set to hold the skill probe of the next render until the test releases it. */
const probe = vi.hoisted(() => {
    return { gate: undefined as Promise<boolean> | undefined };
});

vi.mock(import("../../src/agent-rules"), async (importOriginal) => {
    const actual = await importOriginal();

    return {
        ...actual,
        probeAgentRulesInstalled: async (root: string) => probe.gate ?? actual.probeAgentRulesInstalled(root),
    };
});

/* eslint-disable sonarjs/no-hardcoded-ip -- loopback/LAN fixtures for the bind and transport checks; no real connection is made */

const roots: string[] = [];

const projectRoot = (): string => {
    const root = mkdtempSync(join(tmpdir(), "lunora-studio-mw-"));

    roots.push(root);

    return root;
};

const request = (url: string, remoteAddress = "127.0.0.1", extra: { headers?: Record<string, string>; method?: string } = {}): IncomingMessage =>
    ({ headers: { host: "localhost:3000", ...extra.headers }, method: extra.method ?? "GET", socket: { remoteAddress }, url }) as unknown as IncomingMessage;

interface CapturedResponse {
    body: () => string;
    /** Settles once the response is ended: the document is sent after its render resolves. */
    ended: Promise<void>;
    /** Every header set on the response, keyed by lower-cased name. */
    headers: Map<string, string>;
    response: ServerResponse;
    status: () => number;
}

const capture = (): CapturedResponse => {
    let body = "";
    const headers = new Map<string, string>();
    let markEnded = (): void => undefined;
    const ended = new Promise<void>((resolve) => {
        markEnded = resolve;
    });
    const response = {
        end: (chunk?: Buffer | string) => {
            body = chunk === undefined ? "" : String(chunk);
            markEnded();
        },
        removeHeader: (name: string) => {
            headers.delete(name.toLowerCase());
        },
        setHeader: (name: string, value: number | string) => {
            headers.set(name.toLowerCase(), String(value));

            return response;
        },
        statusCode: 0,
    };

    return { body: () => body, ended, headers, response: response as unknown as ServerResponse, status: () => response.statusCode };
};

describe(createStudioMiddleware, () => {
    afterEach(() => {
        vi.unstubAllEnvs();

        for (const root of roots.splice(0)) {
            rmSync(root, { force: true, recursive: true });
        }
    });

    it("passes everything outside the mount through to the host", () => {
        expect.assertions(2);

        const middleware = createStudioMiddleware({ isNonLoopbackBind: false, projectRoot: projectRoot() });
        const next = vi.fn<() => void>();
        const { response } = capture();

        middleware(request("/"), response, next);
        middleware(request("/__lunoraish"), response, next);

        // `/__lunoraish` shares the prefix but is not under the mount.
        expect(next).toHaveBeenCalledTimes(2);
        expect(STUDIO_PATH).toBe("/__lunora");
    });

    it("answers a deep link under the mount with the studio document", async () => {
        expect.assertions(3);

        const middleware = createStudioMiddleware({ isNonLoopbackBind: false, projectRoot: projectRoot() });
        const next = vi.fn<() => void>();
        const captured = capture();

        middleware(request("/__lunora/data?table=messages"), captured.response, next);
        await captured.ended;

        expect(next).not.toHaveBeenCalled();
        expect(captured.status()).toBe(200);
        expect(captured.body()).toContain("/__lunora/studio.js");
    });

    it("answers a same-origin frame load with the document but forbids the browser from rendering it framed", async () => {
        expect.assertions(4);

        const middleware = createStudioMiddleware({ isNonLoopbackBind: false, projectRoot: projectRoot() });
        const captured = capture();

        // A cross-site frame is refused by the origin gate; a frame on the dev server's own origin passes it, so only
        // the response headers stop the studio rendering inside it.
        middleware(
            request("/__lunora/data", "127.0.0.1", { headers: { "sec-fetch-dest": "iframe", "sec-fetch-mode": "navigate", "sec-fetch-site": "same-origin" } }),
            captured.response,
            () => undefined,
        );
        await captured.ended;

        expect(captured.status()).toBe(200);
        expect(captured.headers.get("cache-control")).toBe("no-store");
        expect(captured.headers.get("x-frame-options")).toBe("DENY");
        expect(captured.headers.get("content-security-policy")).toBe("frame-ancestors 'none'");
    });

    it("re-renders the document with the new admin token after `.dev.vars` changes", async () => {
        expect.assertions(2);

        const root = projectRoot();
        const middleware = createStudioMiddleware({ isNonLoopbackBind: false, projectRoot: root });

        // eslint-disable-next-line no-secrets/no-secrets -- a throwaway .dev.vars fixture in a temp directory, not a credential
        writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=tokenA\n");

        const first = capture();

        middleware(request("/__lunora"), first.response, vi.fn<() => void>());
        await first.ended;

        // eslint-disable-next-line no-secrets/no-secrets -- a throwaway .dev.vars fixture in a temp directory, not a credential
        writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=tokenB\n");

        const second = capture();

        middleware(request("/__lunora"), second.response, vi.fn<() => void>());
        await second.ended;

        expect(first.body()).toContain("tokenA");
        expect(second.body()).toContain("tokenB");
    });

    it("reads the admin token from devVariablesDirectory and re-renders when that file changes", async () => {
        expect.assertions(3);

        const root = projectRoot();
        const worker = join(root, "worker");

        mkdirSync(worker);
        // eslint-disable-next-line no-secrets/no-secrets -- a throwaway .dev.vars fixture in a temp directory, not a credential
        writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=rootToken\n");
        // eslint-disable-next-line no-secrets/no-secrets -- a throwaway .dev.vars fixture in a temp directory, not a credential
        writeFileSync(join(worker, ".dev.vars"), "LUNORA_ADMIN_TOKEN=workerA\n");

        const middleware = createStudioMiddleware({ devVariablesDirectory: worker, isNonLoopbackBind: false, projectRoot: root });
        const first = capture();

        middleware(request("/__lunora"), first.response, vi.fn<() => void>());
        await first.ended;

        // eslint-disable-next-line no-secrets/no-secrets -- a throwaway .dev.vars fixture in a temp directory, not a credential
        writeFileSync(join(worker, ".dev.vars"), "LUNORA_ADMIN_TOKEN=workerBB\n");

        const second = capture();

        middleware(request("/__lunora"), second.response, vi.fn<() => void>());
        await second.ended;

        expect(first.body()).toContain("workerA");
        expect(first.body()).not.toContain("rootToken");
        expect(second.body()).toContain("workerBB");
    });

    it("reads the admin token from the .dev.vars.<env> CLOUDFLARE_ENV selects, and re-renders when that file changes", async () => {
        expect.assertions(3);

        vi.stubEnv("CLOUDFLARE_ENV", "staging");
        vi.stubEnv("LUNORA_ADMIN_TOKEN", "");

        const root = projectRoot();

        // eslint-disable-next-line no-secrets/no-secrets -- a throwaway .dev.vars fixture in a temp directory, not a credential
        writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=baseToken\n");
        // eslint-disable-next-line no-secrets/no-secrets -- a throwaway .dev.vars fixture in a temp directory, not a credential
        writeFileSync(join(root, ".dev.vars.staging"), "LUNORA_ADMIN_TOKEN=stagingA\n");

        const middleware = createStudioMiddleware({ isNonLoopbackBind: false, projectRoot: root });
        const first = capture();

        middleware(request("/__lunora"), first.response, vi.fn<() => void>());
        await first.ended;

        // eslint-disable-next-line no-secrets/no-secrets -- a throwaway .dev.vars fixture in a temp directory, not a credential
        writeFileSync(join(root, ".dev.vars.staging"), "LUNORA_ADMIN_TOKEN=stagingBB\n");

        const second = capture();

        middleware(request("/__lunora"), second.response, vi.fn<() => void>());
        await second.ended;

        expect(first.body()).toContain("stagingA");
        expect(first.body()).not.toContain("baseToken");
        expect(second.body()).toContain("stagingBB");
    });

    it("embeds the token current when the skill probe finishes, not when the render started", async () => {
        expect.assertions(1);

        const root = projectRoot();
        const middleware = createStudioMiddleware({ isNonLoopbackBind: false, projectRoot: root });
        const held = Promise.withResolvers<boolean>();

        probe.gate = held.promise;

        try {
            // eslint-disable-next-line no-secrets/no-secrets -- a throwaway .dev.vars fixture in a temp directory, not a credential
            writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=tokenA\n");

            const captured = capture();

            middleware(request("/__lunora"), captured.response, vi.fn<() => void>());

            // eslint-disable-next-line no-secrets/no-secrets -- a throwaway .dev.vars fixture in a temp directory, not a credential
            writeFileSync(join(root, ".dev.vars"), "LUNORA_ADMIN_TOKEN=tokenB\n");
            held.resolve(false);
            await captured.ended;

            expect(captured.body()).toContain("tokenB");
        } finally {
            probe.gate = undefined;
        }
    });

    it("matches the mount under a non-root base, as the dev server announces it", async () => {
        expect.assertions(2);

        const middleware = createStudioMiddleware({ base: "/app/", isNonLoopbackBind: false, projectRoot: projectRoot() });
        const next = vi.fn<() => void>();
        const captured = capture();

        middleware(request("/app/__lunora"), captured.response, next);
        await captured.ended;

        expect(next).not.toHaveBeenCalled();
        expect(captured.status()).toBe(200);
    });

    it("refuses on a non-loopback bind even for a loopback browser", () => {
        expect.assertions(2);

        const middleware = createStudioMiddleware({ isNonLoopbackBind: true, projectRoot: projectRoot() });
        const captured = capture();

        middleware(request("/__lunora"), captured.response, vi.fn<() => void>());

        // The document embeds the admin token.
        expect(captured.status()).toBe(403);
        expect(captured.body()).not.toContain("studio.js");
    });

    it("refuses a non-loopback peer whatever the bind says", () => {
        expect.assertions(1);

        const middleware = createStudioMiddleware({ isNonLoopbackBind: false, projectRoot: projectRoot() });
        const captured = capture();

        // Rsbuild binds `0.0.0.0` by default, so a LAN peer can reach the socket.
        middleware(request("/__lunora", "192.168.1.20"), captured.response, vi.fn<() => void>());

        expect(captured.status()).toBe(403);
    });
});

describe("createStudioMiddleware origin gate", () => {
    const TOKEN = "origin-gate-admin-token";

    afterEach(() => {
        for (const root of roots.splice(0)) {
            rmSync(root, { force: true, recursive: true });
        }
    });

    /** A middleware whose document embeds {@link TOKEN}. */
    const middlewareWithToken = (): ReturnType<typeof createStudioMiddleware> => {
        const root = projectRoot();

        writeFileSync(join(root, ".dev.vars"), `LUNORA_ADMIN_TOKEN=${TOKEN}\n`);

        return createStudioMiddleware({ isNonLoopbackBind: false, projectRoot: root });
    };

    // Every request here comes from a loopback peer with a localhost Host, so the transport guard lets it through.
    it.each([
        ["a cross-site page", { origin: "https://evil.example", "sec-fetch-site": "cross-site" }],
        ["a page on another localhost port", { origin: "http://localhost:5173", "sec-fetch-site": "same-site" }],
        ["an unknown fetch-site value", { "sec-fetch-site": "cross-origin" }],
        ["a foreign Origin without fetch metadata", { origin: "https://evil.example" }],
        ["an opaque Origin without fetch metadata", { origin: "null" }],
    ])("refuses the document to %s", async (_label, headers: Record<string, string>) => {
        expect.assertions(4);

        const captured = capture();
        const next = vi.fn<() => void>();

        middlewareWithToken()(request("/__lunora", "127.0.0.1", { headers }), captured.response, next);
        await captured.ended;

        expect(next).not.toHaveBeenCalled();
        expect(captured.status()).toBe(403);
        expect(captured.body()).not.toContain(TOKEN);
        expect(captured.headers.get("cache-control")).toBe("no-store");
    });

    it("drops the Access-Control-Allow-Origin a permissive CORS middleware set ahead of it", async () => {
        expect.assertions(4);

        const captured = capture();

        // What Vite's `server.cors: true` leaves on the response before any plugin middleware runs.
        captured.response.setHeader("Access-Control-Allow-Origin", "*");
        captured.response.setHeader("Access-Control-Allow-Credentials", "true");

        middlewareWithToken()(
            request("/__lunora", "127.0.0.1", { headers: { origin: "https://evil.example", "sec-fetch-site": "cross-site" } }),
            captured.response,
            vi.fn<() => void>(),
        );
        await captured.ended;

        expect(captured.status()).toBe(403);
        expect(captured.headers.has("access-control-allow-origin")).toBe(false);
        expect(captured.headers.has("access-control-allow-credentials")).toBe(false);
        expect(captured.body()).not.toContain(TOKEN);
    });

    it.each([["/__lunora/studio.js"], ["/__lunora/styles.css"], ["/__lunora/advisor-procedures"]])("refuses %s to a page on another localhost port", (path) => {
        expect.assertions(1);

        const captured = capture();

        middlewareWithToken()(
            request(path, "127.0.0.1", { headers: { origin: "http://localhost:5173", "sec-fetch-site": "same-site" } }),
            captured.response,
            vi.fn<() => void>(),
        );

        expect(captured.status()).toBe(403);
    });

    it.each([
        ["a typed URL or terminal link", { "sec-fetch-dest": "document", "sec-fetch-mode": "navigate", "sec-fetch-site": "none" }],
        ["the studio's own origin", { origin: "http://localhost:3000", "sec-fetch-site": "same-origin" }],
        ["its own Origin without fetch metadata", { origin: "http://localhost:3000" }],
        ["a client that sends neither header", {}],
    ])("serves the document to %s", async (_label, headers: Record<string, string>) => {
        expect.assertions(2);

        const captured = capture();

        middlewareWithToken()(request("/__lunora", "127.0.0.1", { headers }), captured.response, vi.fn<() => void>());
        await captured.ended;

        expect(captured.status()).toBe(200);
        expect(captured.body()).toContain(TOKEN);
    });
});

describe("createStudioMiddleware assets and endpoints", () => {
    afterEach(() => {
        assets.available = true;

        for (const root of roots.splice(0)) {
            rmSync(root, { force: true, recursive: true });
        }
    });

    it("serves the stylesheet and the studio entry", () => {
        expect.assertions(4);

        const middleware = createStudioMiddleware({ isNonLoopbackBind: false, projectRoot: projectRoot() });
        const styles = capture();
        const script = capture();

        middleware(request("/__lunora/styles.css"), styles.response, vi.fn<() => void>());
        middleware(request("/__lunora/studio.js"), script.response, vi.fn<() => void>());

        expect(styles.status()).toBe(200);
        expect(styles.body()).toBe(".studio{}");
        expect(script.status()).toBe(200);
        expect(script.body()).toContain("studio");
    });

    it("404s an unknown module instead of handing it the HTML document", () => {
        expect.assertions(2);

        const middleware = createStudioMiddleware({ isNonLoopbackBind: false, projectRoot: projectRoot() });
        const captured = capture();

        middleware(request("/__lunora/chunk-gone.js"), captured.response, vi.fn<() => void>());

        expect(captured.status()).toBe(404);
        expect(captured.body()).not.toContain("<html");
    });

    it("answers a matching ETag with 304", () => {
        expect.assertions(1);

        const middleware = createStudioMiddleware({ isNonLoopbackBind: false, projectRoot: projectRoot() });
        const captured = capture();

        middleware(request("/__lunora/styles.css", "127.0.0.1", { headers: { "if-none-match": 'W/"styles.css-1"' } }), captured.response, vi.fn<() => void>());

        expect(captured.status()).toBe(304);
    });

    it("says so when @lunora/studio is not installed", () => {
        expect.assertions(2);

        assets.available = false;

        const middleware = createStudioMiddleware({ isNonLoopbackBind: false, projectRoot: projectRoot() });
        const captured = capture();

        middleware(request("/__lunora/styles.css"), captured.response, vi.fn<() => void>());

        expect(captured.status()).toBe(501);
        expect(captured.body()).toContain("@lunora/studio");
    });

    it("refuses a cross-site POST to a local endpoint before its JSON handler runs", () => {
        expect.assertions(2);

        const middleware = createStudioMiddleware({ isNonLoopbackBind: false, projectRoot: projectRoot() });
        const captured = capture();

        // Never answered with the studio document, and never handed to the handler.
        middleware(
            request("/__lunora/seed", "127.0.0.1", { headers: { "sec-fetch-site": "cross-site" }, method: "POST" }),
            captured.response,
            vi.fn<() => void>(),
        );

        expect(captured.status()).toBe(403);
        expect(captured.body()).toContain("cross-origin");
    });

    it("regenerates a studio schema edit from the wrangler config the dev worker runs", async () => {
        expect.assertions(2);

        const root = projectRoot();

        mkdirSync(join(root, "lunora"), { recursive: true });
        writeFileSync(
            join(root, "lunora", "schema.ts"),
            `import { defineSchema, defineTable, v } from "@lunora/server";\n\nexport default defineSchema({ todos: defineTable({ text: v.string() }) });\n`,
            "utf8",
        );
        writeFileSync(join(root, "wrangler.jsonc"), `{ "name": "app", "queues": { "producers": [{ "binding": "QUEUE_JOBS", "queue": "jobs" }] } }`, "utf8");
        writeFileSync(
            join(root, "wrangler.worker.jsonc"),
            `{ "name": "app", "queues": { "producers": [{ "binding": "QUEUE_JOBS", "queue": "jobs-renamed" }] } }`,
            "utf8",
        );

        const middleware = createStudioMiddleware({ isNonLoopbackBind: false, projectRoot: root, workerConfigPath: join(root, "wrangler.worker.jsonc") });
        const captured = capture();
        const body = Readable.from([Buffer.from(JSON.stringify({ column: "due", kind: "addOptionalColumn", table: "todos", validator: "v.number()" }))]);

        middleware(
            Object.assign(body, {
                headers: { "content-type": "application/json", host: "localhost:3000", "sec-fetch-site": "same-origin" },
                method: "POST",
                socket: { remoteAddress: "127.0.0.1" },
                url: "/__lunora/schema-edit",
            }) as unknown as IncomingMessage,
            captured.response,
            vi.fn<() => void>(),
        );
        await captured.ended;

        expect(captured.status()).toBe(200);
        expect(vi.mocked(runCodegen)).toHaveBeenLastCalledWith(
            expect.objectContaining({ wranglerQueueProducers: [{ binding: "QUEUE_JOBS", queue: "jobs-renamed" }] }),
        );
    });
});

describe(isNonLoopbackHost, () => {
    it("treats an unset host as the bundler's default, not an intent to expose", () => {
        expect.assertions(4);

        expect(isNonLoopbackHost(undefined)).toBe(false);
        expect(isNonLoopbackHost(false)).toBe(false);
        expect(isNonLoopbackHost("localhost")).toBe(false);
        expect(isNonLoopbackHost("127.0.0.1")).toBe(false);
    });

    it("flags `--host` and explicit non-loopback addresses", () => {
        expect.assertions(3);

        expect(isNonLoopbackHost(true)).toBe(true);
        expect(isNonLoopbackHost("0.0.0.0")).toBe(true);
        expect(isNonLoopbackHost("192.168.1.20")).toBe(true);
    });
});

describe(studioMountPath, () => {
    it("moves the mount with the base", () => {
        expect.assertions(4);

        expect(studioMountPath()).toBe("/__lunora");
        expect(studioMountPath("/")).toBe("/__lunora");
        expect(studioMountPath("/app/")).toBe("/app/__lunora");
        expect(studioMountPath("/app")).toBe("/app/__lunora");
    });
});

describe(requestPathname, () => {
    it("drops the query and keeps the root and trailing slashes", () => {
        expect.assertions(3);

        // `lunora dev` routes its studio at `/`, so the root must stay `/`.
        expect(requestPathname("/")).toBe("/");
        expect(requestPathname("/__lunora/?tab=data")).toBe("/__lunora/");
        expect(requestPathname("/_lunora/rpc?x=1")).toBe("/_lunora/rpc");
    });

    it("routes a dot-segment path as the path it resolves to", () => {
        expect.assertions(1);

        // Not a `/_lunora` path, so a host must not proxy it as one.
        expect(requestPathname("/_lunora/../__admin")).toBe("/__admin");
    });
});
