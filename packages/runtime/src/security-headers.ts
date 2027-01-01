/**
 * Secure-by-default HTTP edge for the Lunora worker.
 *
 * The worker's top-level `fetch` (see `./create-worker`) is the choke point every
 * response the Worker produces passes through — RPC, auth, admin, `httpRoute`
 * handlers, and the SSR fallback alike. A static asset hit never reaches it:
 * Cloudflare serves the file without running the Worker, so the build writes the
 * same default headers into the assets' `_headers` file instead (see
 * `@lunora/config`'s `asset-headers`). This module supplies what is applied here:
 * `decorateResponse` adds baseline security headers plus, for allowed
 * cross-origin requests, the matching `Access-Control-Allow-*` headers (never
 * overwriting a header the inner handler set); `handleCorsPreflight` answers
 * `OPTIONS` preflights for allowlisted origins; `enforceOrigin` is a CSRF guard
 * that rejects state-changing, cookie-authenticated requests from untrusted
 * origins.
 *
 * Every layer is on by default and individually disable-able through the
 * `SecurityOptions` passed to `createWorker`. Resolution (`resolveSecurity`) is
 * pure and platform-agnostic — it touches only the global `Request`/`Response`/
 * `Headers`/`URL`, so it unit-tests under plain Node without workerd.
 */

import { isEnvDisabled, isEnvEnabled } from "../../../shared/env-flag";
import type { ResolvedSecurityHeaders, SecurityHeadersOptions } from "../../../shared/security-headers";
import { effectiveSecurityHeaders, parseSecurityHeaders, resolveSecurityHeaders } from "../../../shared/security-headers";
import { LunoraError } from "./errors";

/** CORS allowlist. Cross-origin is denied unless an origin matches. */
interface CorsOptions {
    /** Echo `Access-Control-Allow-Credentials: true`. Incompatible with a `*` allowlist. */
    allowCredentials?: boolean;

    /**
     * Extra request headers permitted on the actual request (preflight
     * `Allow-Headers`). Always added to the headers `@lunora/client` sends on
     * its own, which cannot be removed.
     */
    allowedHeaders?: string[];
    /** Methods permitted cross-origin (preflight `Allow-Methods`). */
    allowedMethods?: string[];
    /** Allowed origins — an explicit list (`"*"` permitted only without credentials) or a predicate. */
    allowedOrigins: string[] | ((origin: string) => boolean);
    /** Preflight cache lifetime in seconds (`Access-Control-Max-Age`). */
    maxAge?: number;
}

/** Origin/CSRF guard configuration. */
interface CsrfOptions {
    /**
     * Whether a loopback `Origin` is trusted **when the worker itself is serving on
     * loopback**. Defaults to `true`.
     *
     * This is the local-development shape: the browser loads the app from the dev
     * server on `localhost:3000` which proxies `/_lunora` to wrangler on
     * `localhost:8787`. With `changeOrigin`, the worker sees its own URL as
     * `:8787` while the browser's `Origin` stays `:3000`, so the two don't match and
     * the cookie-bearing WS upgrade is rejected — the app then hangs on its loading
     * state with no clue why. Both ends are loopback, so nothing cross-site can
     * reach them.
     *
     * It cannot loosen production: the exemption requires the worker's OWN origin to
     * be loopback, which a deployed worker's never is. Set `false` for a hardened
     * local setup that wants the strict same-origin rule.
     */
    allowLoopback?: boolean;
    /** Extra origins (beyond same-origin and the CORS allowlist) accepted on unsafe cookie requests. */
    trustedOrigins?: string[];
}

/**
 * The `security` option on `createWorker`. Every field is optional and defaults
 * to a secure posture; set a field to `false` to opt out of that layer.
 */
interface SecurityOptions {
    /** CORS. Defaults to **deny cross-origin**; supply an allowlist to permit specific origins. `false` disables CORS handling. */
    cors?: CorsOptions | false;
    /** CSRF/origin guard for unsafe, cookie-authenticated requests. `true`/object = on (default), `false` = off. */
    csrf?: boolean | CsrfOptions;
    /** Baseline security response headers. `true`/object = on (default), `false` = off. */
    headers?: boolean | SecurityHeadersOptions;
}

interface ResolvedCors {
    allowCredentials: boolean;
    allowedHeaders: string[];
    allowedMethods: string[];
    enabled: boolean;
    isAllowed: (origin: string) => boolean;

