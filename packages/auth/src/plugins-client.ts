/**
 * Client-side counterparts to the server plugins re-exported from
 * `@lunora/auth/plugins`, surfaced under `@lunora/auth/plugins/client`.
 *
 * better-auth plugins come in two halves: a **server** plugin you pass to
 * `betterAuth()` (re-exported from `@lunora/auth/plugins`) and a **client**
 * plugin you pass to `createAuthClient()`. Both halves must be registered for a
 * plugin's endpoints, inferred types, and client actions (e.g.
 * `authClient.twoFactor.*`, `authClient.organization.*`, the `twoFactorRedirect`
 * sign-in flow) to exist. This module is the client half so consumers don't have
 * to reach into better-auth's `better-auth/client/plugins` subpath directly.
 *
 * # Optional plugins
 *
 * Everything here needs only `better-auth`. The client halves that come from their
 * own `@better-auth/*` package live at `@lunora/auth/plugins/api-key/client`,
 * `/plugins/oauth-provider/client` and `/plugins/passkey/client`.
 *
 * # Wiring
 *
 * ```ts
 * import { createAuthClient } from "better-auth/client"; // or a framework adapter
 * import { organizationClient, twoFactorClient } from "@lunora/auth/plugins/client";
 *
 * export const authClient = createAuthClient({
 *     baseURL: import.meta.env.VITE_AUTH_URL,
 *     plugins: [
 *         organizationClient(),
 *         twoFactorClient({ onTwoFactorRedirect: () => location.assign("/2fa") }),
 *     ],
 * });
 * ```
 *
 * Keep the client plugin list in parity with the server `plugins` array passed
 * to `createAuth`: a server plugin without its client counterpart leaves
 * those actions untyped/unavailable, and vice-versa.
 */

// `lunoraAuthPlugins` — assemble the standard client plugin array from feature
// toggles (used by the scaffolded `lunora/auth-ui/client.ts`).
export type { CreateLunoraAuthClientOptions, LunoraAuthClientPlugin, LunoraAuthPluginToggles, LunoraSessionSyncPlugin } from "./auth-client-plugins";
export { createLunoraAuthClient, lunoraAuthPlugins, lunoraSessionSync, notifyLunoraSessionChange } from "./auth-client-plugins";
// `ssoClient` lives in `@lunora/auth/plugins/enterprise/client` — it resolves from
// the same optional peer as the server half. `@better-auth/scim` no longer ships a
// client half at all (an IdP drives its `/Users` endpoints server-to-server with a
// bearer token, so there was nothing for a browser client to do).
export { adminClient } from "better-auth/client/plugins";
export { anonymousClient } from "better-auth/client/plugins";
export { customSessionClient } from "better-auth/client/plugins";
export { deviceAuthorizationClient } from "better-auth/client/plugins";
export { emailOTPClient } from "better-auth/client/plugins";
// `inferAdditionalFields` / `inferOrgAdditionalFields` — type helpers that
// re-sync custom server fields onto the client so `authClient` stays typed.
export { inferAdditionalFields, inferOrgAdditionalFields } from "better-auth/client/plugins";
export { jwtClient } from "better-auth/client/plugins";
export { lastLoginMethodClient } from "better-auth/client/plugins";
export { magicLinkClient } from "better-auth/client/plugins";
export { multiSessionClient } from "better-auth/client/plugins";
export { oneTapClient } from "better-auth/client/plugins";
export { oneTimeTokenClient } from "better-auth/client/plugins";
export { organizationClient } from "better-auth/client/plugins";
export { phoneNumberClient } from "better-auth/client/plugins";
export { siweClient } from "better-auth/client/plugins";
export { twoFactorClient } from "better-auth/client/plugins";
export { usernameClient } from "better-auth/client/plugins";
