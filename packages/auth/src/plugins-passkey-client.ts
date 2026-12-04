/**
 * Client half of `passkey` from `@lunora/auth/plugins/passkey`.
 *
 * Needs `@better-auth/passkey`, an optional peer of `@lunora/auth`. Install it at the same version as your
 * `better-auth`: a plugin built for a newer core fails to link against an older one.
 *
 * ```sh
 * pnpm add "@better-auth/passkey@<your better-auth version>"
 * ```
 */
// eslint-disable-next-line import/prefer-default-export -- a subpath entry names its plugin; a default export would not read as one
export { passkeyClient } from "@better-auth/passkey/client";
