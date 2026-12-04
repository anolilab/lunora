/**
 * Re-exports of common better-auth plugins, surfaced as Lunora-friendly
 * entry points.
 *
 * better-auth ships a rich plugin ecosystem (organizations, admin /
 * impersonation, magic-link, two-factor, …). Lunora's stance is "thin
 * wrapper" — we don't reimplement the plugins, we just expose them under
 * `@lunora/auth/plugins` so users don't need to know about better-auth's
 * subpath imports.
 *
 * # Optional plugins
 *
 * Everything here needs only `better-auth`. The plugins that come from their own
 * `@better-auth/*` package each have a subpath, so an app installs only the ones it
 * imports: `/plugins/api-key`, `/plugins/cimd`, `/plugins/mcp`, `/plugins/oauth-provider`,
 * `/plugins/passkey` and `/plugins/scim` (client halves at `.../client`).
 *
 * # Wiring
 *
 * ```ts
 * import { createAuth } from "@lunora/auth";
 * import { admin, organization } from "@lunora/auth/plugins";
 *
 * export const auth = createAuth({
 *     database: env.DB,
 *     secret: env.AUTH_SECRET,
 *     plugins: [
 *         organization({ allowUserToCreateOrganization: true }),
 *         admin({ defaultRole: "user" }),
 *     ],
 * });
 *
 * // server-side queries can reach the plugin api via `auth.api.*`:
 * await auth.api.createOrganization({ body: { name: "Acme" }, headers });
 * ```
 *
 * # Lunora integration with `@lunora/server` plugins
 *
 * To surface a better-auth plugin's API under `ctx.auth.<key>` in
 * Lunora procedures, wrap it as a `definePlugin` middleware:
 *
 * ```ts
 * import { definePlugin } from "@lunora/server";
 * import { auth } from "./auth";
 *
 * export const orgPlugin = definePlugin("org", {
 *     middleware: async ({ ctx, next }) => {
 *         const orgApi = auth.api; // typed by better-auth
 *         return next({ ctx: { ...ctx, auth: { ...ctx.auth, org: orgApi } } });
 *     },
 * });
 * ```
 *
 * The auth instance is the source of truth; this module just hands you
 * the plugin factories with a Lunora-namespaced import path.
 */

/**
/**
 * Fills a new session's `activeOrganizationId` from the user's memberships, so an
 * org-scoped app opens on an organization after sign-in. Lunora's own.
 */
export { default as defaultActiveOrganization } from "./default-active-organization";

/**
 * Close self-serve sign-up to invited addresses only: an account is created only
 * for an email an administrator has invited with `createSignUpInvitation`.
 * Declares the `signUpInvitation` table it reads. Lunora's own, not a better-auth
 * re-export.
 */
export type { InviteOnlyOptions, IssuedSignUpInvitation, SignUpInvitation } from "./invite-only";
export { inviteOnly } from "./invite-only";

/**
 * Publish which plugins and social providers this deployment enabled, at
 * `GET {basePath}/ui-config`, so an auth UI configures itself instead of making
 * you restate the list client-side. Lunora's own, not a better-auth re-export.
 */
export type { UiConfigOptions, UiConfigOrganization, UiConfigPayload } from "./ui-config";
export { uiConfig } from "./ui-config";

// RFC 6750 step-up: the insufficient-scope failure a protected MCP handler throws
// so `requireMcpAuth` answers 403 with a `WWW-Authenticate` challenge naming the
// missing scopes. `createAuthedMcpFetchHandler`'s `challenge` option takes it.
// better-auth recognises only errors this factory created, so it is re-exported
// rather than reproduced.
export { createInsufficientScopeError } from "better-auth/oauth2";
// `captcha` (Cloudflare Turnstile, reCAPTCHA, hCaptcha, captchafox), `lastLoginMethod`
// and `oneTap` have no dedicated `better-auth/plugins/<name>` subpath in better-auth's
// exports map — they ship only via the `better-auth/plugins` barrel, so they are
// re-exported from there rather than a per-plugin subpath like the others.
//
// `lastLoginMethod` records which method a user last signed in with, so an auth UI can
// highlight it on the next visit; `oneTap` is Google One Tap. Both had their client
// halves in `./plugins-client` already, and a client plugin without its server half is
// inert — these close that gap.
export { captcha, lastLoginMethod, oneTap } from "better-auth/plugins";
// Access-control builder (`createAccessControl`) — the companion to the `admin`
// and `organization` plugins for defining custom roles/permissions.
export { createAccessControl } from "better-auth/plugins/access";
export { admin } from "better-auth/plugins/admin";
export { anonymous } from "better-auth/plugins/anonymous";
export { bearer } from "better-auth/plugins/bearer";
export { customSession } from "better-auth/plugins/custom-session";
export { deviceAuthorization } from "better-auth/plugins/device-authorization";
export { emailOTP } from "better-auth/plugins/email-otp";
export { genericOAuth } from "better-auth/plugins/generic-oauth";
export { haveIBeenPwned } from "better-auth/plugins/haveibeenpwned";
export { jwt } from "better-auth/plugins/jwt";
export { magicLink } from "better-auth/plugins/magic-link";
export { multiSession } from "better-auth/plugins/multi-session";
export { oAuthProxy } from "better-auth/plugins/oauth-proxy";
export { oneTimeToken } from "better-auth/plugins/one-time-token";
export { organization } from "better-auth/plugins/organization";
export { phoneNumber } from "better-auth/plugins/phone-number";
export { siwe } from "better-auth/plugins/siwe";
export { twoFactor } from "better-auth/plugins/two-factor";
export { username } from "better-auth/plugins/username";
