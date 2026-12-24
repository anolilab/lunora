import type { IncomingMessage } from "node:http";

import { headerValue } from "./transport-guard";

/**
 * `Sec-Fetch-Site` values the studio accepts: a typed URL, bookmark or terminal
 * link (`none`) and the studio's own requests (`same-origin`).
 *
 * `same-site` is refused on purpose. Ports do not count towards a site, so every
 * other dev server on `localhost` is same-site — and Vite's default CORS policy
 * echoes any `localhost` origin into `Access-Control-Allow-Origin`, which lets a
 * page on another port read the token-bearing document and send preflighted JSON
 * to the source-writing endpoints.
 */
const ALLOWED_FETCH_SITES: ReadonlySet<string> = new Set(["none", "same-origin"]);

/**
 * The origin check for the studio: every `/__lunora` request a bundler dev
 * server routes to it, and the local JSON endpoints of either host. Returns a
 * refusal reason, or `undefined` when the request comes from the studio's own
 * origin.
 *
 * `Sec-Fetch-Site` decides when present: the browser sets it and page script
 * cannot, and it stays right when a dev tunnel the developer opted into rewrites
 * `Host`. `Origin` against `Host` is only the fallback for browsers that send no
 * fetch metadata. A request carrying neither (curl, a Node client) is not a
 * browser and passes; the transport guard has already confined it to loopback.
 */
const originRejectionReason = (request: IncomingMessage): string | undefined => {
    const secFetchSite = headerValue(request.headers["sec-fetch-site"]);

    if (secFetchSite !== undefined) {
        return ALLOWED_FETCH_SITES.has(secFetchSite) ? undefined : "cross-origin request rejected";
    }

    const origin = headerValue(request.headers.origin);

    if (origin === undefined) {
        return undefined;
    }

    // `null` comes from sandboxed frames, `file:` and `data:` pages — never from the studio itself.
    if (origin === "null") {
        return "cross-origin request rejected";
    }

    let originHost: string;

    try {
        originHost = new URL(origin).host.toLowerCase();
    } catch {
        return "invalid origin header";
    }

    return originHost === headerValue(request.headers.host) ? undefined : "cross-origin request rejected";
};

export default originRejectionReason;
