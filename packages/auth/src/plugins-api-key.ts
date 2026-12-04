/**
 * Programmatic API keys: non-session credentials a user or service mints for scripts, CI
 * and machine clients, with their own expiry, rate limits and permissions. Wrapped so
 * the admin plane can read where the keys are stored.
 *
 * Needs `@better-auth/api-key`, an optional peer of `@lunora/auth`. Install it at the same version as your
 * `better-auth`: a plugin built for a newer core fails to link against an older one.
 *
 * ```sh
 * pnpm add "@better-auth/api-key@<your better-auth version>"
 * ```
 */
// eslint-disable-next-line import/prefer-default-export -- a subpath entry names its plugin; a default export would not read as one
export { default as apiKey } from "./api-key";
