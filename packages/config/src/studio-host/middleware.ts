import type { IncomingMessage, ServerResponse } from "node:http";

import { probeAgentRulesInstalled } from "../agent-rules";
import { resolveAdminToken } from "./admin-token";
import { ADVISOR_PROCEDURES_ENDPOINT, handleAdvisorProceduresRequest } from "./advisor-procedures-handler";
import { sendStudioAsset, sendStudioDocument } from "./asset-cache";
import { assetContentType, isStandaloneModulePath, loadStudioAssets, readStandaloneAsset, studioAssetsStamp } from "./assets";
import createStudioDocumentCache from "./document-cache";
import originRejectionReason from "./origin-guard";
import { handlePolicyScaffoldRequest, POLICY_SCAFFOLD_ENDPOINT } from "./policy-scaffold-handler";
import renderStudioHtml from "./render-html";
import { handleSchemaEditRequest, SCHEMA_EDIT_ENDPOINT } from "./schema-edit-handler";
import { handleSeedRequest, SEED_ENDPOINT } from "./seed-handler";
import type { LocalEndpointContext, LocalEndpointHandler } from "./serve-json-handler";
import { serveJsonHandler } from "./serve-json-handler";
import { transportRejectionReason } from "./transport-guard";
import type { StudioAssets, StudioRemoteData, WarnLogger } from "./types";

/** Dev-server path the studio SPA is served from. */
const STUDIO_PATH = "/__lunora";
/** Static asset routes the studio document references. */
const STUDIO_SCRIPT_PATH: string = `${STUDIO_PATH}/studio.js`;
const STUDIO_STYLE_PATH: string = `${STUDIO_PATH}/styles.css`;

const TRAILING_SLASH = /\/$/;

/** Maps each local-dev state-changing endpoint path to the handler that serves it. */
const JSON_ENDPOINT_HANDLERS: Readonly<Record<string, LocalEndpointHandler>> = {
    [POLICY_SCAFFOLD_ENDPOINT]: handlePolicyScaffoldRequest,
    [SCHEMA_EDIT_ENDPOINT]: handleSchemaEditRequest,
    [SEED_ENDPOINT]: handleSeedRequest,
    [ADVISOR_PROCEDURES_ENDPOINT]: handleAdvisorProceduresRequest,
};

interface StudioMiddlewareOptions extends LocalEndpointContext {
    /**
     * The dev server's base path as configured (`"/"`, `"/app/"`). The studio's
     * mount moves with it. Defaults to `"/"`.
     */
    base?: string;

    /**
     * Directory holding the `.dev.vars` the admin token is read from, when it is not `projectRoot`: wrangler reads it
     * beside the wrangler config the worker runs (`cloudflare({ configPath })`).
     */
    devVariablesDirectory?: string;

    /**
     * The host's config binds beyond loopback — see {@link isNonLoopbackHost},
     * which both bundler hosts derive this from. Refused outright, on top of the
     * per-request transport check.
     */
    isNonLoopbackBind: boolean;

    logger?: WarnLogger;

    /** Directory holding `lunora/`, and `.dev.vars` unless `devVariablesDirectory` names another. */
    projectRoot: string;

    /** The `lunora dev --remote-data` session this dev server runs under, for the studio's banner. */
    remoteData?: StudioRemoteData;
}

/** Hosts a dev server can be told to bind that stay on this machine. */
const LOOPBACK_BIND_HOSTS: ReadonlySet<unknown> = new Set(["127.0.0.1", "::1", "localhost"]);

/**
 * A dev server's CONFIGURED host asks to bind beyond loopback — `--host`
 * (`true`), `0.0.0.0`, a LAN address. `undefined` means the host was never
 * set, which is the bundler's default and not an intent to expose, whatever
 * that default binds.
 */
const isNonLoopbackHost = (host: unknown): boolean => host !== undefined && host !== false && !LOOPBACK_BIND_HOSTS.has(host);

/** The base-path prefix a dev server serves under: `""` at the root, `"/app"` for `"/app/"`. */
const basePrefixOf = (base: string | undefined): string => (base === undefined || base === "/" ? "" : base.replace(TRAILING_SLASH, ""));

/** Where the studio is mounted under a dev server's `base` — the path a startup banner announces. */
const studioMountPath = (base?: string): string => `${basePrefixOf(base)}${STUDIO_PATH}`;

/**
 * The pathname of a request's `url`, the way every studio host routes on it:
 * query dropped, and dot segments resolved — so `/_lunora/../x` routes as the
 * `/x` it will reach, not as a `/_lunora` path. A url `URL` cannot parse falls
 * back to a plain query strip.
 */
