import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import { createServer as createHttpServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { ServerOptions } from "vite";
import { createServer } from "vite";
import { afterEach, describe, expect, it } from "vitest";

import { studioPlugin } from "../src/studio-plugin";
import type { ResolvedLunoraPluginOptions } from "../src/types";

/**
 * Drives a real Vite dev server, because what is under test is the order Vite
 * runs middleware in: its CORS middleware answers before any plugin's, so the
 * studio has to refuse a foreign page itself, and undo the CORS headers already
 * on the response when it does.
 */

const TOKEN = "vite-origin-gate-admin-token";

const roots: string[] = [];
const closers: (() => Promise<unknown>)[] = [];

const pluginOptions = (projectRoot: string): ResolvedLunoraPluginOptions => {
    return {
        allowUnauthenticatedShardAccess: false,
        apiSpec: "openapi",
        cloudflare: false,
        generatedDir: "lunora/_generated",
        lazyFunctions: false,
        overlay: false,
        projectRoot,
        schemaDir: "lunora",
        shard: {},
        studio: true,
        target: "cloudflare",
        validateWrangler: false,
    };
};

/** A middleware-mode Vite dev server with the studio plugin, on an OS-assigned loopback port. */
const boot = async (cors: ServerOptions["cors"]): Promise<number> => {
    const root = mkdtempSync(join(tmpdir(), "lunora-vite-studio-origin-"));

    roots.push(root);
    mkdirSync(join(root, "lunora"), { recursive: true });
    writeFileSync(join(root, ".dev.vars"), `LUNORA_ADMIN_TOKEN=${TOKEN}\n`);

    const vite = await createServer({
        appType: "custom",
        configFile: false,
        logLevel: "silent",
        plugins: [studioPlugin(pluginOptions(root))],
        root,
        server: { cors, middlewareMode: true },
    });
    const http: Server = createHttpServer((incoming, outgoing) => {
        vite.middlewares(incoming, outgoing, () => {
            outgoing.writeHead(404).end();
        });
    });

    await new Promise<void>((resolve) => {
        http.listen(0, "127.0.0.1", resolve);
    });

    closers.push(
        async () => {
            await vite.close();
        },
        async () => {
            await new Promise<void>((resolve) => {
                http.close(() => {
                    resolve();
                });
            });
        },
    );

    return (http.address() as AddressInfo).port;
};

interface Reply {
    allowOrigin: string | undefined;
    body: string;
    status: number;
}

/** A GET to the loopback socket, sent with a `localhost` Host and only the given headers on top. */
const get = async (port: number, path: string, headers: Record<string, string>): Promise<Reply> =>
    await new Promise((resolve, reject) => {
        const outgoing = request({ headers: { host: `localhost:${String(port)}`, ...headers }, host: "127.0.0.1", method: "GET", path, port }, (incoming) => {
            let body = "";

            incoming.setEncoding("utf8");
            incoming.on("data", (chunk: string) => {
                body += chunk;
            });
            incoming.on("end", () => {
                const allowOrigin = incoming.headers["access-control-allow-origin"];

                resolve({ allowOrigin: typeof allowOrigin === "string" ? allowOrigin : undefined, body, status: incoming.statusCode ?? 0 });
            });
        });

        outgoing.on("error", reject);
        outgoing.end();
    });

describe("studio served through Vite's CORS middleware", () => {
    afterEach(async () => {
        await Promise.all(closers.splice(0).map(async (close) => await close()));

        for (const root of roots.splice(0)) {
            rmSync(root, { force: true, recursive: true });
        }
    });

    it("refuses the document to a cross-site page under `server.cors: true`, without an Access-Control-Allow-Origin", async () => {
        expect.assertions(3);

        const port = await boot(true);
        const reply = await get(port, "/__lunora", { origin: "https://evil.example", "sec-fetch-site": "cross-site" });

        expect(reply.status).toBe(403);
        expect(reply.allowOrigin).toBeUndefined();
        expect(reply.body).not.toContain(TOKEN);
    });

    it("refuses the document to a page on another localhost port under Vite's default CORS policy", async () => {
        expect.assertions(3);

        // The default policy admits every localhost origin, and ports do not make a request cross-site.
        const port = await boot(undefined);
        const reply = await get(port, "/__lunora", { origin: "http://localhost:3000", "sec-fetch-site": "same-site" });

        expect(reply.status).toBe(403);
        expect(reply.allowOrigin).toBeUndefined();
        expect(reply.body).not.toContain(TOKEN);
    });

    it("refuses a studio asset to a cross-site page", async () => {
        expect.assertions(2);

        const port = await boot(true);
        const reply = await get(port, "/__lunora/styles.css", { origin: "https://evil.example", "sec-fetch-site": "cross-site" });

        expect(reply.status).toBe(403);
        expect(reply.allowOrigin).toBeUndefined();
    });

    it.each([
        ["a typed URL", { "sec-fetch-mode": "navigate", "sec-fetch-site": "none" }],
        ["a same-origin navigation", { "sec-fetch-mode": "navigate", "sec-fetch-site": "same-origin" }],
    ])("serves the document with its token to %s under `server.cors: true`", async (_label, headers: Record<string, string>) => {
        expect.assertions(2);

        const port = await boot(true);
        const reply = await get(port, "/__lunora", headers);

        expect(reply.status).toBe(200);
        expect(reply.body).toContain(TOKEN);
    });
});
