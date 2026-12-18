/**
 * Sign-out: end the session, signal the change, and redirect out.
 *
 * Resolves rather than re-throwing. Every port calls this from a click handler
 * with `void`, so a throw here became an unhandled rejection that the user never
 * saw — `onError` is the channel for it.
 */
import type { ControllerContext } from "./config";
import { assertOk } from "./map-error";

/**
 * The address that ends a session the app's own auth does not hold. The page must itself be the
 * origin it asks to return to: a `returnTo` that names another origin would make the logout an open
 * redirect, so it fails here rather than trusting the identity provider to refuse it.
 */
const logoutLocation = (signOutUrl: string, afterSignOut: string): string => {
    const { origin } = globalThis.location;
    const returnTo = new URL(afterSignOut, origin);

    if (returnTo.origin !== origin) {
        throw new Error("Sign-out can only return to a page on the same origin");
    }

    const logout = new URL(signOutUrl, origin);

    logout.searchParams.set("returnTo", returnTo.href);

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
        context.onError?.(error);
    }
};

export { signOut };