const requestPathname = (url: string): string => {
    try {
        return new URL(url, "http://localhost").pathname;
    } catch {
        const queryIndex = url.indexOf("?");

        return queryIndex === -1 ? url : url.slice(0, queryIndex);
    }
};

/** Response headers a CORS middleware mounted ahead of the studio (Vite's `server.cors`) may already have set. */
const CORS_RESPONSE_HEADERS = ["Access-Control-Allow-Origin", "Access-Control-Allow-Credentials", "Access-Control-Expose-Headers"] as const;

/**
 * Answer a refused studio request with a fixed-text 403. Vite runs its CORS
 * middleware before any plugin's, so a permissive `server.cors` has already put
 * `Access-Control-Allow-Origin` on this response; it is removed so the page that
 * sent the request cannot read even the refusal.
 */
const refuse = (response: ServerResponse, message: string): void => {
    for (const header of CORS_RESPONSE_HEADERS) {
        response.removeHeader(header);
    }

    response.statusCode = 403;
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Content-Type", "text/plain");
    response.end(message);
};

/**
 * Connect-style middleware that serves the static studio at {@link STUDIO_PATH}.
 * Both bundler dev servers mount it — Vite's `server.middlewares` and Rsbuild's
 * — so the studio lives at the same URL whichever one runs the app.
 *
 * Caches the asset bytes but re-reads them when the built files change on disk
 * (compared via {@link studioAssetsStamp}), so a `@lunora/studio` rebuild is
 * picked up live without a dev server restart.
 */
