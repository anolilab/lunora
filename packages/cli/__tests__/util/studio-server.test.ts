import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from "node:http";
import { createServer as createHttpServer, request as httpRequest } from "node:http";
import { connect, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ALLOW_FORWARDED_ENV } from "@lunora/config/studio-host";
import { afterEach, describe, expect, it, vi } from "vitest";

import { proxyHttp, startStudioServer } from "../../src/util/studio-server";

/** Bind a throwaway TCP server to the system-assigned port and return both. */
const bindPort = (): Promise<{ port: number; server: ReturnType<typeof createServer> }> =>
    new Promise((resolve, reject) => {
        const server = createServer();

        server.once("error", reject);
        server.listen(0, "127.0.0.1", () => {
            const address = server.address();

            if (!address || typeof address === "string") {
                reject(new Error("unexpected address shape"));

                return;
            }

            resolve({ port: address.port, server });
        });
    });

/** Close any `.close(callback)`-shaped server (net or http) and resolve once it has. */
const closeServer = (server: { close: (callback: () => void) => void }): Promise<void> =>
    new Promise((resolve) => {
        server.close(() => {
            resolve();
        });
    });

const getFreePort = async (): Promise<number> => {
    const { port, server } = await bindPort();

    await closeServer(server);

    return port;
};

const requestStudio = (port: number, path: string, host: string): Promise<{ body: string; statusCode: number | undefined }> =>
    new Promise((resolve, reject) => {
        const request = httpRequest(
            {
                headers: { host },
                hostname: "127.0.0.1",
                method: "GET",
                path,
                port,
            },
            (response) => {
                let body = "";

                response.setEncoding("utf8");
                response.on("data", (chunk: string) => {
                    body += chunk;
                });
                response.on("end", () => {
                    resolve({ body, statusCode: response.statusCode });
                });
            },
        );

        request.on("error", reject);
        request.end();
    });

/** Like {@link requestStudio}, but with full control over the request headers (beyond just `Host`). */
const requestStudioWithHeaders = (
    port: number,
    path: string,
    headers: Record<string, string>,
): Promise<{ body: string; headers: IncomingHttpHeaders; statusCode: number | undefined }> =>
    new Promise((resolve, reject) => {
        const request = httpRequest(
            {
                headers,
                hostname: "127.0.0.1",
                method: "GET",
                path,
                port,
            },
            (response) => {
                let body = "";

                response.setEncoding("utf8");
                response.on("data", (chunk: string) => {
                    body += chunk;
                });
                response.on("end", () => {
                    resolve({ body, headers: response.headers, statusCode: response.statusCode });
                });
            },
        );

        request.on("error", reject);
        request.end();
    });

/** POST a JSON body to one of the studio's local endpoints (they gate on a JSON content type). */
const postStudioJson = (port: number, path: string, host: string, body: unknown): Promise<{ body: string; statusCode: number | undefined }> =>
    new Promise((resolve, reject) => {
        const payload = JSON.stringify(body);
        const request = httpRequest(
            {
                headers: { "content-length": String(Buffer.byteLength(payload)), "content-type": "application/json", host },
                hostname: "127.0.0.1",
                method: "POST",
                path,
                port,
            },
            (response) => {
                let received = "";

                response.setEncoding("utf8");
                response.on("data", (chunk: string) => {
                    received += chunk;
                });
                response.on("end", () => {
                    resolve({ body: received, statusCode: response.statusCode });
                });
            },
        );

        request.on("error", reject);
        request.end(payload);
    });

/**
 * A worker that accepts a request and never answers it. `closed` settles when
 * the proxied upstream request is torn down, which is what the abort test waits
 * on — the conditional address handling lives here rather than inside the test.
 */
