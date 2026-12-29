import { isAuthenticatedStatus, isLoadingStatus } from "@lunora/client/auth";
import type { Component } from "vue";
import { computed, defineComponent } from "vue";

import type { UseAuthResult } from "./use-auth";
import { useAuth } from "./use-auth";

/** A component that renders its default slot while `isVisible` holds for the auth status. */
const gate = /*#__NO_SIDE_EFFECTS__*/ (name: string, isVisible: (status: UseAuthResult["status"]["value"]) => boolean): Component =>
    defineComponent({
        name,
        setup(_props, { slots }) {
            const { status } = useAuth();
            const visible = computed(() => isVisible(status.value));

            return () => (visible.value ? slots.default?.() : undefined);
        },
    });

/**
 * Render the default slot once authentication has settled in the caller's
 * favour — a credential is held and nothing has contradicted it.
 *
 * Gated on {@link isAuthenticatedStatus}, the shared contract in
 * `@lunora/client/auth`, not on `user !== null`: an unreachable identity
 * endpoint leaves `user` at `null` while the credential is still perfectly
 * valid, and requiring a user record there hid the whole app behind
 * `AuthLoading` for the length of an offline session.
 */
const Authenticated: Component = gate("Authenticated", isAuthenticatedStatus);

/**
 * Render the default slot only when authentication has settled and there is no
 * session — no credential, or the server answered that the credential has none.
 */
const Unauthenticated: Component = gate("Unauthenticated", (status) => status === "unauthenticated");

/**
 * Render the default slot while authentication is still in progress — a
 * credential is held and the first identity resolve has not come back yet.
 */
const AuthLoading: Component = gate("AuthLoading", isLoadingStatus);

export { Authenticated, AuthLoading, Unauthenticated };