    /**
     * Like {@link ResolvedCors.isAllowed} but NEVER satisfied by a wildcard `*`
     * allowlist — an origin counts only when matched by an explicit, non-wildcard
     * rule (a named origin in the list, or a custom predicate the developer
     * wrote). Used by the CSRF guard: a wildcard CORS allowlist means "any origin
     * may read my non-credentialed responses", which must NOT be conflated with
     * "I trust any origin to make authenticated state changes".
     */
    isExplicitlyAllowed: (origin: string) => boolean;
    maxAge: number;
}

interface ResolvedCsrf {
    allowLoopback: boolean;
    enabled: boolean;
    trustedOrigins: string[];
}

/** Normalized, ready-to-apply security configuration. */
interface ResolvedSecurity {
    cors: ResolvedCors;
    csrf: ResolvedCsrf;
    headers: ResolvedSecurityHeaders;
}

/**
 * Request headers a cross-origin caller may send by default.
 *
 * This is the allowlist the preflight intersects against, with no wildcard, so
 * every header `@lunora/client` attaches on its own has to be here — a browser
 * blocks the whole request over one unlisted name. That makes the list part of
 * the client's wire contract, not a security knob to trim: each entry is a
 * header the SDK sends unprompted, and omitting one breaks exactly the apps
 * that configure `security.cors` (i.e. those on a separate frontend domain).
 */
const DEFAULT_CORS_HEADERS = [
    "Authorization",
    "Content-Type",
    // The browser's own SSE reconnect and `connectLiveStream` resume send this
    // unprompted; without it a cross-origin resume fails at the preflight.
    "Last-Event-ID",
    "X-D1-Bookmark",
    // A mutation's change-feed baseline, sent once a live query on its shard has a cursor.
    "X-Lunora-Base-Seq",
    "X-Lunora-Client-Id",
    // A direct mutation's position in its client's ordering stream; sent cross-origin like the client id.
    "X-Lunora-Client-Order",
    "X-Lunora-Client-Order-Base",
    "X-Lunora-Client-Order-Incarnation",
    "X-Lunora-Client-Seq",
    // Sent with every custom-mutator push, so a shard that swept the client's row can resume it.
    "X-Lunora-Client-Watermark",
    // Sent on replayed offline writes under a cookie session; see
    // `assertExpectedSubject` in `create-worker.ts`.
    "X-Lunora-Expect-Subject",
    "X-Lunora-Min-Seq",
    "X-Lunora-Mutation-Id",
    // The REST surface's documented header form of `?shardKey=` (`rest-routes.ts`
    // reads it). Omitted, a browser SPA on an allowlisted origin that picked the
    // header over the query parameter was blocked at preflight.
    "X-Lunora-Shard-Key",
];

const DEFAULT_CORS_METHODS = ["DELETE", "GET", "HEAD", "PATCH", "POST", "PUT", "QUERY"];

/**
 * Methods that never mutate state and so are exempt from the CSRF/origin guard. `QUERY` is safe too, but it
 * carries a body a handler may act on, and keeping it guarded costs a same-origin caller nothing.
 */
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