const createStudioMiddleware = (options: StudioMiddlewareOptions): ((request: IncomingMessage, response: ServerResponse, next: () => void) => void) => {
    const { logger, projectRoot } = options;
    const devVariablesDirectory = options.devVariablesDirectory ?? projectRoot;
    const basePrefix = basePrefixOf(options.base);

    let assets: StudioAssets | undefined;
    let assetsStamp: number | undefined;

    // The basepath is fixed, but the admin token the document embeds is not, so
    // the cache re-renders it when `.dev.vars` changes.
    // The probe is awaited before the token is read, so a render that waited on it embeds the token
    // current when it finishes, not one a rotation replaced meanwhile.
    const currentDocument = createStudioDocumentCache(
        devVariablesDirectory,
        async () => {
            const rulesInstalled = await probeAgentRulesInstalled(projectRoot);

            return renderStudioHtml({
                adminToken: resolveAdminToken(devVariablesDirectory),
                advisorProcedures: true,
                basePath: STUDIO_PATH,
                // Loopback-only dev route (it 403s on a non-loopback bind), so the
                // developer owns the data — let them edit rows, run-as a user, and edit
                // the schema by default.
                dataEditable: true,
                remoteData: options.remoteData,
                rulesInstalled,
                runAsIdentity: true,
                schemaEditable: true,
                scriptSrc: STUDIO_SCRIPT_PATH,
                styleHref: STUDIO_STYLE_PATH,
            });
        },
        logger,
    );

    // Serve a static studio asset — the compiled stylesheet, the `studio.js`
    // entry, or one of its on-demand `chunk-*.js` code-split siblings — re-reading
    // from disk when a mid-session `@lunora/studio` rebuild changes the bytes.
    //
    // The entry + stylesheet sit at stable, unhashed URLs, so the browser would
    // heuristically cache them and shadow a picked-up rebuild until a hard-reload
    // (this once masked a fixed render loop behind a stale bundle). Send `no-cache`
    // + a `${file}-${stamp}` ETag so the browser must revalidate: an unchanged
    // asset costs a cheap `304`, a rebuild (new stamp, new chunk names) is always
    // fetched fresh.
    const serveStaticAsset = (pathname: string, request: IncomingMessage, response: ServerResponse): void => {
        const stamp = studioAssetsStamp();

        if (assets === undefined || stamp !== assetsStamp) {
            assets = loadStudioAssets(logger);
            assetsStamp = stamp;
        }

        if (assets === undefined) {
            response.statusCode = 501;
            response.setHeader("Content-Type", "text/plain");
            response.end("Lunora studio assets not found — install and build @lunora/studio.");

            return;
        }

        const isStyle = pathname === STUDIO_STYLE_PATH;
        // Key the ETag on the requested file (not just its kind) so each chunk
        // revalidates independently; the rebuild stamp busts them all at once.
        const fileName = pathname.slice(pathname.lastIndexOf("/") + 1);

        // Shared with the CLI host so the two cannot drift: cache headers, the
        // `304`, and compression all happen there.
        if (isStyle) {
            sendStudioAsset(request, response, assets.styles, "text/css; charset=utf-8", fileName, stamp);

            return;
        }

        // `.js` / `.js.map` under the mount: serve the request's basename from the
        // standalone directory. `readStandaloneAsset` is path-traversal-safe (lone
        // filenames only), so `/__lunora/../../etc/passwd` can't escape it; an
        // unknown name answers 404 rather than the SPA document (which would hand a
        // module request an HTML body).
        const bytes = readStandaloneAsset(fileName);

        if (bytes === undefined) {
            response.statusCode = 404;
            response.setHeader("Content-Type", "text/plain");
            response.end("Not found");

            return;
        }

        sendStudioAsset(request, response, bytes, assetContentType(fileName), fileName, stamp);
    };

    return (request: IncomingMessage, response: ServerResponse, next: () => void): void => {
        // Trailing slash dropped so `/__lunora` and `/__lunora/` both match the mount.
        const requestPath = requestPathname(request.url ?? "").replace(TRAILING_SLASH, "");
        // Accept both spellings: the base-prefixed URL a browser follows from the
        // announced link, and the bare one the studio document's asset URLs use.
        const pathname = basePrefix !== "" && requestPath.startsWith(basePrefix) ? requestPath.slice(basePrefix.length) : requestPath;

        // Own the mount and everything under it (`/__lunora`, `/__lunora/`,
        // `/__lunora/data`, …); anything else passes through.
        if (pathname !== STUDIO_PATH && !pathname.startsWith(`${STUDIO_PATH}/`)) {
            next();

            return;
        }

        // The studio ships admin tooling that assumes the developer is the
        // only consumer — never expose it on a non-loopback bind (`--host`).
        // Two checks: the config-declared host intent (catches `--host`) AND the
        // actual transport (catches middleware-mode public binds, where the dev
        // server's own host is undefined while the embedding server listens
        // publicly, plus DNS rebinding via the Host header).
        if (options.isNonLoopbackBind || transportRejectionReason(request, logger) !== undefined) {
            refuse(response, "Lunora studio is only available on loopback hosts in dev.");

            return;
        }

        // The transport guard proves the request came from this machine, not
        // which page sent it: a page on any site, open in the developer's
        // browser, reaches loopback too. The document embeds the admin token
        // and the JSON endpoints write source files, so only the studio's own
        // origin (or a typed URL) is served — whatever CORS policy the bundler
        // applies to the rest of the dev server.
        if (originRejectionReason(request) !== undefined) {
            refuse(response, "Lunora studio refuses a cross-origin request in dev. Open the studio URL directly in the browser.");

            return;
        }

        // Local state-changing JSON endpoints (schema-edit / policy-scaffold /
        // seed). Origin-gated above; `serveJsonHandler` repeats that check for
        // the CLI host, which has no such middleware, so here only its
        // Content-Type check can still refuse. Never the worker. Intercepted
        // before the SPA fallback so they aren't shadowed. Each runs source
        // writes + codegen (or, for seed, Node-side row generation) so faker and
        // the toolchain stay out of the browser bundle and the worker.
        const jsonHandler = JSON_ENDPOINT_HANDLERS[pathname];

        if (jsonHandler !== undefined) {
            serveJsonHandler(request, response, jsonHandler, projectRoot, {
                apiSpec: options.apiSpec,
                lazyFunctions: options.lazyFunctions,
                schemaDirectory: options.schemaDirectory,
                workerConfigPath: options.workerConfigPath,
            });

            return;
        }

        // Static assets: the stylesheet plus every `.js` / `.js.map` under the
        // mount — the `studio.js` entry and its code-split `chunk-*.js` siblings
        // (an unknown module name 404s inside `serveStaticAsset`). Every other
        // route under the mount is an SPA route and gets the history fallback (the
        // document) below, so a hard load of a deep link like `/__lunora/data`
        // boots the router there.
        if (pathname === STUDIO_STYLE_PATH || isStandaloneModulePath(pathname)) {
            serveStaticAsset(pathname, request, response);

            return;
        }

        // The document embeds the admin token, so it is `no-store` and never
        // carries an ETag — same helper the CLI host serves its document with.
        sendStudioDocument(response, currentDocument());
    };
};

export type { StudioMiddlewareOptions };
export { createStudioMiddleware, isNonLoopbackHost, requestPathname, STUDIO_PATH, STUDIO_SCRIPT_PATH, STUDIO_STYLE_PATH, studioMountPath };
