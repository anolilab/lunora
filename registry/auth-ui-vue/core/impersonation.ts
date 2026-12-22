/**
 * The way to see an impersonation, and the way out of it.
 *
 * It cannot live on the admin screen: once an admin becomes an ordinary user the
 * admin queries refuse them, so the user table — and any button on it — is the
 * one place they cannot reach. Hence a controller of its own that asks only for
 * the session, for a banner mounted on every page.
 */
import { isBrowser } from "./browser-location";
import type { ControllerContext } from "./config";
import type { Localization } from "./localization";
import { assertOk, mapAuthError } from "./map-error";
import { userLabel } from "./session";
import { subscribeSessionChange } from "./session-change";
import { createStore } from "./store";
import type { AuthUser, Controller, FlowStatus } from "./types";

interface ImpersonationState {
    error?: string;
    status: FlowStatus;
    /** Who the admin is signed in as; undefined when they are themselves. */
    user?: AuthUser;
}

interface ImpersonationActions {
    refetch: () => Promise<void>;
    /** Hand the session back to the admin. */
    stop: () => Promise<void>;
}

interface ImpersonationOptions {
    /** Read the session on creation and again whenever it changes (default true). */
    autoLoad?: boolean;
}

type ImpersonationController = Controller<ImpersonationState, ImpersonationActions>;

const createImpersonationController = (context: ControllerContext, options: ImpersonationOptions = {}): ImpersonationController => {
    const store = createStore<ImpersonationState>({ status: "idle" });
    // Off the browser there is neither a session to read nor an unmount to end
    // the subscription.
    const live = options.autoLoad !== false && isBrowser();
    let generation = 0;
    let stopListening: (() => void) | undefined;

    const refetch = async (): Promise<void> => {
        generation += 1;

        const ticket = generation;

        try {
            const { data } = assertOk(await context.authClient.getSession());

            if (ticket === generation) {
                store.update({ user: data?.session?.impersonatedBy ? data.user : undefined });
            }
        } catch (error) {
            // The banner keeps what it last knew: hiding it over a failed read
            // would take the way out with it.
            context.onError?.(error);
        }
    };

    const stop = async (): Promise<void> => {
        if (store.get().status === "submitting") {
            return;
        }

        store.update({ error: undefined, status: "submitting" });

        try {
            assertOk(await context.authClient.admin.stopImpersonating());
            // A read that is still in flight describes the session that just ended.
            generation += 1;
            store.update({ status: "success", user: undefined });
            context.onSessionChange?.();
            // The raw field, not `postAuthDestination`: leaving an impersonation is not
            // completing a sign-in, so this page's `?redirectTo=` is not for it.
            context.nav.navigate(context.redirects.afterSignIn);
        } catch (error) {
            context.onError?.(error);
            store.update({ error: mapAuthError(error, context.localization, context.localization.genericError), status: "error" });
        }
    };

    if (live) {
        void refetch();
    }

    return {
        actions: { refetch, stop },
        destroy: () => {
            stopListening?.();
            stopListening = undefined;
            store.clear();
        },
        getState: store.get,
        subscribe: (onChange: () => void) => {
            // On subscribe rather than on creation, so a view that re-subscribes
            // after `destroy` (React's StrictMode) hears about changes again.
            if (live) {
                stopListening ??= subscribeSessionChange(() => {
                    void refetch();
                });
            }

            return store.subscribe(onChange);
        },
    };
};

/** The banner's sentence, naming the user the admin is signed in as. */
const impersonationLabel = (user: AuthUser, localization: Localization): string =>
    // A function, so a `$&` in a display name stays text.
    localization.adminImpersonating.replace("{user}", () => userLabel(user));

export type { ImpersonationActions, ImpersonationController, ImpersonationOptions, ImpersonationState };
export { createImpersonationController, impersonationLabel };