const resolveCors = (input: CorsOptions | false | undefined): ResolvedCors => {
    const disabled: ResolvedCors = {
        allowCredentials: false,
        allowedHeaders: DEFAULT_CORS_HEADERS,
        allowedMethods: DEFAULT_CORS_METHODS,
        enabled: false,
        isAllowed: () => false,
        isExplicitlyAllowed: () => false,
        maxAge: 600,
    };

    if (input === undefined || input === false) {
        return disabled;
    }

    const allowCredentials = input.allowCredentials ?? false;
    const origins = input.allowedOrigins;

    let isAllowed: (origin: string) => boolean;
    let isExplicitlyAllowed: (origin: string) => boolean;

    if (typeof origins === "function") {
        // A custom predicate is an explicit developer decision, so it counts for CSRF
        // trust in both directions.
        //
        // Wrapped ONCE here rather than at the three consumers (preflight, header
        // reflection, and the CSRF trusted-origin decision), all of which test it
        // truthily. It is app code: a predicate written as `origins.indexOf(o)` or
        // `TRUSTED.find(...)` returns a number or an object, and every non-`true`
        // truthy value would allow the origin.
        const allowsOrigin = (origin: string): boolean => (origins(origin) as unknown) === true;

        isAllowed = allowsOrigin;
        isExplicitlyAllowed = allowsOrigin;

        // A predicate bypasses the array path's wildcard+credentials guard, and it
        // is also assigned to `isExplicitlyAllowed` above — meaning the CSRF and
        // WebSocket origin checks trust it even when CORS credentials are off. An
        // over-broad predicate (e.g. `() => true`, or a loose `endsWith`) therefore
        // admits cookie-bearing form posts and WS upgrades from any origin — and,
        // with `allowCredentials: true`, additionally reflects any Origin with
        // credentials (the exact combo the array path forbids at construction).
        // We can't statically prove a predicate is safe, so warn loudly either way.
        const credentialsNote = allowCredentials ? " AND reflects matching origins with credentials (`allowCredentials: true`)" : "";

        // eslint-disable-next-line no-console -- surface a security-sensitive CORS configuration at construction
        console.warn(
            `@lunora/runtime: security.cors uses a custom \`allowedOrigins\` predicate. It is trusted by the CSRF and WebSocket origin checks${credentialsNote} — ensure it matches ONLY trusted origins by exact equality; an over-broad predicate (e.g. \`() => true\`, or \`endsWith\`/\`includes\` checks) defeats the allowlist.`,
        );
    } else {
        if (origins.includes("*") && allowCredentials) {
            throw new LunoraError(
                '@lunora/runtime: security.cors cannot combine a wildcard origin ("*") with allowCredentials: true — browsers reject it and it defeats the allowlist.',
            );
        }

        // A list-based allowlist counts ONLY for the non-wildcard entries it names
        // (a `*` entry never confers CSRF trust for state-changing requests).
        isAllowed = (origin: string): boolean => origins.includes("*") || origins.includes(origin);
        isExplicitlyAllowed = (origin: string): boolean => origins.includes(origin);
    }

    return {
        allowCredentials,
        // An app's list ADDS to the SDK's own headers rather than replacing
        // them: each default is one `@lunora/client` sends unprompted, and a
        // custom list written before one of them existed fails that request's
        // preflight — which the client can only read as a network error.
        allowedHeaders: [...new Set([...DEFAULT_CORS_HEADERS, ...(input.allowedHeaders ?? [])])],
        allowedMethods: input.allowedMethods ?? DEFAULT_CORS_METHODS,
        enabled: true,
        isAllowed,
        isExplicitlyAllowed,
        maxAge: input.maxAge ?? 600,
    };
};

const resolveCsrf = (input: boolean | CsrfOptions | undefined): ResolvedCsrf => {
    if (input === false) {
        return { allowLoopback: false, enabled: false, trustedOrigins: [] };
    }

    const options: CsrfOptions = input === undefined || input === true ? {} : input;

    return { allowLoopback: options.allowLoopback ?? true, enabled: true, trustedOrigins: options.trustedOrigins ?? [] };
};

/**
 * Build a {@link CorsOptions} from the deployment env when CORS isn't configured
 * in code. `LUNORA_ALLOWED_ORIGINS` is a comma-separated allowlist (a single `*`
 * permits any origin); `LUNORA_CORS_ALLOW_CREDENTIALS` echoes credentials.
 * Returns `undefined` when no allowlist is set, so the secure deny-by-default
 * stands.
 *
 * Unlike the code path (which throws on a wildcard paired with credentials, a
 * developer error worth failing fast), an env-driven wildcard+credentials is
 * **sanitized** to wildcard-without-credentials rather than thrown — the
 * combination is already rejected at build time by `@lunora/config` and flagged
 * by the DO security audit, and a throw here would 500 every request on a live
 * worker. Degrading to the safe interpretation keeps the deployment serving.
 * @returns the parsed CORS options, or `undefined` when no allowlist is configured.
 */
const parseEnvCors = (env: Record<string, unknown> | undefined): CorsOptions | undefined => {
    const raw = env?.["LUNORA_ALLOWED_ORIGINS"];

    if (typeof raw !== "string") {
        return undefined;
    }

    const allowedOrigins = raw
        .split(",")
        .map((origin) => origin.trim())
        .filter((origin) => origin.length > 0);

    if (allowedOrigins.length === 0) {
        return undefined;
    }

    const wildcard = allowedOrigins.includes("*");
    const allowCredentials = !wildcard && isEnvEnabled(env?.["LUNORA_CORS_ALLOW_CREDENTIALS"]);

    return { allowCredentials, allowedOrigins };
};

