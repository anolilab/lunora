import { describe, expect, it, vi } from "vitest";

import { createWorker } from "../src/create-worker";
import type { ShardNamespaceLike } from "../src/resolve-shard";
import { decorateResponse, enforceOrigin, handleCorsPreflight, resolveSecurity } from "../src/security-headers";

const httpsRequest = (init: { body?: string; headers?: Record<string, string>; method?: string; url?: string } = {}): Request =>
    new Request(init.url ?? "https://api.example.com/_lunora/rpc", { body: init.body, method: init.method ?? "GET", headers: init.headers });

describe("resolveSecurity", () => {
    it("defaults every layer on", () => {
        expect.hasAssertions();

        const resolved = resolveSecurity(undefined);

        expect(resolved.headers.enabled).toBe(true);
        expect(resolved.csrf.enabled).toBe(true);
        expect(resolved.cors.enabled).toBe(false); // CORS is deny-by-default until an allowlist is supplied
    });

    it("throws on a wildcard CORS origin with credentials", () => {
        expect.hasAssertions();

        expect(() => resolveSecurity({ cors: { allowedOrigins: ["*"], allowCredentials: true } })).toThrow(/wildcard/i);
    });

    it("warns for a custom allowedOrigins predicate, with or without credentials", () => {
        expect.assertions(3);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

        // The predicate feeds the CSRF/WS origin trust even without credentials.
        resolveSecurity({ cors: { allowedOrigins: () => true } });

        expect(warn).toHaveBeenCalledWith(expect.stringContaining("predicate"));

        warn.mockClear();
        resolveSecurity({ cors: { allowCredentials: true, allowedOrigins: () => true } });

        expect(warn).toHaveBeenCalledWith(expect.stringContaining("allowCredentials"));
        expect(warn).toHaveBeenCalledTimes(1);

        warn.mockRestore();
    });

    it("denies an origin when the custom predicate returns a truthy non-boolean", () => {
        expect.assertions(2);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

        // The predicate is consumed truthily at three security decision points —
        // preflight, header reflection, and the CSRF trusted-origin check — so it is
        // narrowed once at resolve time. `indexOf` is the classic slip: it returns
        // `-1` for "not found", which is TRUTHY and would have allowed every origin.
        const resolved = resolveSecurity({
            cors: { allowedOrigins: (origin) => ["https://app.example"].indexOf(origin) as unknown as boolean },
        });

        expect(resolved.cors.isAllowed("https://evil.example")).toBe(false);
        expect(resolved.cors.isExplicitlyAllowed("https://evil.example")).toBe(false);

        warn.mockRestore();
    });

    it("allows a wildcard origin without credentials", () => {
        expect.hasAssertions();

        expect(() => resolveSecurity({ cors: { allowedOrigins: ["*"] } })).not.toThrow();
    });

    it("honors the LUNORA_SECURITY_HEADERS / LUNORA_SECURITY_CSRF env opt-outs", () => {
        expect.hasAssertions();

        const resolved = resolveSecurity(undefined, { LUNORA_SECURITY_CSRF: "off", LUNORA_SECURITY_HEADERS: "false" });

        expect(resolved.headers.enabled).toBe(false);
        expect(resolved.csrf.enabled).toBe(false);
    });

    it("lets explicit code config override the env opt-out", () => {
        expect.hasAssertions();

        const resolved = resolveSecurity({ csrf: true, headers: true }, { LUNORA_SECURITY_CSRF: "off", LUNORA_SECURITY_HEADERS: "off" });

        expect(resolved.headers.enabled).toBe(true);
        expect(resolved.csrf.enabled).toBe(true);
    });

    it("ignores non-disable env values", () => {
        expect.hasAssertions();

        const resolved = resolveSecurity(undefined, { LUNORA_SECURITY_CSRF: "on", LUNORA_SECURITY_HEADERS: "1" });

        expect(resolved.headers.enabled).toBe(true);
        expect(resolved.csrf.enabled).toBe(true);
    });

    it("configures CORS from LUNORA_ALLOWED_ORIGINS when code config is absent", () => {
        expect.hasAssertions();

        const resolved = resolveSecurity(undefined, {
            LUNORA_ALLOWED_ORIGINS: "https://app.example.com, https://admin.example.com",
            LUNORA_CORS_ALLOW_CREDENTIALS: "true",
        });

        expect(resolved.cors.enabled).toBe(true);
        expect(resolved.cors.allowCredentials).toBe(true);
        expect(resolved.cors.isAllowed("https://app.example.com")).toBe(true);
        expect(resolved.cors.isAllowed("https://admin.example.com")).toBe(true);
        expect(resolved.cors.isAllowed("https://evil.example.com")).toBe(false);
    });

    it("sanitizes an env wildcard+credentials to wildcard-without-credentials instead of throwing", () => {
        expect.hasAssertions();

        const resolved = resolveSecurity(undefined, {
            LUNORA_ALLOWED_ORIGINS: "*",
            LUNORA_CORS_ALLOW_CREDENTIALS: "true",
        });

        expect(resolved.cors.enabled).toBe(true);
        expect(resolved.cors.allowCredentials).toBe(false); // credentials dropped, not thrown
        expect(resolved.cors.isAllowed("https://anything.example.com")).toBe(true);
    });

    it("leaves CORS deny-by-default when no env allowlist is set", () => {
        expect.hasAssertions();

        expect(resolveSecurity(undefined, { LUNORA_CORS_ALLOW_CREDENTIALS: "true" }).cors.enabled).toBe(false);
        expect(resolveSecurity(undefined, { LUNORA_ALLOWED_ORIGINS: "   ,  " }).cors.enabled).toBe(false);
    });

    it("lets explicit code CORS config override the env allowlist", () => {
        expect.hasAssertions();

        const resolved = resolveSecurity({ cors: { allowedOrigins: ["https://code.example.com"] } }, { LUNORA_ALLOWED_ORIGINS: "https://env.example.com" });

        expect(resolved.cors.isAllowed("https://code.example.com")).toBe(true);
        expect(resolved.cors.isAllowed("https://env.example.com")).toBe(false);
    });
});

