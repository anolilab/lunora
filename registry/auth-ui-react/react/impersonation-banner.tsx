"use client";

import type { ReactElement } from "react";

import { isFlowEnabled } from "../core/flow-gate";
import { createImpersonationController, impersonationLabel } from "../core/impersonation";
import { FormBanner } from "./primitives";
import { useAuthUI } from "./provider";
import { useController } from "./use-controller";
import { useThemeStyle } from "./use-theme-style";

/**
 * Says whose session an admin is in, with the way back.
 *
 * Mount it in the app shell, on every page: the admin screen refuses the
 * impersonated user, so it is the one place the admin cannot reach. It renders
 * nothing outside an impersonation.
 */
const ImpersonationBanner = (): ReactElement | null => {
    const context = useAuthUI();
    const { localization: t } = context;
    const style = useThemeStyle();
    const enabled = isFlowEnabled(context, "admin", "ImpersonationBanner");
    const [state, actions] = useController((context_) => createImpersonationController(context_, { autoLoad: enabled }), [enabled]);

    if (state.user === undefined) {
        return null;
    }

    return (
        <div className="lunora-auth-impersonation" style={style}>
            <p className="lunora-auth-impersonation__label" role="status">
                {impersonationLabel(state.user, t)}
            </p>
            <button
                className="lunora-auth-button lunora-auth-button--secondary"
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
    );
};

export { ImpersonationBanner };