const startHangingWorker = (): Promise<{ close: () => Promise<void>; closed: Promise<void>; received: Promise<void>; url: string }> => {
    let markClosed: () => void = () => {};
    let markReceived: () => void = () => {};
    const closed = new Promise<void>((resolve) => {
        markClosed = resolve;
    });
    const received = new Promise<void>((resolve) => {
        markReceived = resolve;
    });

    return new Promise((resolve, reject) => {
        const server = createHttpServer((_request: IncomingMessage, response: ServerResponse) => {
            // Deliberately never ends: the only thing that closes this response
            // is the proxy dropping the upstream leg.
            response.on("close", () => {
                markClosed();
            });
            markReceived();
        });

        server.once("error", reject);
        server.listen(0, "127.0.0.1", () => {
            const address = server.address();

            if (!address || typeof address === "string") {
                reject(new Error("unexpected address shape"));

                return;
            }

            resolve({ close: () => closeServer(server), closed, received, url: `http://127.0.0.1:${String(address.port)}` });
        });
    });
};

/** A throwaway `wrangler dev`-shaped worker stub that records every hit, for asserting the proxy never reaches it. */
const startStubWorker = (): Promise<{ close: () => Promise<void>; hits: string[]; url: string }> =>
    new Promise((resolve, reject) => {
        const hits: string[] = [];
        const server = createHttpServer((request: IncomingMessage, response: ServerResponse) => {
            hits.push(request.url ?? "/");
            response.statusCode = 200;
            response.end("{}");
        });

        server.once("error", reject);
        server.listen(0, "127.0.0.1", () => {
            const address = server.address();

            if (!address || typeof address === "string") {
                reject(new Error("unexpected address shape"));

                return;
            }

            resolve({ close: () => closeServer(server), hits, url: `http://127.0.0.1:${String(address.port)}` });
        });
    });

/**
 * A raw TCP stub standing in for the `wrangler dev` worker's WS endpoint: any
 * connection immediately gets a `101 Switching Protocols` reply. Used to prove
 * the studio server's WS guard rejects a forwarded upgrade itself — pointing
 * `proxyUpgrade` at a real listener (rather than an address nothing listens
 * on) means a successful 101 can only arrive by the guard having let the
 * request through, not by an incidental upstream-connect failure.
 */
const startStubUpgradeWorker = (): Promise<{ close: () => Promise<void>; url: string }> =>
    new Promise((resolve, reject) => {
        const server = createServer((socket) => {
            socket.write(["HTTP/1.1 101 Switching Protocols", "Upgrade: websocket", "Connection: Upgrade", "", ""].join("\r\n"));
        });

        server.once("error", reject);
        server.listen(0, "127.0.0.1", () => {
            const address = server.address();

            if (!address || typeof address === "string") {
                reject(new Error("unexpected address shape"));

                return;
            }

            resolve({ close: () => closeServer(server), url: `http://127.0.0.1:${String(address.port)}` });
        });
    });

