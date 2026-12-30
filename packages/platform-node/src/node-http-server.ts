/**
 * An HTTP listener for a `fetch`-style app worker.
 *
 * The worker's `fetch` is the one entry point a Cloudflare Worker has, so the
 * listener is a thin adapter around it, one per runtime: `./drivers/http.node`
 * and `./drivers/http.bun`.
 *
 * A client that disconnects cancels the response body. That cancel is what
 * tells the shard to drop the subscriber, so it is not optional plumbing.
 */

import startHttpListener from "#http";

import type { NodeHttpServer } from "./drivers/http-types";
import { takeUpgradeClient } from "./node-socket-pair";

/** The origin of a configured public base URL. Only http and https are served, so anything else is a configuration error. */
const publicOrigin = (value: string): string => {
    const url = new URL(value);

    // The scheme only: the full value may carry `user:pass@`, which must not reach an error message or a log.
    if (url.protocol !== "http:" && url.protocol !== "https:") {
        throw new RangeError(`origin must be an http or https URL, got scheme ${url.protocol}`);
    }

    return url.origin;
};

const LOOPBACK_HOST = /^(?:127\.\d+\.\d+\.\d+|::1|localhost)$/;

/** Serve `options.fetch` over HTTP and WebSocket. Resolves once the server is listening. */
export const createNodeHttpServer = async (options: NodeHttpServerOptions): Promise<NodeHttpServer> => {
    const host = options.host ?? "127.0.0.1";
    const configured = options.origin === undefined ? undefined : publicOrigin(options.origin);

    // Without a configured origin, requests resolve to the bound address. Browsers send their own address as `Origin`, so the CSRF check
    // would reject every cookie-bearing POST, and signed URLs would point at a wildcard address. Loopback is exempt: the runtime's
    // allowLoopback default covers it.
    if (configured === undefined && !LOOPBACK_HOST.test(host)) {
        throw new Error(
            `createNodeHttpServer: host "${host}" is not a loopback address, so set origin to the public URL (e.g. https://app.example). ` +
                "Without it, browser requests fail the CSRF origin check and signed URLs point at the bound address.",
        );
    }

    if (options.reusePort === true && process.platform !== "linux") {
        throw new Error(`createNodeHttpServer: several listeners can share one port on Linux only, and this is ${process.platform}`);
    }

    return startHttpListener({
        fetch: options.fetch,
        host,
        origin: configured,
        port: options.port ?? 0,
        reusePort: options.reusePort ?? false,
        takeUpgradeClient,
    });
};

/** Options for {@link createNodeHttpServer}. */
export interface NodeHttpServerOptions {
    /** The app worker's `fetch`, already bound to its env and context. */
    fetch: (request: Request) => Promise<Response> | Response;
    /** Host to bind. Defaults to the loopback interface. */
    host?: string;

    /**
     * The public base URL the app is served at, e.g. `https://app.example`. Every request URL uses its origin, so origin-sensitive
     * behaviour (CSRF, WebSocket origin checks, cookie rules) sees the public scheme behind a TLS proxy. The client's `Host` header is
     * never used. Defaults to the bound `http://host:port`, which is only allowed for a loopback `host`: binding a non-loopback address
     * (e.g. `0.0.0.0` or a LAN IP) without `origin` makes {@link createNodeHttpServer} reject, because browsers would send that address
     * as `Origin` and fail the CSRF check. Set `origin` to the URL users open.
     */
    origin?: string;
    /** Port to bind. `0` (the default) picks a free ephemeral port. */
    port?: number;

    /**
     * Let the other threads of this server listen on the same `port`; the system spreads new connections over them. Linux only,
     * and refused elsewhere: macOS would send every connection to one of them. See `createNodeThreads`.
     */
    reusePort?: boolean;
}

export type { NodeHttpServer } from "./drivers/http-types";
