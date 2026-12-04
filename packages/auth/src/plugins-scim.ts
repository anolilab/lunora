/**
 * SCIM 2.0 server: directory-driven user provisioning, so an enterprise IdP can create,
 * update and deactivate users without anyone signing in. Users only (no `/Groups`), and
 * deactivation needs the `admin` plugin. See the package docs for the setup and its
 * security-relevant defaults.
 *
 * Needs `@better-auth/scim`, an optional peer of `@lunora/auth`. Install it at the same version as your
 * `better-auth`: a plugin built for a newer core fails to link against an older one.
 *
 * ```sh
 * pnpm add "@better-auth/scim@<your better-auth version>"
 * ```
 */
// eslint-disable-next-line import/prefer-default-export -- a subpath entry names its plugin; a default export would not read as one
export { scim } from "@better-auth/scim";
