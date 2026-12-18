/**
 * Client halves of `oauthProvider` and `oauthDeviceAuthorization` from
 * `@lunora/auth/plugins/oauth-provider`.
 *
 * Needs `@better-auth/oauth-provider`, an optional peer of `@lunora/auth`. Install it at the same version as your
 * `better-auth`: a plugin built for a newer core fails to link against an older one.
 *
 * ```sh
 * pnpm add "@better-auth/oauth-provider@<your better-auth version>"
 * ```
 */
export { oauthDeviceAuthorizationClient, oauthProviderClient } from "@better-auth/oauth-provider/client";
