/**
 * Client ID Metadata Documents: a client uses an HTTPS URL as its `client_id`, and the
 * authorization server fetches the client's metadata from it instead of requiring
 * registration. This is the client-registration path MCP 2026-07-28 pins
 * (`metadataProfile: "mcp-2026-07-28"`). Opt-in: nothing fetches until you add the
 * plugin. It needs a fetch transport that keeps those fetches on the public internet:
 * `workersCimdFetch()` from `@lunora/auth/cimd/workers` on Cloudflare Workers, the
 * default export of `@lunora/auth/cimd/node` on Node.
 *
 * Needs `@better-auth/cimd`, `@better-auth/oauth-provider`, optional peers of `@lunora/auth`. Install them at the same version as your
 * `better-auth`: a plugin built for a newer core fails to link against an older one.
 *
 * ```sh
 * pnpm add "@better-auth/cimd@<your better-auth version>" "@better-auth/oauth-provider@<your better-auth version>"
 * ```
 */
// eslint-disable-next-line import/prefer-default-export -- a subpath entry names its plugin; a default export would not read as one
export { cimd } from "@better-auth/cimd";