/**
 * Normalize the public {@link SecurityOptions} into the resolved form the
 * request path applies. Pure — throws only on an invalid combination (wildcard
 * CORS + credentials) so the misconfiguration surfaces at worker construction
 * rather than silently shipping an unenforceable policy.
 *
 * `env` supplies the deployment-level security vars: `LUNORA_SECURITY_HEADERS` /
 * `LUNORA_SECURITY_CSRF` opt out of those layers (set either to `off`/`false`/`0`),
 * and `LUNORA_ALLOWED_ORIGINS` / `LUNORA_CORS_ALLOW_CREDENTIALS` configure CORS
 * when it isn't set in code. **Code config wins** — an explicit `security.*` in
 * {@link SecurityOptions} overrides the matching env knob — so the env var only
 * relaxes or fills the secure default.
 *
 * That precedence is exactly why the two can disagree, so pick one place per
 * layer. The Durable Object's security audit (`buildSecurityAudit`) sees only
 * `env` — the DO has no view of what was passed to `createWorker` — so
 * `security: { headers: true }` in code plus an `off` value for
 * `LUNORA_SECURITY_HEADERS` in env leaves the worker applying the headers while the audit reports
 * `security-headers-disabled`, and the same holds for `csrf`. The audit is
 * reporting the deployment var honestly; it is not a claim about the resolved
 * worker. Setting a layer in code means leaving its env var unset.
 */
const resolveSecurity = (security: SecurityOptions | undefined, env?: Record<string, unknown>): ResolvedSecurity => {
    const headers = parseSecurityHeaders(effectiveSecurityHeaders<unknown>(security?.headers, env?.["LUNORA_SECURITY_HEADERS"]));
    const csrf = security?.csrf ?? (isEnvDisabled(env?.["LUNORA_SECURITY_CSRF"]) ? false : undefined);
    const cors = security?.cors ?? parseEnvCors(env);

    // Thrown at construction, like the wildcard-CORS check: a value with a line break would otherwise make `Headers.set`
    // throw on every response, and a typo'd key or value would do nothing without a word.
    if (!headers.ok) {
        throw new LunoraError(`@lunora/runtime: ${headers.problems.join("; ")}`);
    }

    return {
        cors: resolveCors(cors),
        csrf: resolveCsrf(csrf),
        headers: resolveSecurityHeaders(headers.value),
    };
};

/** Hostnames that can only ever be the local machine. */
const LOOPBACK_HOSTNAMES = new Set(["127.0.0.1", "[::1]", "localhost"]);

/**
 * Whether `origin` addresses the local machine. Matches `localhost`, IPv4
 * `127.0.0.1`, and IPv6 `[::1]` on any port/scheme.
 *
 * Deliberately narrow: a `*.localhost` subdomain or any other 127/8 address is NOT
 * matched, because those can be pointed at by public DNS and are a known way to
 * smuggle a "local" origin. Only the three canonical spellings count.
 */
const isLoopbackOrigin = (origin: string): boolean => {
    try {
        return LOOPBACK_HOSTNAMES.has(new URL(origin).hostname);
    } catch {
        return false;
    }
};

/**
 * Origin component of a URL string (e.g. a `Referer`), or `undefined` if unparseable.
 */
const originOf = (value: string | null): string | undefined => {
    if (!value) {
        return undefined;
    }

    try {
        return new URL(value).origin;
    } catch {
        return undefined;
    }
};

/**
 * Whether `origin` is same-origin, an explicitly trusted CSRF origin, or matched
 * by an **explicit, non-wildcard** CORS rule.
 *
 * A wildcard CORS allowlist (`*`) deliberately does NOT confer CSRF trust here:
 * "any origin may read my non-credentialed responses" is not "I trust any origin
 * to make authenticated state changes for my logged-in users". Use
 * `cors.isExplicitlyAllowed`, which never matches via a `*` entry, so a wildcard
 * CORS config cannot silently defeat the CSRF guard.
 */
const isTrustedOrigin = (origin: string, selfOrigin: string, resolved: ResolvedSecurity): boolean => {
    if (origin === selfOrigin) {
        return true;
    }

    if (resolved.csrf.trustedOrigins.includes(origin)) {
        return true;
    }

    // Dev-proxy exemption: both ends on loopback. Gated on the worker's OWN origin
    // being loopback too, so a deployed worker (whose origin never is) cannot reach
    // this branch. See `CsrfOptions.allowLoopback`.
    if (resolved.csrf.allowLoopback && isLoopbackOrigin(selfOrigin) && isLoopbackOrigin(origin)) {
        return true;
    }

    return resolved.cors.enabled && resolved.cors.isExplicitlyAllowed(origin);
};

