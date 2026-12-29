import { onCloudflareEdge } from "../../../shared/on-cloudflare-edge";

/**
 * The caller's IP for a request, or `undefined` when nothing trustworthy says.
 *
 * On the edge ({@link onCloudflareEdge}) `cf-connecting-ip` always wins: the edge
 * stamps it over whatever the client sent. Off the edge nothing overwrites it or
 * `x-forwarded-for`, so by default this resolves NOTHING: an attacker-chosen
 * address is worse than a missing one, because it silently defeats every rate
 * limit keyed on it.
 *
 * `trustedClientIpHeader` (see `WorkerOptions.trustedClientIpHeader`) opts out of
 * that default for an origin behind a proxy that stamps a client address. It is a
 * header name, not a list of proxy addresses as in `@lunora/auth`'s
 * `trustedProxies`, because `fetch` gets no peer address to match. A value with a
 * comma is refused: it is an appended forwarding chain whose leftmost entry is
 * client-written, so only a header the fronting infrastructure REPLACES works.
 *
 * The policy deliberately differs from `@lunora/auth`'s; only the "am I on
 * Cloudflare?" predicate is shared.
 */
// eslint-disable-next-line import/prefer-default-export -- named export: import sites stay uniform (`import { trustedClientIp }`), per the repo's no-default-mixing convention
export const trustedClientIp = (headers: Headers, trustedClientIpHeader: string | undefined): string | undefined => {
    if (onCloudflareEdge()) {
        return headers.get("cf-connecting-ip") ?? undefined;
    }

    if (trustedClientIpHeader === undefined) {
        return undefined;
    }

    const value = headers.get(trustedClientIpHeader)?.trim();

    return value === undefined || value === "" || value.includes(",") ? undefined : value;
};