describe("startStudioServer", () => {
    const blockers: ReturnType<typeof createServer>[] = [];

    afterEach(async () => {
        vi.unstubAllEnvs();
        await Promise.all(
            blockers.map(
                (server) =>
                    new Promise<void>((resolve) => {
                        server.close(() => {
                            resolve();
                        });
                    }),
            ),
        );
        blockers.length = 0;
    });

    it("rejects with a friendly message naming the port and --port flag when EADDRINUSE", async () => {
        expect.assertions(2);

        // Bind a blocker on a free port, then try to start the studio on the same port.
        const { port, server } = await bindPort();

        blockers.push(server);

        const portString = String(port);

        await expect(startStudioServer({ cwd: "/tmp", port, workerOrigin: "http://localhost:8787" })).rejects.toThrow(
            new RegExp(`studio port ${portString}.*--port`, "u"),
        );

        // The cause must be the original EADDRINUSE error.
        await expect(startStudioServer({ cwd: "/tmp", port, workerOrigin: "http://localhost:8787" })).rejects.toSatisfy(
            (error: unknown) => (error as { cause?: { code?: string } }).cause?.code === "EADDRINUSE",
        );
    });

    it("brackets an IPv6 literal host in the handle url", async () => {
        expect.assertions(1);

        const port = await getFreePort();
        const studio = await startStudioServer({ cwd: "/tmp", host: "::1", port, workerOrigin: "http://localhost:8787" });

        try {
            expect(studio.url).toBe(`http://[::1]:${String(port)}`);
        } finally {
            await studio.close();
        }
    });

    it("serves the read-only shell on a non-loopback bind with a LAN Host header", async () => {
        expect.assertions(4);

        const port = await getFreePort();
        const studio = await startStudioServer({ cwd: "/tmp", host: "0.0.0.0", port, workerOrigin: "http://localhost:8787" });

        try {
            const shell = await requestStudio(port, "/", `192.168.1.50:${String(port)}`);
            const proxy = await requestStudio(port, "/_lunora/admin/query", `192.168.1.50:${String(port)}`);

            expect(shell.statusCode).toBe(200);
            expect(shell.body).toContain("<!doctype html>");
            expect(proxy.statusCode).toBe(403);
            expect(proxy.body).toContain("worker admin proxy is only available on a loopback bind");
        } finally {
            await studio.close();
        }
    });

    it("keeps the DNS-rebinding Host guard on loopback binds", async () => {
        expect.assertions(2);

        const port = await getFreePort();
        const studio = await startStudioServer({ cwd: "/tmp", port, workerOrigin: "http://localhost:8787" });

        try {
            const response = await requestStudio(port, "/", `evil.example:${String(port)}`);

            expect(response.statusCode).toBe(403);
            // Message text now comes from the shared `transportRejectionReason`
            // (`@lunora/config/studio-host`) rather than a CLI-local literal.
            expect(response.body).toContain("non-localhost Host header");
        } finally {
            await studio.close();
        }
    });

    it("serves the document on a plain loopback GET (no regression)", async () => {
        expect.assertions(2);

        const port = await getFreePort();
        const studio = await startStudioServer({ cwd: "/tmp", port, workerOrigin: "http://localhost:8787" });

        try {
            const response = await requestStudio(port, "/", `127.0.0.1:${String(port)}`);

            expect(response.statusCode).toBe(200);
            expect(response.body).toContain("<!doctype html>");
        } finally {
            await studio.close();
        }
    });

    it("serves the document to a cross-site frame load but forbids the browser from rendering it framed", async () => {
        expect.assertions(4);

        const port = await getFreePort();
        const studio = await startStudioServer({ cwd: "/tmp", port, workerOrigin: "http://localhost:8787" });

        try {
            // A cross-site page's `<iframe>` in the developer's browser: loopback peer, localhost Host, no forwarding
            // headers, so the transport guard lets it through and only the response headers stop the framing.
            const response = await requestStudioWithHeaders(port, "/data", {
                host: `localhost:${String(port)}`,
                "sec-fetch-dest": "iframe",
                "sec-fetch-mode": "navigate",
                "sec-fetch-site": "cross-site",
            });

            expect(response.statusCode).toBe(200);
            expect(response.body).toContain("<!doctype html>");
            expect(response.headers["x-frame-options"]).toBe("DENY");
            expect(response.headers["content-security-policy"]).toBe("frame-ancestors 'none'");
        } finally {
            await studio.close();
        }
    });

    it("serves the new admin token after `.dev.vars` changes mid-session", async () => {
        expect.assertions(2);

        const cwd = mkdtempSync(join(tmpdir(), "lunora-studio-token-"));
        const port = await getFreePort();
        const studio = await startStudioServer({ cwd, port, workerOrigin: "http://localhost:8787" });

        try {
            // eslint-disable-next-line no-secrets/no-secrets -- a throwaway .dev.vars fixture in a temp directory, not a credential
            writeFileSync(join(cwd, ".dev.vars"), "LUNORA_ADMIN_TOKEN=tokenA\n");

            const first = await requestStudio(port, "/", `127.0.0.1:${String(port)}`);

            // eslint-disable-next-line no-secrets/no-secrets -- a throwaway .dev.vars fixture in a temp directory, not a credential
            writeFileSync(join(cwd, ".dev.vars"), "LUNORA_ADMIN_TOKEN=tokenB\n");

            const second = await requestStudio(port, "/", `127.0.0.1:${String(port)}`);

            expect(first.body).toContain("tokenA");
            expect(second.body).toContain("tokenB");
        } finally {
            await studio.close();
            rmSync(cwd, { force: true, recursive: true });
        }
    });

    it("embeds the token of the environment the worker runs, not the shell's", async () => {
        expect.assertions(1);

        vi.stubEnv("CLOUDFLARE_ENV", "");

        const cwd = mkdtempSync(join(tmpdir(), "lunora-studio-env-token-"));
        // eslint-disable-next-line no-secrets/no-secrets -- a throwaway .dev.vars fixture in a temp directory, not a credential
        writeFileSync(join(cwd, ".dev.vars"), "LUNORA_ADMIN_TOKEN=tokenBase\n");
        // eslint-disable-next-line no-secrets/no-secrets -- a throwaway .dev.vars fixture in a temp directory, not a credential
        writeFileSync(join(cwd, ".dev.vars.staging"), "LUNORA_ADMIN_TOKEN=tokenStaging\n");

        const port = await getFreePort();
        const studio = await startStudioServer({ cwd, environment: "staging", port, workerOrigin: "http://localhost:8787" });

        try {
            const response = await requestStudio(port, "/", `127.0.0.1:${String(port)}`);

            expect(response.body).toContain("tokenStaging");
        } finally {
            await studio.close();
            rmSync(cwd, { force: true, recursive: true });
            vi.unstubAllEnvs();
        }
    });

    it("refuses a forwarded request even with a localhost Host (shared transport guard), naming the header and logging it", async () => {
        expect.assertions(6);

        // Fails against pre-fix code: the CLI's old `isLoopbackHost` only
        // checked the `Host` literal, so a relay presenting `Host: localhost`
        // plus an `X-Forwarded-For`/`Forwarded` header was served the
        // token-bearing document (200), not refused (403).
        const warnOnce = vi.fn<(message: string) => void>();
        const port = await getFreePort();
        const studio = await startStudioServer({ cwd: "/tmp", logger: { warnOnce }, port, workerOrigin: "http://localhost:8787" });

        try {
            const xForwardedFor = await requestStudioWithHeaders(port, "/", { "x-forwarded-for": "203.0.113.7", host: `localhost:${String(port)}` });
            const forwarded = await requestStudioWithHeaders(port, "/", { forwarded: "for=203.0.113.7", host: `localhost:${String(port)}` });

            expect(xForwardedFor.statusCode).toBe(403);
            expect(xForwardedFor.body).not.toContain("<!doctype html>");
            expect(forwarded.statusCode).toBe(403);
            expect(forwarded.body).not.toContain("<!doctype html>");

            // The failure names its cause (the specific header) instead of
            // landing as an opaque 403 — both in the response body and, since a
            // logger was supplied, in the terminal running `lunora dev`.
            expect(xForwardedFor.body).toContain('"x-forwarded-for"');
            expect(warnOnce).toHaveBeenCalledWith(expect.stringContaining('"x-forwarded-for"'));
        } finally {
            await studio.close();
        }
    });

    describe(`${ALLOW_FORWARDED_ENV} escape hatch (Codespaces/devcontainers/Gitpod/Cloud Workstations/ngrok/Docker reverse proxies)`, () => {
        const original = process.env[ALLOW_FORWARDED_ENV];

        afterEach(() => {
            if (original === undefined) {
                Reflect.deleteProperty(process.env, ALLOW_FORWARDED_ENV);
            } else {
                process.env[ALLOW_FORWARDED_ENV] = original;
            }
        });

        it("serves the token-bearing document once set to 1, despite the forwarding header", async () => {
            expect.assertions(2);

            process.env[ALLOW_FORWARDED_ENV] = "1";

            const port = await getFreePort();
            const studio = await startStudioServer({ cwd: "/tmp", port, workerOrigin: "http://localhost:8787" });

            try {
                const response = await requestStudioWithHeaders(port, "/", { "x-forwarded-for": "203.0.113.7", host: `localhost:${String(port)}` });

                expect(response.statusCode).toBe(200);
                expect(response.body).toContain("<!doctype html>");
            } finally {
                await studio.close();
            }
        });

        it("does not relax the Host check — only the forwarding-header refusal (the socket-peer non-relaxation is unit-tested at the config level)", async () => {
            expect.assertions(2);

            process.env[ALLOW_FORWARDED_ENV] = "1";

            const port = await getFreePort();
            const studio = await startStudioServer({ cwd: "/tmp", port, workerOrigin: "http://localhost:8787" });

            try {
                const nonLocalhostHost = await requestStudioWithHeaders(port, "/", {
                    "x-forwarded-for": "203.0.113.7",
                    host: "evil.example.com",
                });

                expect(nonLocalhostHost.statusCode).toBe(403);
                expect(nonLocalhostHost.body).toContain("non-localhost Host header");
            } finally {
                await studio.close();
            }
        });
    });

    it("refuses a forwarded request to the worker admin proxy without contacting the worker", async () => {
        expect.assertions(2);

        // Fails against pre-fix code: `isLoopbackHost` never looked at
        // forwarding headers, so a relayed request reached `proxyHttp` and
        // hit the (possibly privileged) worker.
        const worker = await startStubWorker();
        const port = await getFreePort();
        const studio = await startStudioServer({ cwd: "/tmp", port, workerOrigin: worker.url });

        try {
            const response = await requestStudioWithHeaders(port, "/_lunora/admin/query", {
                "x-forwarded-host": "evil.example",
                host: `localhost:${String(port)}`,
            });

            expect(response.statusCode).toBe(403);
            expect(worker.hits).toStrictEqual([]);
        } finally {
            await studio.close();
            await worker.close();
        }
    });

    it("proxies a non-navigation request for an unknown path to the worker instead of the SPA document", async () => {
        expect.assertions(3);

        // Fails against pre-fix code: the history fallback answered every
        // unknown path, so the studio's own `fetch()` for an app REST route
        // (the API console's "try it") got the studio HTML back as a 200.
        const worker = await startStubWorker();
        const port = await getFreePort();
        const studio = await startStudioServer({ cwd: "/tmp", port, workerOrigin: worker.url });

        try {
            const response = await requestStudioWithHeaders(port, "/api/health", {
                "sec-fetch-mode": "cors",
                host: `127.0.0.1:${String(port)}`,
            });

            expect(response.statusCode).toBe(200);
            expect(response.body).not.toContain("<!doctype html>");
            expect(worker.hits).toStrictEqual(["/api/health"]);
        } finally {
            await studio.close();
            await worker.close();
        }
    });

    it("drops the upstream request when the client aborts a proxied fetch", async () => {
        expect.assertions(1);

        // Fails against pre-fix code: the upstream request outlived the aborted
        // client request, so a console that navigated away left a request
        // running against the worker until the worker itself gave up.
        const worker = await startHangingWorker();
        const port = await getFreePort();
        const studio = await startStudioServer({ cwd: "/tmp", port, workerOrigin: worker.url });

        try {
            const aborted = httpRequest(
                { headers: { "sec-fetch-mode": "cors", host: `127.0.0.1:${String(port)}` }, hostname: "127.0.0.1", path: "/api/slow", port },
                () => {},
            );

            // Destroying the request raises ECONNRESET on it; the assertion is
            // about the upstream leg, so swallow the client-side echo.
            aborted.on("error", () => {});
            aborted.end();

            // Abort only once the upstream leg exists, so the proxy has a request to drop.
            await worker.received;

            aborted.destroy();

            await expect(worker.closed).resolves.toBeUndefined();
        } finally {
            await studio.close();
            await worker.close();
        }
    });

    it("still serves the SPA document for a deep-link navigation, without contacting the worker", async () => {
        expect.assertions(3);

        const worker = await startStubWorker();
        const port = await getFreePort();
        const studio = await startStudioServer({ cwd: "/tmp", port, workerOrigin: worker.url });

        try {
            const response = await requestStudioWithHeaders(port, "/data", {
                "sec-fetch-mode": "navigate",
                host: `127.0.0.1:${String(port)}`,
            });

            expect(response.statusCode).toBe(200);
            expect(response.body).toContain("<!doctype html>");
            expect(worker.hits).toStrictEqual([]);
        } finally {
            await studio.close();
            await worker.close();
        }
    });

    it("destroys a WS upgrade carrying a forwarding header on a loopback peer", async () => {
        expect.assertions(1);

        // Fails against pre-fix code: the WS path only mirrored the old
        // Host-literal check, so a forwarded upgrade with a loopback-looking
        // Host would have proceeded to `proxyUpgrade`, which would reach the
        // stub worker below and relay its `101` back to the client.
        const worker = await startStubUpgradeWorker();
        const port = await getFreePort();
        const studio = await startStudioServer({ cwd: "/tmp", port, workerOrigin: worker.url });

        try {
            const closed = await new Promise<boolean>((resolve, reject) => {
                const socket = connect(port, "127.0.0.1", () => {
                    socket.write(
                        [
                            `GET /_lunora/ws HTTP/1.1`,
                            `Host: localhost:${String(port)}`,
                            "Connection: Upgrade",
                            "Upgrade: websocket",
                            // eslint-disable-next-line no-secrets/no-secrets -- the RFC 6455 example handshake key, not a real secret
                            "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==", // secret-scanner:allow -- RFC 6455 example key, not a credential
                            "Sec-WebSocket-Version: 13",
                            "X-Forwarded-For: 203.0.113.7",
                            "",
                            "",
                        ].join("\r\n"),
                    );
                });

                let receivedBytes = false;

                socket.on("data", () => {
                    receivedBytes = true;
                });
                socket.on("close", () => {
                    // A destroyed socket ends the connection without ever writing a
                    // `101 Switching Protocols` (or any other) response. The stub
                    // upstream above is a real listener, so a `101` can only arrive
                    // here if the guard let the upgrade through to `proxyUpgrade`.
                    resolve(!receivedBytes);
                });
                socket.on("error", reject);
            });

            expect(closed).toBe(true);
        } finally {
            await studio.close();
            await worker.close();
        }
    });

    it("permits a loopback socket peer with no Host header at all (accepted semantic delta)", async () => {
        expect.assertions(1);

        // Deliberate behaviour change from the CLI's prior standalone guard,
        // which rejected an absent Host outright (`hostHeader === undefined`
        // → reject). The shared `transportRejectionReason` permits it: with
        // the socket-peer check in front, an absent Host means a local
        // non-browser client; browsers — the only DNS-rebinding vector —
        // always send Host. See plan 296 §4.
        //
        // An HTTP/1.1 request without a `Host` header is itself malformed
        // (Node's `http` server 400s it before the handler ever runs), so
        // this is driven as a raw HTTP/1.0 request over the socket — the one
        // real-world shape that legitimately omits `Host`.
        const port = await getFreePort();
        const studio = await startStudioServer({ cwd: "/tmp", port, workerOrigin: "http://localhost:8787" });

        try {
            const body = await new Promise<string>((resolve, reject) => {
                const socket = connect(port, "127.0.0.1", () => {
                    socket.write(["GET / HTTP/1.0", "", ""].join("\r\n"));
                });
                let raw = "";

                socket.setEncoding("utf8");
                socket.on("data", (chunk: string) => {
                    raw += chunk;
                });
                socket.on("close", () => {
                    resolve(raw);
                });
                socket.on("error", reject);
            });

            expect(body).toContain("<!doctype html>");
        } finally {
            await studio.close();
        }
    });

    it("serves standalone JS from the directory and rejects path traversal", async () => {
        expect.assertions(5);

        const port = await getFreePort();
        const studio = await startStudioServer({ cwd: "/tmp", port, workerOrigin: "http://localhost:8787" });
        const loopbackHost = `127.0.0.1:${String(port)}`;

        try {
            const entry = await requestStudio(port, "/studio.js", loopbackHost);
            // A `.js` request that escapes the standalone directory: the server takes
            // the basename and the resolver rejects anything outside the dir.
            const traversal = await requestStudio(port, "/../../../../../../etc/passwd.js", loopbackHost);
            const unknownChunk = await requestStudio(port, "/chunk-DOESNOTEXIST0.js", loopbackHost);

            // The entry is served from the standalone directory when the studio is
            // built (200), or reports "not built" (501) — never a traversal leak.
            expect([200, 501]).toContain(entry.statusCode);

            // A traversal `.js` request must never be served: 404 when the studio is
            // built (the file isn't in the dir), 501 when it isn't — never 200, and
            // never the target file's contents.
            expect([404, 501]).toContain(traversal.statusCode);
            expect(traversal.body).not.toContain("root:");

            // An unknown chunk resolves to 404 (built) / 501 (not) — never the SPA
            // document, which would hand a module request an HTML body.
            expect([404, 501]).toContain(unknownChunk.statusCode);
            expect(unknownChunk.body).not.toContain("<!doctype html>");
        } finally {
            await studio.close();
        }
    });

    it.each([
        { lazyFunctions: true, environment: "" },
        { lazyFunctions: undefined, environment: "1" },
        { lazyFunctions: false, environment: "true" },
    ])(
        "preserves the host's API spec and lazy registry after a schema edit with flag=$lazyFunctions and environment=$environment",
        async ({ lazyFunctions, environment }) => {
            expect.assertions(5);

            vi.stubEnv("LUNORA_LAZY_FUNCTIONS", environment);

            // Codegen writes the spec its mode names and REMOVES the other, so a studio
            // edit that reached codegen with no `apiSpec` defaulted to "openapi" and
            // deleted the `openrpc.json` an `apiSpec: "openrpc"` project had just
            // generated. The Vite host already forwarded it; this one did not.
            const projectRoot = mkdtempSync(join(tmpdir(), "lunora-studio-apispec-"));

            mkdirSync(join(projectRoot, "lunora"), { recursive: true });
            writeFileSync(
                join(projectRoot, "lunora", "schema.ts"),
                `import { defineSchema, defineTable, v } from "@lunora/server";

export default defineSchema({
    todos: defineTable({
        text: v.string(),
    }).index("by_text", ["text"]),
});
`,
                "utf8",
            );

            const port = await getFreePort();
            writeFileSync(
                join(projectRoot, "lunora", "todos.ts"),
                'import { query } from "./_generated/server";\nexport const list = query({ handler: async () => [] });\n',
                "utf8",
            );

            const studio = await startStudioServer({ apiSpec: "openrpc", lazyFunctions, cwd: projectRoot, port, workerOrigin: "http://localhost:8787" });

            try {
                const response = await postStudioJson(port, "/__lunora/schema-edit", `127.0.0.1:${String(port)}`, {
                    column: "due",
                    kind: "addOptionalColumn",
                    table: "todos",
                    validator: "v.number()",
                });

                expect(response.statusCode).toBe(200);
                expect(existsSync(join(projectRoot, "lunora", "_generated", "openrpc.json"))).toBe(true);

                const registry = readFileSync(join(projectRoot, "lunora", "_generated", "functions.ts"), "utf8");

                expect(registry).toContain("export const LUNORA_FUNCTION_MANIFEST");
                expect(registry).toContain("todos:list");
                expect(existsSync(join(projectRoot, "lunora", "_generated", "fn", "lunora_todos_0.ts"))).toBe(true);
            } finally {
                await studio.close();
                rmSync(projectRoot, { force: true, recursive: true });
            }
        },
    );

    it("serves the advisor list from the project's schema directory", async () => {
        expect.assertions(2);

        const projectRoot = mkdtempSync(join(tmpdir(), "lunora-studio-schemadir-"));

        writeFileSync(
            join(projectRoot, "vite.config.ts"),
            `import { lunora } from "@lunora/vite";\n\nexport default { plugins: [lunora({ schemaDir: "backend" })] };\n`,
            "utf8",
        );
        mkdirSync(join(projectRoot, "backend", "_generated"), { recursive: true });
        writeFileSync(join(projectRoot, "backend", "_generated", "advisor-procedures.json"), `{ "procedures": [] }\n`, "utf8");

        const port = await getFreePort();
        const studio = await startStudioServer({ cwd: projectRoot, port, workerOrigin: "http://localhost:8787" });

        try {
            const response = await requestStudio(port, "/__lunora/advisor-procedures", `127.0.0.1:${String(port)}`);

            expect(response.statusCode).toBe(200);
            expect(JSON.parse(response.body)).toStrictEqual({ procedures: [] });
        } finally {
            await studio.close();
            rmSync(projectRoot, { force: true, recursive: true });
        }
    });
});