/**
 * The 403 body for a rejected origin.
 *
 * Names the origin received, the origin expected, and the knob that fixes it.
 */
const forbiddenOriginResponse = (what: string, received: string | undefined, selfOrigin: string): Response =>
    Response.json(
        {
            error: {
                code: "FORBIDDEN_ORIGIN",
                expectedOrigin: selfOrigin,
                message:
                    `${what} rejected: Origin ${received === undefined ? "was missing" : `"${received}"`} is not trusted (this worker serves "${selfOrigin}"). ` +
                    "Add it to `security.csrf.trustedOrigins` (or LUNORA_ALLOWED_ORIGINS) if it is yours. " +
                    "Behind a dev proxy this usually means the proxy rewrote the host: keep both ends on loopback, or list the dev-server origin.",
                receivedOrigin: received,
            },
        },
        { status: 403 },
    );

/**
 * CSRF defense: reject an unsafe (state-changing), **cookie-authenticated**
 * request whose `Origin`/`Referer` is neither same-origin nor allowlisted.
 *
 * Scoped deliberately to cookie-bearing browser requests — the only vector a
 * cross-site forgery can ride, since a browser auto-attaches cookies but never a
 * bearer token or custom header. Bearer/server-to-server traffic (no `Cookie`)
 * is exempt, as are safe methods. Returns a `403` `Response` to short-circuit,
 * or `undefined` when the request may proceed.
 */
const enforceOrigin = (request: Request, resolved: ResolvedSecurity): Response | undefined => {
    if (!resolved.csrf.enabled || SAFE_METHODS.has(request.method) || !request.headers.get("cookie")) {
        return undefined;
    }

    const selfOrigin = new URL(request.url).origin;
    const source = originOf(request.headers.get("origin")) ?? originOf(request.headers.get("referer"));

    if (source !== undefined && isTrustedOrigin(source, selfOrigin, resolved)) {
        return undefined;
    }

    return forbiddenOriginResponse("cross-origin state-changing request", source, selfOrigin);
};

/**
 * CSRF defense for the WebSocket upgrade (Cross-Site WebSocket Hijacking).
 *
 * A WS handshake is an HTTP `GET`, so {@link enforceOrigin}'s safe-method
 * exemption never fires for it — yet the browser auto-attaches the session
 * cookie to the handshake and WebSocket connections are NOT governed by
 * CORS/SOP. Without an explicit `Origin` check any page can open
 * `wss://app/_lunora/ws`, authenticate as the logged-in victim, and read the
 * victim's live queries + issue mutations as them. This guard closes that hole.
 *
 * Scoped to cookie-bearing upgrades — the only vector CSWSH can ride (a browser
 * attaches cookies but never a bearer token). Bearer/token/server-to-server
 * upgrades (no `Cookie`) are exempt. A browser ALWAYS sends `Origin` on a WS
 * handshake, so a missing/untrusted `Origin` on a cookie-bearing upgrade fails
 * closed (mirrors {@link enforceOrigin}).
 * @returns a `403` Response when the upgrade origin is untrusted, or `undefined` when it is allowed.
 */
const enforceWebSocketOrigin = (request: Request, resolved: ResolvedSecurity): Response | undefined => {
    if (!resolved.csrf.enabled || !request.headers.get("cookie")) {
        return undefined;
    }

    const selfOrigin = new URL(request.url).origin;
    const source = originOf(request.headers.get("origin"));

    if (source !== undefined && isTrustedOrigin(source, selfOrigin, resolved)) {
        return undefined;
    }

    return forbiddenOriginResponse("cross-origin websocket upgrade", source, selfOrigin);
};

/**
 * Response headers a cross-origin caller may READ.
 *
 * A browser hides every response header except the CORS-safelisted ones unless
 * it is named here, and `response.headers.get(...)` then returns `null` with no
 * error anywhere. That failure is silent by construction, so this list is not a
 * policy knob: it is exactly the set of headers `@lunora/client` reads back,
 * and a header the SDK consumes but that is missing here does not break loudly
 * — it degrades the guarantee the header exists to provide.
 *
 * `x-d1-bookmark` carries D1 read-your-writes; `x-lunora-shard-key` is the
 * canonical shard a dispatch resolved to, which the client keys its replica
 * bookmark by; `x-lunora-edge-cache` is the REST edge-cache hit indicator, which
 * the docs tell callers to read and a browser could not otherwise see;
 * `accept-query` names the body type a `QUERY` route accepts on its 415.
 */
