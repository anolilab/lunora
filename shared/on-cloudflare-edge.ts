/**
 * Is this process running on Cloudflare's edge?
 *
 * The one question that decides whether `cf-connecting-ip` may be believed.
 * Cloudflare stamps that header on every inbound request, overwriting whatever
 * the client sent — so ON the edge it is the only client-address header a caller
 * cannot write. Anywhere else (a `@lunora/platform-node` process taking direct
 * traffic, a container, a bare host) nothing overwrites it and it is a header
 * like any other: trusting it there lets an attacker rotate
 * `Cf-Connecting-IP: 1.2.3.<n>` for a fresh rate-limit bucket per request, which
 * removes the limit from exactly the traffic it exists to stop, and lets them
 * forge whatever `ctx.ip` reports.
 *
 * workerd sets `navigator.userAgent` to `"Cloudflare-Workers"`; Node and every
 * other host this framework targets do not. Read at call time rather than at
 * module scope so a test can stand the global up, and off `globalThis` with an
 * optional chain because it is absent on older runtimes — where the honest
 * answer is "not Cloudflare", which is also the safe one.
 *
 * There must be exactly ONE definition. What each package then DOES with the
 * answer is its own policy and stays in that package: `@lunora/runtime`'s
 * `trustedClientIp` and `@lunora/auth`'s `trustedProxies` handling differ.
 *
 * Not in `@lunora/platform`: that index is published API, so exporting a sniff at
 * an undocumented workerd detail buys a compatibility obligation, and the package
 * is declarative (types and capability metadata), not live host detection.
 *
 * The vis build cache does not invalidate on `shared/` edits, so a change here
 * needs an explicit rebuild before consumers' `dist/` carries it.
 */
export const onCloudflareEdge = (): boolean => (globalThis as { navigator?: { userAgent?: string } }).navigator?.userAgent === "Cloudflare-Workers";
