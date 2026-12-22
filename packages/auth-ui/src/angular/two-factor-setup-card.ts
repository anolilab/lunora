/**
 * Two-factor setup card (security), mirroring the React
 * `two-factor-setup-card.tsx` 1:1: once the session is read, the `start` step
 * collects a password to enable 2FA, `verify` shows the setup key + backup codes
 * and takes the first code, and `enabled` offers a disable form. A single
 * standalone component over the bespoke setup controller.
 */
import type { Signal } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed } from "@angular/core";

import { isFlowEnabled } from "../core/flow-gate";
import type { TwoFactorSetupActions, TwoFactorSetupState } from "../core/two-factor-setup";
import { createTwoFactorSetupController, totpSecret } from "../core/two-factor-setup";
import { controllerSignal } from "./controller-signal";
import { AuthCardComponent, AuthFieldComponent, FormBannerComponent, SubmitButtonComponent } from "./primitives";
import { injectAuthUIContext } from "./provider";

@Component({
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AuthCardComponent, AuthFieldComponent, FormBannerComponent, SubmitButtonComponent],
    selector: "lunora-two-factor-setup-card",
    standalone: true,
    template: `
        @if (enabled()) {
            @if (state().step === "loading") {
                <lunora-auth-card [title]="t.twoFactorSetup">
                    <p class="lunora-auth-card__description" role="status">{{ t.loading }}</p>
                </lunora-auth-card>
            } @else if (state().step === "ineligible") {
                <lunora-auth-card [title]="t.twoFactorSetup">
                    <p class="lunora-auth-note">{{ t.twoFactorNeedsPassword }}</p>
                </lunora-auth-card>
            } @else if (state().step === "enabled") {
                <lunora-auth-card [title]="t.twoFactorSetup">
                    <lunora-auth-banner [error]="state().error" [success]="t.twoFactorEnabled" />
                    <form class="lunora-auth-form" novalidate (submit)="$event.preventDefault(); actions.disable()">
                        <lunora-auth-field
                            [field]="state().password"
                            [label]="t.passwordLabel"
                            name="password"
                            type="password"
                            autoComplete="current-password"
                            (changed)="actions.setPassword($event)"
                        />
                        <lunora-auth-submit-button [pending]="state().status === 'submitting'">{{ t.twoFactorDisable }}</lunora-auth-submit-button>
                    </form>
                </lunora-auth-card>
            } @else if (state().step === "verify") {
                <lunora-auth-card [title]="t.twoFactorSetup" [description]="t.twoFactorScan">
                    <lunora-auth-banner [error]="state().error" />
                    <!--
                        The setup key, not the raw otpauth:// URI: this package
                        ships no QR encoder, so there is nothing to scan, and
                        most authenticators reject a pasted otpauth:// string
                        anyway — the key is the only path that reliably works.
                    -->
                    @if (secret() !== undefined) {
                        <p class="lunora-auth-note">{{ t.twoFactorSecret }}</p>
                        <code class="lunora-auth-code">{{ secret() }}</code>
                    }
                    @if (state().backupCodes.length > 0) {
                        <p class="lunora-auth-card__description">{{ t.backupCodes }}</p>
                        <ul class="lunora-auth-codes">
                            @for (backupCode of state().backupCodes; track backupCode) {
                                <li class="lunora-auth-codes__item">{{ backupCode }}</li>
                            }
                        </ul>
                    }
                    <form class="lunora-auth-form" novalidate (submit)="$event.preventDefault(); actions.verify()">
                        <lunora-auth-field
                            [field]="state().code"
                            [label]="t.codeLabel"
                            name="code"
                            autoComplete="one-time-code"
                            inputMode="numeric"
                            (changed)="actions.setCode($event)"
                        />
                        <lunora-auth-submit-button [pending]="state().status === 'submitting'">{{ t.twoFactor }}</lunora-auth-submit-button>
                    </form>
                </lunora-auth-card>
            } @else {
                <lunora-auth-card [title]="t.twoFactorSetup">
                    <lunora-auth-banner [error]="state().error" />
                    <form class="lunora-auth-form" novalidate (submit)="$event.preventDefault(); actions.enable()">
                        <lunora-auth-field
                            [field]="state().password"
                            [label]="t.passwordLabel"
                            name="password"
                            type="password"
                            autoComplete="current-password"
                            (changed)="actions.setPassword($event)"
                        />
                        <lunora-auth-submit-button [pending]="state().status === 'submitting'">{{ t.twoFactorEnable }}</lunora-auth-submit-button>
                    </form>
                </lunora-auth-card>
            }
        }
    `,
})
class TwoFactorSetupCardComponent {
    private readonly context = injectAuthUIContext();
    protected readonly enabled = computed(() => isFlowEnabled(this.context(), "twoFactor", "TwoFactorSetupCard"));
    protected readonly t = this.context().localization;
    private readonly bridge = controllerSignal((context) => createTwoFactorSetupController(context, { autoLoad: this.enabled() }), { context: this.context });
    protected readonly state: Signal<TwoFactorSetupState> = this.bridge.state;
    protected readonly actions: TwoFactorSetupActions = this.bridge.actions;
    protected readonly secret = computed(() => totpSecret(this.state().totpUri));
}

export { TwoFactorSetupCardComponent };
