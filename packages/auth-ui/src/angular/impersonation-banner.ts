/**
 * The impersonation banner, mirroring the React `impersonation-banner.tsx` 1:1.
 */
import type { Signal } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed } from "@angular/core";

import { isFlowEnabled } from "../core/flow-gate";
import type { ImpersonationActions, ImpersonationState } from "../core/impersonation";
import { createImpersonationController, impersonationLabel } from "../core/impersonation";
import { controllerSignal } from "./controller-signal";
import { FormBannerComponent, serializeThemeVariables } from "./primitives";
import { injectAuthUIContext } from "./provider";

/**
 * Says whose session an admin is in, with the way back.
 *
 * Mount it in the app shell, on every page: the admin screen refuses the
 * impersonated user, so it is the one place the admin cannot reach. It renders
 * nothing outside an impersonation.
 */
@Component({
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [FormBannerComponent],
    selector: "lunora-impersonation-banner",
    standalone: true,
    template: `
        @if (label() !== undefined) {
            <div class="lunora-auth-impersonation" [attr.style]="themeStyle">
                <p class="lunora-auth-impersonation__label" role="status">{{ label() }}</p>
                <button
                    class="lunora-auth-button lunora-auth-button--secondary"
                    type="button"
                    [disabled]="state().status === 'submitting'"
                    (click)="actions.stop()"
                >
                    {{ t.adminStopImpersonating }}
                </button>
                <lunora-auth-banner [error]="state().error" />
            </div>
        }
    `,
})
class ImpersonationBannerComponent {
    private readonly context = injectAuthUIContext();
    private readonly enabled = computed(() => isFlowEnabled(this.context(), "admin", "ImpersonationBanner"));
    protected readonly t = this.context().localization;
    protected readonly themeStyle = serializeThemeVariables(this.context().themeVariables);
    private readonly bridge = controllerSignal((context) => createImpersonationController(context, { autoLoad: this.enabled() }), { context: this.context });
    protected readonly state: Signal<ImpersonationState> = this.bridge.state;
    protected readonly actions: ImpersonationActions = this.bridge.actions;

    protected readonly label = computed(() => {
        const { user } = this.state();

        return user === undefined ? undefined : impersonationLabel(user, this.t);
    });
}

export { ImpersonationBannerComponent };
