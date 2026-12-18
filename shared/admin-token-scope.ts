/**
 * The scopes a named admin token can be minted with. A token with no scope can do everything a named token can do,
 * and nothing a scope unlocks. A scope unlocks one narrow surface; the root token is the only thing that unlocks the rest.
 *
 * Not a package: the worker, the shard and the CLI import it by relative path and the bundler inlines it. Keep it
 * zero-dependency.
 */

/**
 * - `migrations`: run the SQL migration files, but only their additive statements (see `@lunora/d1`'s `additiveOnly`).
 * - `remote-dev:write`: commit the writes of a `lunora dev --remote-data <env> --allow-remote-writes` session to the
 *   deployed shards (plan 798). Reading a deployed shard needs no scope; writing to one through a laptop's mutation
 *   code is granted only by name, so a token minted for CI or a dashboard cannot be reused for it.
 * - `studio:live`: mint the short-lived ticket that opens the Studio console's live connection
 *   (`POST /_lunora/admin/ws-token`). The socket it opens can read admin introspection data and nothing else, and it
 *   lapses with the token (revoked, expired) and after a short window, so a host fronting the console needs no root token.
 */
const ADMIN_TOKEN_SCOPES = ["migrations", "remote-dev:write", "studio:live"] as const;

type AdminTokenScope = (typeof ADMIN_TOKEN_SCOPES)[number];

const isAdminTokenScope = (value: unknown): value is AdminTokenScope => ADMIN_TOKEN_SCOPES.some((scope) => scope === value);

export { ADMIN_TOKEN_SCOPES, isAdminTokenScope };
export type { AdminTokenScope };