const DEFAULT_CORS_EXPOSED_HEADERS = [
    "Accept-Query",
    "X-D1-Bookmark",
    "X-Lunora-Default-Shard",
    "X-Lunora-Edge-Cache",
    // A live connect's id: a cross-origin `connectLiveStream` scopes every control call to it.
    "X-Lunora-Live-Connection",
    "X-Lunora-Shard-Key",
];

/** Build the `Access-Control-Allow-*` headers for an allowed cross-origin request. */
const corsResponseHeaders = (origin: string, cors: ResolvedCors): Headers => {
    const headers = new Headers();

    headers.set("access-control-allow-origin", origin);
    headers.set("access-control-expose-headers", DEFAULT_CORS_EXPOSED_HEADERS.join(", "));
    headers.append("vary", "Origin");

    if (cors.allowCredentials) {
        headers.set("access-control-allow-credentials", "true");
    }

    return headers;
};

/**
 * Answer a CORS preflight (`OPTIONS` carrying `Access-Control-Request-Method`)
 * for an allowlisted origin with a `204`. Returns `undefined` for non-preflight
 * requests, a disabled CORS layer, or a disallowed origin — letting the request
 * fall through to normal routing.
 */
const handleCorsPreflight = (request: Request, resolved: ResolvedSecurity): Response | undefined => {
    if (!resolved.cors.enabled || request.method !== "OPTIONS") {
        return undefined;
    }

    const origin = request.headers.get("origin");

    if (!origin || !request.headers.get("access-control-request-method") || !resolved.cors.isAllowed(origin)) {
        return undefined;
    }

    const headers = corsResponseHeaders(origin, resolved.cors);
    const requested = request.headers.get("access-control-request-headers");

    headers.set("access-control-allow-methods", resolved.cors.allowedMethods.join(", "));

    // Enforce the configured allowlist rather than echoing the browser's
    // requested headers verbatim: intersect the requested list against
    // `allowedHeaders` case-insensitively (preserving the requested casing),
    // so a client can never widen the advertised set beyond what the developer
    // permitted. `allowedHeaders` has no wildcard support, so none is honored.
    let allowedHeaders: string;

    if (requested === null) {
        allowedHeaders = resolved.cors.allowedHeaders.join(", ");
    } else {
        const permitted = new Set(resolved.cors.allowedHeaders.map((name) => name.toLowerCase()));

        allowedHeaders = requested
            .split(",")
            .map((name) => name.trim())
            .filter((name) => name.length > 0 && permitted.has(name.toLowerCase()))
            .join(", ");
    }

    headers.set("access-control-allow-headers", allowedHeaders);
    headers.set("access-control-max-age", String(resolved.cors.maxAge));

    // eslint-disable-next-line unicorn/no-null -- the Fetch API requires `null` (not `undefined`) for an empty 204 body
    return new Response(null, { headers, status: 204 });
};

const isHtmlResponse = (response: Response): boolean => (response.headers.get("content-type") ?? "").toLowerCase().includes("text/html");

/** Set `name` only if the response doesn't already carry it — inner handlers win. */
const setIfAbsent = (headers: Headers, name: string, value: string): void => {
    if (!headers.has(name)) {
        headers.set(name, value);
    }
};

/** Layer the baseline security headers onto `headers`, respecting per-header opt-outs. */
const applyBaselineHeaders = (headers: Headers, request: Request, response: Response, config: ResolvedSecurityHeaders): void => {
    // HSTS is meaningful only over HTTPS; sending it on `http://localhost` would
    // pin dev to HTTPS and break local development.
    if (config.hsts !== undefined && request.url.startsWith("https:")) {
        setIfAbsent(headers, "strict-transport-security", config.hsts);
    }

    setIfAbsent(headers, "x-content-type-options", "nosniff");

    if (config.frameOptions !== undefined) {
        setIfAbsent(headers, "x-frame-options", config.frameOptions);
    }

    if (config.referrerPolicy !== undefined) {
        setIfAbsent(headers, "referrer-policy", config.referrerPolicy);
    }

    if (config.permissionsPolicy !== undefined) {
        setIfAbsent(headers, "permissions-policy", config.permissionsPolicy);
    }

    if (config.coop !== undefined) {
        setIfAbsent(headers, "cross-origin-opener-policy", config.coop);
    }

    if (config.csp !== undefined) {
        // HTML responses get the (possibly conservative) HTML policy; everything else gets the strict one.
        setIfAbsent(headers, "content-security-policy", isHtmlResponse(response) ? config.csp.htmlValue : config.csp.value);
    }
};

