/**
 * The better-auth client for your app — the one seam you own and edit.
 *
 * `AUTH_PLUGINS` declares which better-auth **client** plugins this client is
 * built with. Flip a toggle (and run the matching `lunora add` server item) to
 * enable one.
 *
 * It is not, on its own, what decides which cards render. If your Worker mounts
 * `uiConfig()` (the base `auth` item does by default), the UI also asks the
 * server which plugins and social providers are actually enabled, and the two
 * answers are combined: a card renders when the server has the endpoint **and**
 * this client registered the plugin that drives it. So adding a social provider
 * server-side needs no change here at all, and a plugin listed here that the
 * server doesn't run is correctly hidden rather than rendered and broken.
 *
 * `registerAuthClientPlugins` is how the UI learns this half. It has to be told:
 * `createAuthClient` returns a dynamic-path proxy, so the cards cannot inspect
 * the client to find out (every method appears to exist). Without `uiConfig()`
 * server-side, this list is the only source and behaves as it always did.
 *
 * `createAuthClient` is the framework-neutral `better-auth/client`, not
 * `better-auth/solid`. The Solid variant exists to provide a reactive
 * `useSession`, which these screens deliberately do not use — `core/session.ts`
 * is one more external store, adapted by the same bridge as every other
 * controller, so a flow is written once. It also imports `solid-js/store`, a
 * subpath Solid 2 removed, so it would not resolve here at all.
 */
import { createLunoraAuthClient } from "@lunora/auth/plugins/client";
import { oauthProviderClient } from "@lunora/auth/plugins/oauth-provider/client";
import { passkeyClient } from "@lunora/auth/plugins/passkey/client";
import { createAuthClient } from "better-auth/client";

import { captchaHeaders, registerAuthClientPlugins } from "./core";

/**
 * The flows this client is built for. Every name here is one `@lunora/auth-ui`
 * gates a card on, so the two halves cannot drift: a flow you turn on installs
 * the better-auth client plugin that drives it *and* tells the cards it exists.
 *
 * Turn one on and run its server half (`lunora add auth-magic-link`, or the
 * matching plugin in `lunora/auth/index.ts`). With `uiConfig()` mounted the
 * server's answer is combined with this list, so a flow enabled here but not
 * deployed stays hidden rather than rendering a card that 404s.
 */
const AUTH_PLUGINS = {
    admin: false,
    anonymous: false,
    deviceAuthorization: false,
    emailOtp: true,
    lastLoginMethod: false,
    magicLink: true,
    multiSession: false,
    oauthProvider: false,
    organization: true,
    passkey: true,
    phoneNumber: false,
    twoFactor: true,
    username: false,
};

/**
 * Google One Tap needs a client id rather than a boolean, so it is configured
 * here instead of in `AUTH_PLUGINS`. Leave it unset and `<OneTap>` stays off.
 */
const ONE_TAP_CLIENT_ID: string | undefined = undefined;

/**
 * Where better-auth is served. Left undefined, the client uses the current
 * origin, which is right whenever the Worker is same-origin with the app — the
 * default for every Lunora template.
 *
 * Both spellings are read because neither is universal: `import.meta.env` is a
 * Vite API (Nuxt, SvelteKit, Astro, TanStack Start, Analog), and `process.env`
 * with a build-time-inlined `NEXT_PUBLIC_`/`PUBLIC_` name is what bundlers that
 * are not Vite expose. Each access is guarded because referencing the wrong one
 * is a ReferenceError, not an undefined.
 */
const authBaseUrl = (): string | undefined => {
    const viteEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;

    if (viteEnv?.VITE_AUTH_URL) {
        return viteEnv.VITE_AUTH_URL;
    }

    if (typeof process !== "undefined" && process.env) {
        return process.env.NEXT_PUBLIC_AUTH_URL ?? process.env.PUBLIC_AUTH_URL;
    }

    return undefined;
};

// `passkey` and `oauthProvider` are not toggles of the helper: their client plugins
// come from their own packages and go in `extraPlugins` below.
const { oauthProvider: withOAuthProvider, passkey: withPasskey, ...standardPlugins } = AUTH_PLUGINS;

export const authClient = createLunoraAuthClient(createAuthClient, {
    baseURL: authBaseUrl(),
    /*
     * Attach a solved CAPTCHA token, if `<Captcha>` is mounted and produced one.
     * This is the one place it can happen: better-auth's captcha plugin reads an
     * `x-captcha-response` header, and threading fetch options through every
     * flow instead would touch a dozen call sites. No captcha, no header.
     *
     * The URL is what keeps the single-use token for the request that needs it:
     * without one, any auth call (a background session refetch) would spend it.
     * If you passed `endpoints` to the server's `captcha()`, pass the same list here:
     * `captchaHeaders(url, { endpoints })`. Add `basePath` if better-auth's mount path
     * contains one of its wildcard entries.
     */
    fetchOptions: {
        onRequest: (context: { headers: Headers; url: URL | string }) => {
            for (const [key, value] of Object.entries(captchaHeaders(context.url.toString()))) {
                context.headers.set(key, value);
            }
        },
    },
    // These two client plugins come from their own packages, so they are added here
    // rather than through the `plugins` toggles.
    extraPlugins: [...(withPasskey ? [passkeyClient()] : []), ...(withOAuthProvider ? [oauthProviderClient()] : [])],
    oneTapClientId: ONE_TAP_CLIENT_ID,
    plugins: standardPlugins,
});

registerAuthClientPlugins(authClient, { ...AUTH_PLUGINS, oneTap: ONE_TAP_CLIENT_ID !== undefined });
