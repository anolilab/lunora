"use client";

import type { ReactElement } from "react";

import { isFlowEnabled } from "../core/flow-gate";
import { createTwoFactorSetupController, totpSecret } from "../core/two-factor-setup";
import { onSubmit } from "./on-submit";
import { AuthCard, Field, FormBanner, SubmitButton } from "./primitives";
import { useAuthUI } from "./provider";
import { useController } from "./use-controller";

const TwoFactorSetupCard = (): ReactElement | null => {
    const context = useAuthUI();
    const { localization: t } = context;
    const enabled = isFlowEnabled(context, "twoFactor", "TwoFactorSetupCard");
    const [state, actions] = useController((context_) => createTwoFactorSetupController(context_, { autoLoad: enabled }), [enabled]);
    const pending = state.status === "submitting";

    if (!enabled) {
        return null;
    }

    if (state.step === "loading") {
        return (
            <AuthCard title={t.twoFactorSetup}>
                <p className="lunora-auth-card__description" role="status">
                    {t.loading}
                </p>
            </AuthCard>
        );
    }

    if (state.step === "ineligible") {
        return (
            <AuthCard title={t.twoFactorSetup}>
                <p className="lunora-auth-note">{t.twoFactorNeedsPassword}</p>
            </AuthCard>
        );
    }

    if (state.step === "enabled") {
        return (
            <AuthCard title={t.twoFactorSetup}>
                <FormBanner error={state.error} success={t.twoFactorEnabled} />
                <form className="lunora-auth-form" noValidate onSubmit={onSubmit(actions.disable)}>
                    <Field
                        autoComplete="current-password"
                        field={state.password}
                        label={t.passwordLabel}
                        name="password"
                        onBlur={() => undefined}
                        onChange={actions.setPassword}
                        type="password"
                    />
                    <SubmitButton pending={pending}>{t.twoFactorDisable}</SubmitButton>
                </form>
            </AuthCard>
        );
    }

    if (state.step === "verify") {
        return (
            <AuthCard description={t.twoFactorScan} title={t.twoFactorSetup}>
                <FormBanner error={state.error} />
                {/*
                 * The setup key, not the raw `otpauth://…` URI: this package
                 * ships no QR encoder, so there is nothing to scan, and most
                 * authenticators reject a pasted `otpauth://…` string anyway —
                 * the key is the only path that reliably works.
                 */}
                {totpSecret(state.totpUri) === undefined ? null : (
                    <>
                        <p className="lunora-auth-note">{t.twoFactorSecret}</p>
                        <code className="lunora-auth-code">{totpSecret(state.totpUri)}</code>
                    </>
                )}
                {state.backupCodes.length === 0 ? null : (
                    <>
                        <p className="lunora-auth-card__description">{t.backupCodes}</p>
                        <ul className="lunora-auth-codes">
                            {state.backupCodes.map((backupCode) => (
                                <li className="lunora-auth-codes__item" key={backupCode}>
                                    {backupCode}
                                </li>
                            ))}
                        </ul>
                    </>
                )}
                <form className="lunora-auth-form" noValidate onSubmit={onSubmit(actions.verify)}>
                    <Field
                        autoComplete="one-time-code"
                        field={state.code}
                        inputMode="numeric"
                        label={t.codeLabel}
                        name="code"
                        onBlur={() => undefined}
                        onChange={actions.setCode}
                    />
                    <SubmitButton pending={pending}>{t.twoFactor}</SubmitButton>
                </form>
            </AuthCard>
        );
    }

    return (
        <AuthCard title={t.twoFactorSetup}>
            <FormBanner error={state.error} />
            <form className="lunora-auth-form" noValidate onSubmit={onSubmit(actions.enable)}>
                <Field
                    autoComplete="current-password"
                    field={state.password}
                    label={t.passwordLabel}
                    name="password"
                    onBlur={() => undefined}
                    onChange={actions.setPassword}
                    type="password"
                />
                <SubmitButton pending={pending}>{t.twoFactorEnable}</SubmitButton>
            </form>
        </AuthCard>
    );
};

export { TwoFactorSetupCard };
