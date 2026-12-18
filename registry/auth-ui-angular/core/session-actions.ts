/**
 * Sign-out: end the session, signal the change, and redirect out.
 *
 * Resolves rather than re-throwing. Every port calls this from a click handler
 * with `void`, so a throw here became an unhandled rejection that the user never
 * saw — `notifyError` reports it through `onError` and a toast, so a click that fails is not silent.
 */
import type { ControllerContext } from "./config";
import { assertOk } from "./map-error";
import { notifyError } from "./notify-error";
import { isSafeRedirect } from "./redirect-to";

/**
 * The address that ends a session the app's own auth does not hold. `returnTo` must be a path on this
 * site, by the same rule as a post-sign-in redirect: any other would make the logout an open redirect,
 * so it fails here rather than trusting the identity provider to refuse it.
 */
const logoutLocation = (signOutUrl: string, afterSignOut: string): string => {
    if (!isSafeRedirect(afterSignOut)) {
        throw new Error("Sign-out can only return to a path on this site");
    }

    const { origin } = globalThis.location;
    const logout = new URL(signOutUrl, origin);

    logout.searchParams.set("returnTo", new URL(afterSignOut, origin).href);

    return logout.href;
};

const signOut = async (context: ControllerContext): Promise<void> => {
    try {
        if (context.signOutUrl !== undefined) {
            // The document leaves, so there is no session change to announce and no router transition to make.
            globalThis.location.assign(logoutLocation(context.signOutUrl, context.redirects.afterSignOut));

            return;
        }

        assertOk(await context.authClient.signOut());
        context.onSessionChange?.();
        context.nav.replace(context.redirects.afterSignOut);
    } catch (error) {
        notifyError(context, error, context.localization.genericError);
    }
};

export { signOut };
