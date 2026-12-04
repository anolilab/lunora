/**
 * Turn your app into an OAuth/OpenID Connect provider other apps sign in with
 * (`oauthProvider`), and the OAuth device authorization grant (RFC 8628) for clients
 * with no browser or keyboard (`oauthDeviceAuthorization`). Distinct from
 * `deviceAuthorization` in `@lunora/auth/plugins`, which is the device grant for this
 * app's own sign-in.
 *
 * Needs `@better-auth/oauth-provider`, an optional peer of `@lunora/auth`. Install it at the same version as your
 * `better-auth`: a plugin built for a newer core fails to link against an older one.
 *
 * ```sh
 * pnpm add "@better-auth/oauth-provider@<your better-auth version>"
 * ```
 */
export { oauthDeviceAuthorization, oauthProvider } from "@better-auth/oauth-provider";
