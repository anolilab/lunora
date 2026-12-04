/**
 * Client half of `apiKey` from `@lunora/auth/plugins/api-key`:
 * `authClient.apiKey.create/list/delete`.
 *
 * Needs `@better-auth/api-key`, an optional peer of `@lunora/auth`. Install it at the same version as your
 * `better-auth`: a plugin built for a newer core fails to link against an older one.
 *
 * ```sh
 * pnpm add "@better-auth/api-key@<your better-auth version>"
 * ```
 */
// eslint-disable-next-line import/prefer-default-export -- a subpath entry names its plugin; a default export would not read as one
export { apiKeyClient } from "@better-auth/api-key/client";
