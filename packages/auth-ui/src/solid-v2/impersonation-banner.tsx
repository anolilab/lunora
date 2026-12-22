import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";

import { isFlowEnabled } from "../core/flow-gate";
import { createImpersonationController, impersonationLabel } from "../core/impersonation";
import { FormBanner, themeStyle } from "./primitives";
import { useAuthUI } from "./provider";
import { createController } from "./use-controller";

/**
 * Says whose session an admin is in, with the way back.
 *
 * Mount it in the app shell, on every page: the admin screen refuses the
 * impersonated user, so it is the one place the admin cannot reach. It renders
 * nothing outside an impersonation.
 */
const ImpersonationBanner = (): JSX.Element => {
    const context = useAuthUI();
    const { localization: t } = context;
    const enabled = isFlowEnabled(context, "admin", "ImpersonationBanner");
    const [state, actions] = createController((context_) => createImpersonationController(context_, { autoLoad: enabled }));
    const style = themeStyle();

    return (
        <Show when={state.user}>
            {(user) => (
                <div class="lunora-auth-impersonation" style={style}>
                    <p class="lunora-auth-impersonation__label" role="status">
                        {impersonationLabel(user(), t)}
                    </p>
                    <button
                        class="lunora-auth-button lunora-auth-button--secondary"
                        disabled={state.status === "submitting"}
                        onClick={() => {
                            void actions.stop();
                        }}
                        type="button"
                    >
                        {t.adminStopImpersonating}
                    </button>
                    <FormBanner error={state.error} />
                </div>
            )}
        </Show>
    );
};

export { ImpersonationBanner };
