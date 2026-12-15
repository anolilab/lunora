/**
 * The RLS grant the rate limiter's store needs on `ratelimit_buckets` — added by
 * `lunora add ratelimit`.
 *
 * On a `.rls("required")` schema the `ctx.db` a limiter is built from must already carry
 * these: put `.use(rls(ratelimitPolicies))` (or these policies inside your own `rls([...])`
 * list) BEFORE `ratelimit.middleware` or `rateLimit(...)`, or the store is refused the table.
 *
 * Deliberately not scoped to the caller: a bucket key is the limit name joined to a sub-key the
 * procedure derives (a user id, an IP, a team), the store's sweep reads and deletes other callers'
 * expired buckets, and no procedure returns bucket rows. Attach these only to procedures whose
 * code reaches the table through the limiter.
 *
 * A file of its own rather than an export of `./schema`: `lunora add` never rewrites an existing
 * schema file, so an upgraded `./index` importing it from there would break every earlier install.
 */
import { definePolicies, definePolicy } from "lunorash/server";

export const ratelimitPolicies = definePolicies([
    definePolicy({ on: "read", table: "ratelimit_buckets", when: () => true }),
    definePolicy({ on: "insert", table: "ratelimit_buckets", when: () => true }),
    definePolicy({ on: "update", table: "ratelimit_buckets", when: () => true }),
    definePolicy({ on: "delete", table: "ratelimit_buckets", when: () => true }),
]);