describe("proxyHttp timeout", () => {
    it("bounds time-to-headers only: a body that goes quiet past the timeout still arrives whole", async () => {
        expect.assertions(2);

        let finishSlowBody: () => void = () => {};
        const upstream = createHttpServer((request, response) => {
            // /hang never answers, so its 504 marks the moment a full timeout has elapsed.
            if (request.url === "/hang") {
                return;
            }

            response.writeHead(200);
            response.write("first,");
            finishSlowBody = () => {
                response.end("second");
            };
        });
        const { port: upstreamPort, server: upstreamBinder } = await bindPort();

        await closeServer(upstreamBinder);
        await new Promise<void>((resolve) => {
            upstream.listen(upstreamPort, "127.0.0.1", resolve);
        });

        const proxy = createHttpServer((request, response) => {
            proxyHttp(request, response, new URL(`http://127.0.0.1:${String(upstreamPort)}`), 50);
        });

        await new Promise<void>((resolve) => {
            proxy.listen(0, "127.0.0.1", resolve);
        });

        try {
            const address = proxy.address() as { port: number };
            let received = "";
            let firstChunk: () => void = () => {};
            const firstChunkArrived = new Promise<void>((resolve) => {
                firstChunk = resolve;
            });
            const slowBody = new Promise<string>((resolve, reject) => {
                const request = httpRequest({ headers: { host: "127.0.0.1" }, hostname: "127.0.0.1", path: "/slow", port: address.port }, (response) => {
                    response.setEncoding("utf8");
                    response.on("data", (chunk: string) => {
                        received += chunk;
                        firstChunk();
                    });
                    response.on("end", () => {
                        resolve(received);
                    });
                    // A proxy that cuts the body short surfaces here, not on the request.
                    response.on("error", reject);
                });

                request.on("error", reject);
                request.end();
            });

            // Headers and the first chunk are through, so the slow request's timeout is past its disarm point.
            await firstChunkArrived;

            // A request armed after the slow one with the same timeout can only time out once the slow one's
            // would have, so its 504 is the milestone that a whole timeout passed with the body quiet.
            const hung = await requestStudio(address.port, "/hang", "127.0.0.1");

            expect(hung.statusCode).toBe(504);

            finishSlowBody();

            await expect(slowBody).resolves.toBe("first,second");
        } finally {
            // The /hang exchange can leave a socket open; `close()` alone would wait on it forever.
            proxy.closeAllConnections();
            upstream.closeAllConnections();
            await closeServer(proxy);
            await closeServer(upstream);
        }
    });
});