/** Layer the `Access-Control-Allow-*` headers onto `headers` for an allowed origin. */
const applyCorsHeaders = (headers: Headers, request: Request, cors: ResolvedCors): void => {
    const origin = request.headers.get("origin");

    if (!origin || !cors.isAllowed(origin)) {
        return;
    }

    for (const [name, value] of corsResponseHeaders(origin, cors).entries()) {
        if (name === "vary") {
            headers.append("vary", value);
        } else {
            setIfAbsent(headers, name, value);
        }
    }
};

/** Set the baseline and CORS headers a response to `request` carries, keeping any the inner handler already set. */
const applyResponseHeaders = (headers: Headers, request: Request, response: Response, resolved: ResolvedSecurity): void => {
    if (resolved.headers.enabled) {
        applyBaselineHeaders(headers, request, response, resolved.headers);
    }

    if (resolved.cors.enabled) {
        applyCorsHeaders(headers, request, resolved.cors);
    }
};

/** A copy of `response` with `edit` applied to its headers. */
const copyWithHeaders = (response: Response, edit: (headers: Headers) => void): Response => {
    const headers = new Headers(response.headers);

    edit(headers);

    return new Response(response.body, { headers, status: response.status, statusText: response.statusText });
};

/**
 * `response` with `edit` applied to its headers, or a copy of it when they are immutable, as those of a `fetch` result are.
 * For a response that is sent once: one the app keeps to return again would keep the edit.
 */
const withHeaders = (response: Response, edit: (headers: Headers) => void): Response => {
    try {
        edit(response.headers);

        return response;
    } catch (error) {
        // What immutable headers throw, on the first one set, so nothing was applied yet.
        if (!(error instanceof TypeError)) {
            throw error;
        }

        return copyWithHeaders(response, edit);
    }
};

/**
 * Whether headers set on `response` can reach no other request. A body can be sent once, so a response with one is not sent
 * again; one without may be a constant the app returns every time.
 *
 * Bun turns a text body into a stream once `body` is read, and then sends it as one, so it is read only when a content type
 * does not already tell there is a body. A constant with a content type and no body passes that test and keeps the baseline
 * headers, which are the same for every request (but for HSTS, which a browser ignores over http). The CORS ones are not:
 * they name the origin that asked.
 */
const isSentOnce = (response: Response, request: Request, resolved: ResolvedSecurity): boolean => {
    if (response.bodyUsed) {
        return false;
    }

    const variesByOrigin = resolved.cors.enabled && request.headers.has("origin");

    return (!variesByOrigin && response.headers.has("content-type")) || response.body !== null;
};

/**
 * Apply baseline security headers and (for allowed cross-origin requests) CORS
 * headers to an outgoing response, without overwriting anything the inner
 * handler already set.
 *
 * WebSocket upgrade responses (`status 101` / a `webSocket` field) are returned
 * untouched: re-wrapping them in a new `Response` would drop the socket and the
 * hibernation handshake.
 */
const decorateResponse = (response: Response, request: Request, resolved: ResolvedSecurity): Response => {
    // `webSocket` is set on a Cloudflare upgrade Response (absent under Node's
    // undici, where it reads back `undefined`).
    if (response.status === 101 || (response as { webSocket?: unknown }).webSocket) {
        return response;
    }

    const apply = (headers: Headers): void => {
        applyResponseHeaders(headers, request, response, resolved);
    };

    return isSentOnce(response, request, resolved) ? withHeaders(response, apply) : copyWithHeaders(response, apply);
};

export type { CrossOriginOpenerPolicy, SecurityHeadersOptions } from "../../../shared/security-headers";
export type { CorsOptions, CsrfOptions, ResolvedSecurity, SecurityOptions };
export { decorateResponse, enforceOrigin, enforceWebSocketOrigin, handleCorsPreflight, resolveSecurity, withHeaders };
