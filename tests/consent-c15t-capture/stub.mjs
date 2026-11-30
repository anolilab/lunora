// Same-origin stub: serves the capture pages and runs the real @c15t/backend 3.3.0 on SQLite under /c15t.
// Each start() is one backend configuration with its own SQLite file; logs are appended to out/server-requests.jsonl.
import http from "node:http";
import { randomBytes } from "node:crypto";
import { appendFile, mkdir, readFile, rm } from "node:fs/promises";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { c15tInstance, migrate, policyRulePresets } from "@c15t/backend";
import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient";
import { SignJWT } from "jose";
import { ManagedRuntime } from "effect";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "out");
export const logFile = join(out, "server-requests.jsonl");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const DROP = new Set(["host", "connection", "content-length", "transfer-encoding"]);

// A null name is a probe: the exchange is served but not logged.
export const scenario = { name: "boot" };

// One backend per configuration. `edgeCountry` stands in for the Cloudflare edge header the backend reads.
export const start = async (port, cfg = {}) => {
    const { label = "default", edgeCountry = "GB", policyRules = [policyRulePresets.europeOptIn()], iab, gvl } = cfg;
    // A fresh random key per run: it signs only the identity tokens this process hands out. The backend
    // requires at least 32 bytes.
    const identityKey = randomBytes(32).toString("hex");
    const dbFile = join(out, `backend-${label}.sqlite`);
    await mkdir(out, { recursive: true });
    await rm(dbFile, { force: true });
    const runtime = ManagedRuntime.make(SqliteClient.layer({ filename: dbFile }));
    await runtime.runPromise(migrate());
    await runtime.dispose();

    const origin = `http://127.0.0.1:${port}`;
    const instance = c15tInstance({
        database: { dialect: "sqlite", filename: dbFile },
        basePath: "/c15t",
        hosting: "self-hosted",
        trustedOrigins: [origin],
        manifest: { policyRules, ...(iab ? { iab } : {}) },
        identityToken: { signingKey: identityKey },
        ...(gvl ? { gvl } : {}),
    });

    const server = http.createServer(async (req, res) => {
        const url = new URL(req.url, origin);
        if (url.pathname === "/__test/identity-token") {
            // Stands in for the customer's server: signs the sign-in proof the browser passes to identify().
            const sub = url.searchParams.get("sub") ?? "capture-user-1";
            const token = await new SignJWT({})
                .setProtectedHeader({ alg: "HS256" })
                .setSubject(sub)
                .setIssuer("c15t")
                .setAudience("c15t-identity")
                .setIssuedAt()
                .setExpirationTime("10m")
                .sign(new TextEncoder().encode(identityKey));
            res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ token }));
            return;
        }
        if (!url.pathname.startsWith("/c15t")) {
            const file = url.pathname === "/" ? "/app/index.html" : url.pathname;
            try {
                // Pages live in app/; the bare name works too (variant.html).
                const body = await readFile(join(here, file)).catch(() => readFile(join(here, "app", file)));
                res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
                res.end(body);
            } catch {
                res.writeHead(404).end();
            }
            return;
        }
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const bodyBuf = Buffer.concat(chunks);
        const headers = Object.fromEntries(Object.entries(req.headers).filter(([k]) => !DROP.has(k)));
        const edgeHeaders = { "cf-ipcountry": edgeCountry };
        const hasBody = !["GET", "HEAD"].includes(req.method);
        const webReq = new Request(url, { method: req.method, headers: { ...headers, ...edgeHeaders }, body: hasBody && bodyBuf.length ? bodyBuf : undefined });
        const response = await instance.handler(webReq);
        const text = await response.text();
        const entry = {
            scenario: scenario.name,
            backend: label,
            at: new Date().toISOString(),
            request: {
                method: req.method,
                path: url.pathname,
                query: url.search,
                headers,
                edgeHeaders,
                body: bodyBuf.length ? bodyBuf.toString("utf8") : null,
            },
            response: { status: response.status, headers: Object.fromEntries(response.headers), setCookie: response.headers.getSetCookie(), body: text },
        };
        if (scenario.name) await appendFile(logFile, `${JSON.stringify(entry)}\n`);
        const resHeaders = {};
        for (const [k, v] of response.headers) if (k !== "set-cookie") resHeaders[k] = v;
        const cookies = response.headers.getSetCookie();
        if (cookies.length) resHeaders["set-cookie"] = cookies;
        res.writeHead(response.status, resHeaders);
        res.end(text);
    });
    await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
    return { server, instance, origin };
};

export const stop = async ({ server, instance }) => {
    await instance.dispose();
    await new Promise((resolve) => server.close(resolve));
};