describe("decorateResponse", () => {
    const resolved = resolveSecurity(undefined);

    it("adds baseline security headers", () => {
        expect.hasAssertions();

        const out = decorateResponse(Response.json({ ok: true }), httpsRequest(), resolved);

        expect(out.headers.get("x-content-type-options")).toBe("nosniff");
        expect(out.headers.get("x-frame-options")).toBe("SAMEORIGIN");
        expect(out.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
        expect(out.headers.get("permissions-policy")).toContain("camera=()");
        // Not `same-origin`: a popup the page opens (OAuth, payment) keeps `window.opener`.
        expect(out.headers.get("cross-origin-opener-policy")).toBe("same-origin-allow-popups");
        expect(out.headers.get("strict-transport-security")).toContain("max-age=31536000");
        expect(out.headers.get("content-security-policy")).toContain("default-src 'none'");
    });

    it("sets them on a response with a body, and on a copy of one that is immutable, bodiless or already read", async () => {
        expect.assertions(7);

        const built = Response.json({ ok: true });

        expect(decorateResponse(built, httpsRequest(), resolved)).toBe(built);

        const fetched = await fetch("data:text/plain,hello");
        const copy = decorateResponse(fetched, httpsRequest(), resolved);

        expect(copy).not.toBe(fetched);
        expect(copy.headers.get("x-content-type-options")).toBe("nosniff");
        await expect(copy.text()).resolves.toBe("hello");

        const constant = new Response(null, { status: 204 });

        expect(decorateResponse(constant, httpsRequest(), resolved)).not.toBe(constant);
        expect([...constant.headers]).toStrictEqual([]);

        const read = new Response("once");

        await read.text();

        // Refused here, where the worker can still answer 500, and not by the server once it has sent the head.
        expect(() => decorateResponse(read, httpsRequest(), resolved)).toThrow(TypeError);
    });

    it("does not read the body of a response whose content type tells it has one", () => {
        expect.assertions(2);

        const built = Response.json({ ok: true });
        const body = vi.fn<() => null>(() => null);

        Object.defineProperty(built, "body", { get: body });

        expect(decorateResponse(built, httpsRequest({ headers: { origin: "https://app.example.com" } }), resolved)).toBe(built);
        expect(body).not.toHaveBeenCalled();
    });

    it("keeps one origin's CORS headers off a bodiless constant that has a content type", () => {
        expect.assertions(3);

        const cors = resolveSecurity({ cors: { allowedOrigins: ["https://a.example.com", "https://b.example.com"] } });
        const constant = new Response(null, { headers: { "content-type": "text/plain" }, status: 204 });
        const allowedFor = (origin: string): null | string =>
            decorateResponse(constant, httpsRequest({ headers: { origin } }), cors).headers.get("access-control-allow-origin");

        expect(allowedFor("https://a.example.com")).toBe("https://a.example.com");
        expect(allowedFor("https://b.example.com")).toBe("https://b.example.com");
        expect(constant.headers.has("access-control-allow-origin")).toBe(false);
    });

    it("takes crossOriginOpenerPolicy, or omits the header for false", () => {
        expect.hasAssertions();

        const strict = resolveSecurity({ headers: { crossOriginOpenerPolicy: "same-origin" } });
        const off = resolveSecurity({ headers: { crossOriginOpenerPolicy: false } });

        expect(decorateResponse(new Response("x"), httpsRequest(), strict).headers.get("cross-origin-opener-policy")).toBe("same-origin");
        expect(decorateResponse(new Response("x"), httpsRequest(), off).headers.get("cross-origin-opener-policy")).toBeNull();
    });

    it("lets listed origins frame HTML pages: frame-ancestors carries the list and X-Frame-Options goes", () => {
        expect.hasAssertions();

        const partner = resolveSecurity({ headers: { frameAncestors: ["https://partner.example", "https://*.shop.example"] } });
        const html = decorateResponse(new Response("<html></html>", { headers: { "content-type": "text/html" } }), httpsRequest(), partner);
        const json = decorateResponse(Response.json({}), httpsRequest(), partner);

        expect(html.headers.get("content-security-policy")).toBe(
            "base-uri 'none'; object-src 'none'; frame-ancestors 'self' https://partner.example https://*.shop.example",
        );
        expect(html.headers.get("x-frame-options")).toBeNull();
        // An API response is never meant to be framed.
        expect(json.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    });

    it("refuses at construction a header value that would break the header line, or framing options that contradict", () => {
        expect.hasAssertions();

        expect(() => resolveSecurity({ headers: { permissionsPolicy: "camera=()\r\nX-Evil: 1" } })).toThrow("line break");
        expect(() => resolveSecurity({ headers: { frameAncestors: ["https://a.example; script-src *"] } })).toThrow("is not an origin");
        // The origin pattern's `iu` flags fold U+212A (KELVIN SIGN) into `k`, which no header value may hold.
        expect(() => resolveSecurity({ headers: { frameAncestors: ["https://\u212Aiosk.example"] } })).toThrow("is not an origin");
        // JavaScript's `$` (no `m` flag) does not match before a trailing newline, so this was never accepted; pinned.
        expect(() => resolveSecurity({ headers: { frameAncestors: ["https://a.example\n"] } })).toThrow("is not an origin");
        expect(() => resolveSecurity({ headers: { csp: "default-src 'self'", frameAncestors: ["https://a.example"] } })).toThrow("csp string");
        expect(() => resolveSecurity({ headers: { frameAncestors: ["https://a.example"], frameOptions: "DENY" } })).toThrow('frameOptions: "DENY"');
    });

    it("refuses at construction a typo'd option or a value outside its header's vocabulary", () => {
        expect.hasAssertions();

        // Each of these used to pass and then do nothing, or throw mid-request.
        expect(() => resolveSecurity({ headers: { frameOption: "DENY" } as never })).toThrow("security.headers.frameOption is not an option");
        expect(() => resolveSecurity({ headers: { hsts: { maxAge: "x" } } as never })).toThrow("hsts.maxAge must be a whole number");
        expect(() => resolveSecurity({ headers: { hsts: { maxAge: 60, preloaded: true } } as never })).toThrow("hsts.preloaded is not an option");
        expect(() => resolveSecurity({ headers: { frameOptions: "ALLOW" } as never })).toThrow("frameOptions must be one of");
        expect(() => resolveSecurity({ headers: { crossOriginOpenerPolicy: "same-site" } as never })).toThrow("crossOriginOpenerPolicy must be one of");
        expect(() => resolveSecurity({ headers: { frameAncestors: 5 } as never })).toThrow("frameAncestors must be an array");
        // A string is one problem, not one per character.
        expect(() => resolveSecurity({ headers: { frameAncestors: "https://a.example" } as never })).toThrow(
            /^@lunora\/runtime: security\.headers\.frameAncestors must be an array of origins like \["https:\/\/partner\.example"\]$/u,
        );
    });

    it("accepts a TAB inside a header value, which is legal there", () => {
        expect.hasAssertions();

        const tabbed = resolveSecurity({ headers: { csp: "default-src 'self';\tscript-src 'self'" } });

        expect(decorateResponse(new Response("x"), httpsRequest(), tabbed).headers.get("content-security-policy")).toBe(
            "default-src 'self';\tscript-src 'self'",
        );
    });

    it("omits HSTS over plain HTTP (so localhost dev is never pinned to HTTPS)", () => {
        expect.hasAssertions();

        const out = decorateResponse(Response.json({ ok: true }), httpsRequest({ url: "http://localhost:8787/_lunora/rpc" }), resolved);

        expect(out.headers.get("strict-transport-security")).toBeNull();
        expect(out.headers.get("x-content-type-options")).toBe("nosniff");
    });

    it("never clobbers a header the inner handler already set", () => {
        expect.hasAssertions();

        const inner = new Response("x", { headers: { "x-frame-options": "DENY", "content-security-policy": "default-src 'self'" } });
        const out = decorateResponse(inner, httpsRequest(), resolved);

        expect(out.headers.get("x-frame-options")).toBe("DENY");
        expect(out.headers.get("content-security-policy")).toBe("default-src 'self'");
    });

    it("applies the conservative default CSP for HTML responses (no default-src) and keeps the other headers", () => {
        expect.hasAssertions();

        const html = new Response("<html></html>", { headers: { "content-type": "text/html; charset=utf-8" } });
        const out = decorateResponse(html, httpsRequest(), resolved);

        const csp = out.headers.get("content-security-policy");

        // Conservative HTML hardening; frame-ancestors mirrors the default SAMEORIGIN frameOptions.
        expect(csp).toContain("base-uri 'none'");
        expect(csp).toContain("object-src 'none'");
        expect(csp).toContain("frame-ancestors 'self'");
        expect(csp).not.toContain("default-src");
        expect(out.headers.get("x-content-type-options")).toBe("nosniff");
    });

    it("derives the HTML CSP frame-ancestors from frameOptions (DENY → 'none', disabled → omitted)", () => {
        expect.hasAssertions();

        const deny = resolveSecurity({ headers: { frameOptions: "DENY" } });
        const denyCsp = decorateResponse(new Response("<html></html>", { headers: { "content-type": "text/html" } }), httpsRequest(), deny).headers.get(
            "content-security-policy",
        );

        // Must NOT weaken X-Frame-Options: DENY with a looser 'self'.
        expect(denyCsp).toContain("frame-ancestors 'none'");
        expect(denyCsp).not.toContain("frame-ancestors 'self'");

        const noFraming = resolveSecurity({ headers: { frameOptions: false } });
        const noFramingCsp = decorateResponse(
            new Response("<html></html>", { headers: { "content-type": "text/html" } }),
            httpsRequest(),
            noFraming,
        ).headers.get("content-security-policy");

        // Framing disabled → no frame-ancestors directive (framing left unrestricted), base hardening stays.
        expect(noFramingCsp).not.toContain("frame-ancestors");
        expect(noFramingCsp).toContain("base-uri 'none'");
    });

    it("applies an explicit CSP string to HTML too", () => {
        expect.hasAssertions();

        const custom = resolveSecurity({ headers: { csp: "default-src 'self'" } });
        const html = new Response("<html></html>", { headers: { "content-type": "text/html" } });
        const out = decorateResponse(html, httpsRequest(), custom);

        expect(out.headers.get("content-security-policy")).toBe("default-src 'self'");
    });

    it("adds nothing when headers are disabled", () => {
        expect.hasAssertions();

        const off = resolveSecurity({ headers: false });
        const out = decorateResponse(Response.json({ ok: true }), httpsRequest(), off);

        expect(out.headers.get("x-content-type-options")).toBeNull();
        expect(out.headers.get("strict-transport-security")).toBeNull();
    });

    it("leaves websocket upgrade responses untouched", () => {
        // workerd surfaces an upgrade as a Response carrying a `webSocket`; Node's
        // undici forbids constructing a 101 status, so emulate the shape here.
        expect.hasAssertions();

        const upgrade = { headers: new Headers(), status: 200, webSocket: {} } as unknown as Response;
        const out = decorateResponse(upgrade, httpsRequest(), resolved);

        expect(out).toBe(upgrade);
        expect(out.headers.get("x-content-type-options")).toBeNull();
    });

    it("echoes CORS headers only for an allowed origin", () => {
        expect.hasAssertions();

        const cors = resolveSecurity({ cors: { allowedOrigins: ["https://app.example.com"], allowCredentials: true } });
        const allowed = decorateResponse(Response.json({}), httpsRequest({ headers: { origin: "https://app.example.com" } }), cors);
        const denied = decorateResponse(Response.json({}), httpsRequest({ headers: { origin: "https://evil.example.com" } }), cors);

        expect(allowed.headers.get("access-control-allow-origin")).toBe("https://app.example.com");
        expect(allowed.headers.get("access-control-allow-credentials")).toBe("true");
        expect(denied.headers.get("access-control-allow-origin")).toBeNull();
    });
});

describe("handleCorsPreflight", () => {
    const cors = resolveSecurity({ cors: { allowedOrigins: ["https://app.example.com"] } });

    it("answers an allowed preflight with 204 and allow-* headers", () => {
        expect.hasAssertions();

        const response = handleCorsPreflight(
            httpsRequest({ method: "OPTIONS", headers: { origin: "https://app.example.com", "access-control-request-method": "POST" } }),
            cors,
        );

        expect(response?.status).toBe(204);
        expect(response?.headers.get("access-control-allow-origin")).toBe("https://app.example.com");
        expect(response?.headers.get("access-control-allow-methods")).toContain("POST");
    });

    it("allows QUERY by default, since it is not a CORS-safelisted method and always preflights", () => {
        expect.hasAssertions();

        const response = handleCorsPreflight(
            httpsRequest({ method: "OPTIONS", headers: { origin: "https://app.example.com", "access-control-request-method": "QUERY" } }),
            cors,
        );

        expect(response?.headers.get("access-control-allow-methods")?.split(/,\s*/u)).toContain("QUERY");
    });

    it("ignores a preflight from a disallowed origin", () => {
        expect.hasAssertions();

        const response = handleCorsPreflight(
            httpsRequest({ method: "OPTIONS", headers: { origin: "https://evil.example.com", "access-control-request-method": "POST" } }),
            cors,
        );

        expect(response).toBeUndefined();
    });

    it("enforces the configured allowedHeaders instead of echoing the requested list", () => {
        expect.hasAssertions();

        const restricted = resolveSecurity({ cors: { allowedOrigins: ["https://app.example.com"], allowedHeaders: ["Content-Type"] } });

        const response = handleCorsPreflight(
            httpsRequest({
                method: "OPTIONS",
                headers: {
                    origin: "https://app.example.com",
                    "access-control-request-method": "POST",
                    "access-control-request-headers": "content-type, x-evil",
                },
            }),
            restricted,
        );

        const allowHeaders = response?.headers.get("access-control-allow-headers") ?? "";

        expect(allowHeaders.toLowerCase()).toContain("content-type");
        expect(allowHeaders.toLowerCase()).not.toContain("x-evil");
    });

    it("keeps the headers the SDK sends on its own when an app supplies its own allowedHeaders", () => {
        expect.hasAssertions();

        // A list written before a header existed must not block the SDK: the
        // preflight failure reads as a network error, and a replayed offline
        // write is retried as transient forever.
        const custom = resolveSecurity({ cors: { allowedHeaders: ["Content-Type", "X-App-Trace"], allowedOrigins: ["https://app.example.com"] } });

        const response = handleCorsPreflight(
            httpsRequest({
                headers: {
                    "access-control-request-headers": "x-lunora-expect-subject, x-lunora-mutation-id, x-app-trace",
                    "access-control-request-method": "POST",
                    origin: "https://app.example.com",
                },
                method: "OPTIONS",
            }),
            custom,
        );

        expect((response?.headers.get("access-control-allow-headers") ?? "").toLowerCase()).toBe("x-lunora-expect-subject, x-lunora-mutation-id, x-app-trace");
    });

    it("exposes the response headers the SDK reads back", () => {
        expect.hasAssertions();

        // A browser hides every non-safelisted response header unless it is
        // named here, and `headers.get(...)` then returns `null` with no error
        // anywhere. So a header the client consumes but that is unexposed does
        // not fail loudly — it silently drops the guarantee it carries:
        // `x-d1-bookmark` is D1 read-your-writes, `x-lunora-shard-key` is what
        // keys the replica bookmark.
        const out = decorateResponse(
            Response.json({ ok: true }),
            httpsRequest({ headers: { origin: "https://app.example.com" } }),
            resolveSecurity({ cors: { allowedOrigins: ["https://app.example.com"] } }),
        );

        const exposed = (out.headers.get("access-control-expose-headers") ?? "").toLowerCase();

        expect(exposed).toContain("x-d1-bookmark");
        expect(exposed).toContain("x-lunora-shard-key");
        // The REST edge-cache hit indicator: documented as readable, so a browser
        // client has to actually be able to read it.
        expect(exposed).toContain("x-lunora-edge-cache");
        expect(exposed).toContain("accept-query");
    });

    it("admits `x-lunora-shard-key` at preflight, the REST surface's documented header form of `?shardKey=`", () => {
        expect.hasAssertions();

        // The allowlist has no wildcard, so a name missing from it is dropped from
        // `access-control-allow-headers` and the browser blocks the WHOLE request —
        // a SPA on an allowlisted origin that picked the header over the query
        // parameter never reached the origin at all.
        const response = handleCorsPreflight(
            httpsRequest({
                method: "OPTIONS",
                headers: {
                    origin: "https://app.example.com",
                    "access-control-request-method": "GET",
                    "access-control-request-headers": "x-lunora-shard-key, content-type",
                },
            }),
            cors,
        );

        const allowHeaders = (response?.headers.get("access-control-allow-headers") ?? "").toLowerCase();

        expect(allowHeaders).toContain("x-lunora-shard-key");
        expect(allowHeaders).toContain("content-type");
    });

    it("admits the order headers a cross-origin direct mutation sends, or the browser blocks the mutation at preflight", () => {
        expect.hasAssertions();

        const response = handleCorsPreflight(
            httpsRequest({
                method: "OPTIONS",
                headers: {
                    origin: "https://app.example.com",
                    "access-control-request-method": "POST",
                    "access-control-request-headers": "x-lunora-client-order, x-lunora-client-order-base, x-lunora-client-order-incarnation, content-type",
                },
            }),
            cors,
        );

        const allowHeaders = (response?.headers.get("access-control-allow-headers") ?? "").toLowerCase();

        expect(allowHeaders).toContain("x-lunora-client-order-incarnation");
        expect(allowHeaders).toContain("x-lunora-client-order-base");
        expect(allowHeaders).toContain("x-lunora-client-order,");
    });

    it("admits the watermark claim a cross-origin custom-mutator push sends", () => {
        expect.hasAssertions();

        const response = handleCorsPreflight(
            httpsRequest({
                method: "OPTIONS",
                headers: {
                    origin: "https://app.example.com",
                    "access-control-request-method": "POST",
                    "access-control-request-headers": "x-lunora-client-id, x-lunora-client-seq, x-lunora-client-watermark, content-type",
                },
            }),
            cors,
        );

        expect((response?.headers.get("access-control-allow-headers") ?? "").toLowerCase()).toContain("x-lunora-client-watermark");
    });

    it("admits the change-feed baseline a cross-origin mutation sends once a live query has a cursor", () => {
        expect.hasAssertions();

        const response = handleCorsPreflight(
            httpsRequest({
                method: "OPTIONS",
                headers: {
                    origin: "https://app.example.com",
                    "access-control-request-method": "POST",
                    "access-control-request-headers": "content-type, x-lunora-base-seq, x-lunora-client-id, x-lunora-mutation-id",
                },
            }),
            cors,
        );

        expect((response?.headers.get("access-control-allow-headers") ?? "").toLowerCase()).toContain("x-lunora-base-seq");
    });

    it("ignores non-preflight OPTIONS and disabled CORS", () => {
        expect.hasAssertions();

        expect(handleCorsPreflight(httpsRequest({ method: "OPTIONS" }), cors)).toBeUndefined();
        expect(
            handleCorsPreflight(
                httpsRequest({ method: "OPTIONS", headers: { origin: "https://app.example.com", "access-control-request-method": "POST" } }),
                resolveSecurity({ cors: false }),
            ),
        ).toBeUndefined();
    });
});

describe("enforceOrigin", () => {
    const resolved = resolveSecurity(undefined);

    it("rejects an unsafe cross-origin cookie request", () => {
        expect.hasAssertions();

        const blocked = enforceOrigin(httpsRequest({ method: "POST", headers: { cookie: "session=1", origin: "https://evil.example.com" } }), resolved);

        expect(blocked?.status).toBe(403);
    });

    it("allows a same-origin cookie request", () => {
        expect.hasAssertions();

        const ok = enforceOrigin(httpsRequest({ method: "POST", headers: { cookie: "session=1", origin: "https://api.example.com" } }), resolved);

        expect(ok).toBeUndefined();
    });

    it("allows a trusted cross-origin request", () => {
        expect.hasAssertions();

        const trusted = resolveSecurity({ csrf: { trustedOrigins: ["https://app.example.com"] } });
        const ok = enforceOrigin(httpsRequest({ method: "POST", headers: { cookie: "session=1", origin: "https://app.example.com" } }), trusted);

        expect(ok).toBeUndefined();
    });

    it("names the received and expected origin plus the knob in the 403 body", async () => {
        expect.assertions(4);

        const blocked = enforceOrigin(httpsRequest({ method: "POST", headers: { cookie: "session=1", origin: "https://evil.example.com" } }), resolved);
        const body = (await blocked?.json()) as { error: { expectedOrigin: string; message: string; receivedOrigin: string } };

        // "cross-origin request rejected" alone sends the reader hunting. The body has
        // to say which origin arrived, which one the worker serves, and the fix.
        expect(body.error.receivedOrigin).toBe("https://evil.example.com");
        expect(body.error.expectedOrigin).toBe("https://api.example.com");
        expect(body.error.message).toContain("security.csrf.trustedOrigins");
        expect(body.error.message).toContain("dev proxy");
    });

    it("exempts safe methods, bearer/no-cookie requests, and disabled csrf", () => {
        expect.hasAssertions();

        expect(enforceOrigin(httpsRequest({ method: "GET", headers: { cookie: "s=1", origin: "https://evil.example.com" } }), resolved)).toBeUndefined();
        expect(
            enforceOrigin(httpsRequest({ method: "POST", headers: { authorization: "Bearer x", origin: "https://evil.example.com" } }), resolved),
        ).toBeUndefined();
        expect(
            enforceOrigin(httpsRequest({ method: "POST", headers: { cookie: "s=1", origin: "https://evil.example.com" } }), resolveSecurity({ csrf: false })),
        ).toBeUndefined();
    });

    it("blocks an unsafe cookie request with no Origin or Referer", () => {
        expect.hasAssertions();

        const blocked = enforceOrigin(httpsRequest({ method: "POST", headers: { cookie: "session=1" } }), resolved);

        expect(blocked?.status).toBe(403);
    });

    it("does NOT treat a wildcard CORS allowlist as CSRF-trusted", () => {
        expect.hasAssertions();

        // A `*` CORS allowlist means "any origin may read my non-credentialed
        // responses" — it must NOT confer CSRF trust for state-changing requests.
        const wildcard = resolveSecurity({ cors: { allowedOrigins: ["*"] } });
        const blocked = enforceOrigin(httpsRequest({ method: "POST", headers: { cookie: "session=1", origin: "https://evil.example.com" } }), wildcard);

        expect(blocked?.status).toBe(403);
    });

    it("trusts an explicit (non-wildcard) CORS origin for CSRF", () => {
        expect.hasAssertions();

        const explicit = resolveSecurity({ cors: { allowedOrigins: ["https://partner.example.com"] } });
        const ok = enforceOrigin(httpsRequest({ method: "POST", headers: { cookie: "session=1", origin: "https://partner.example.com" } }), explicit);

        expect(ok).toBeUndefined();
    });
});

/**
 * The dev-proxy shape: the browser loads the app from the dev server (`:3000`),
 * which proxies to wrangler (`:8787`). With `changeOrigin` the two ports differ, so
 * a strict same-origin rule rejects the cookie-bearing WS upgrade and the app hangs
 * on its loading state with no diagnosis.
 */
/* eslint-disable sonarjs/no-clear-text-protocols -- plain-http loopback URLs ARE the subject under test; the exemption only applies to them */
describe("enforceOrigin — loopback dev exemption", () => {
    const localRequest = (headers: Record<string, string>): Request => new Request("http://localhost:8787/_lunora/rpc", { headers, method: "POST" });

    it("trusts a loopback origin when the worker itself serves on loopback", () => {
        expect.assertions(3);

        const resolved = resolveSecurity(undefined);

        expect(enforceOrigin(localRequest({ cookie: "s=1", origin: "http://localhost:3000" }), resolved)).toBeUndefined();
        expect(enforceOrigin(localRequest({ cookie: "s=1", origin: "http://127.0.0.1:5173" }), resolved)).toBeUndefined();
        expect(enforceOrigin(localRequest({ cookie: "s=1", origin: "http://[::1]:3210" }), resolved)).toBeUndefined();
    });

    it("does NOT loosen a deployed worker — the exemption needs a loopback self origin", () => {
        expect.assertions(1);

        const resolved = resolveSecurity(undefined);
        const blocked = enforceOrigin(httpsRequest({ method: "POST", headers: { cookie: "s=1", origin: "http://localhost:3000" } }), resolved);

        expect(blocked?.status).toBe(403);
    });

    it("rejects a non-loopback origin even when the worker is local", () => {
        expect.assertions(1);

        const resolved = resolveSecurity(undefined);
        const blocked = enforceOrigin(localRequest({ cookie: "s=1", origin: "https://evil.example.com" }), resolved);

        expect(blocked?.status).toBe(403);
    });

    it("rejects a public *.localhost hostname that only looks local", () => {
        expect.assertions(1);

        // `evil.localhost` can be pointed at by public DNS — only the three canonical
        // loopback spellings count.
        const resolved = resolveSecurity(undefined);
        const blocked = enforceOrigin(localRequest({ cookie: "s=1", origin: "http://evil.localhost" }), resolved);

        expect(blocked?.status).toBe(403);
    });

    it("honors allowLoopback: false for a hardened local setup", () => {
        expect.assertions(1);

        const resolved = resolveSecurity({ csrf: { allowLoopback: false } });
        const blocked = enforceOrigin(localRequest({ cookie: "s=1", origin: "http://localhost:3000" }), resolved);

        expect(blocked?.status).toBe(403);
    });
});

describe("the headers a worker adds to its responses", () => {
    const ORIGIN = "https://app.example.com";
    const context = { passThroughOnException: () => undefined, waitUntil: () => undefined };
    const shardDO: ShardNamespaceLike = {
        get: () => {
            return { fetch: async () => Response.json({ result: null }, { headers: { vary: "accept" } }) };
        },
        idFromName: (name) => name,
    };

    it("sets them once on an RPC answer", async () => {
        expect.assertions(5);

        const worker = createWorker({ security: { cors: { allowedOrigins: [ORIGIN] } }, shardDO });
        const response = await worker.fetch(
            httpsRequest({ body: JSON.stringify({ args: {}, functionPath: "users:get" }), headers: { origin: ORIGIN }, method: "POST" }),
            {},
            context,
        );

        expect(response.status).toBe(200);
        expect(response.headers.get("x-content-type-options")).toBe("nosniff");
        expect(response.headers.get("access-control-allow-origin")).toBe(ORIGIN);
        expect(response.headers.get("vary")?.toLowerCase()).toBe("accept, origin");
        await expect(response.json()).resolves.toStrictEqual({ result: null });
    });

    it("stamps the shard's own answer, or a copy of one with immutable headers", async () => {
        expect.assertions(5);

        const answering = async (answer: Response): Promise<Response> => {
            const worker = createWorker({
                shardDO: {
                    get: () => {
                        return { fetch: async () => answer };
                    },
                    idFromName: (name) => name,
                },
            });

            return worker.fetch(httpsRequest({ body: JSON.stringify({ args: {}, functionPath: "users:get" }), method: "POST" }), {}, context);
        };
        const built = Response.json({ result: null }, { headers: { "x-lunora-error-detail": "internal" } });
        const fetched = await fetch("data:application/json,{}");

        expect(() => {
            fetched.headers.set("x-test", "1");
        }).toThrow(TypeError);

        const stamped = await answering(built);
        const copy = await answering(fetched);

        expect(stamped).toBe(built);
        expect(stamped.headers.has("x-lunora-error-detail")).toBe(false);
        expect(copy.headers.get("x-lunora-default-shard")).toBe(stamped.headers.get("x-lunora-default-shard"));
        await expect(copy.json()).resolves.toStrictEqual({});
    });

    it("leaves a response the app holds on to as it was", async () => {
        expect.assertions(3);

        const shared = new Response(null, { status: 204 });
        const worker = createWorker({ httpRouter: { fetch: async () => shared }, security: { cors: { allowedOrigins: [ORIGIN] } }, shardDO });
        const response = await worker.fetch(httpsRequest({ headers: { origin: ORIGIN }, url: "https://api.example.com/ping" }), {}, context);

        expect(response.headers.get("access-control-allow-origin")).toBe(ORIGIN);
        expect(response).not.toBe(shared);
        expect([...shared.headers]).toStrictEqual([]);
    });
});
