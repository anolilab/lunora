"use client";

import type { ComponentType, ReactElement, ReactNode } from "react";
import { useEffect, useId, useState } from "react";

import type { AvailabilityStatus, FieldState } from "../core";
import { cooldownLabel, watchCooldown } from "../core/cooldown";
import { providerLabel } from "../core/labels";
import { passwordRequirements, passwordScore } from "../core/password-policy";
import { useAuthUI, useAuthUILink } from "./provider";
import { useThemeStyle } from "./use-theme-style";

/** Card shell: heading, optional description, and body. */
interface AuthCardProps {
    children: ReactNode;
    description?: string;
    footer?: ReactNode;

    /**
     * The title's heading level (default 1). A standalone auth screen is the
     * page's only heading, so `h1` is right there — but a settings/organization
     * page composes several cards under its own `h1`, and stacking six more
     * `h1`s breaks the WCAG 1.3.1 heading outline a screen-reader user
     * navigates by. Pass `2` (or `3`, nested deeper) from a composition.
     */
    headingLevel?: 1 | 2 | 3;
    title: string;
}

const AuthCard = ({ children, description, footer, headingLevel = 1, title }: AuthCardProps): ReactElement => {
    const style = useThemeStyle();
    const Heading = `h${String(headingLevel)}` as "h1" | "h2" | "h3";

    return (
        <section className="lunora-auth-card" style={style}>
            <header className="lunora-auth-card__header">
                <Heading className="lunora-auth-card__title">{title}</Heading>
                {description === undefined ? null : <p className="lunora-auth-card__description">{description}</p>}
            </header>
            <div className="lunora-auth-card__body">{children}</div>
            {footer === undefined ? null : <footer className="lunora-auth-card__footer">{footer}</footer>}
        </section>
    );
};

/** A labelled text input wired to a core {@link FieldState}. */
interface FieldProps {
    autoComplete?: string;
    field: FieldState;

    /**
     * The virtual keyboard to raise on touch devices. `"numeric"` for
     * digit-only codes (TOTP, emailed OTPs); left unset for anything that can
     * contain letters, such as backup codes and device codes.
     */
    inputMode?: "numeric";
    label: string;
    name: string;
    onBlur: () => void;
    onChange: (value: string) => void;
    placeholder?: string;
    type?: "email" | "password" | "text";
}

const Field = ({ autoComplete, field, inputMode, label, name, onBlur, onChange, placeholder, type = "text" }: FieldProps): ReactElement => {
    const id = useId();
    const errorId = `${id}-error`;
    const showError = field.touched && field.error !== undefined;

    return (
        <div className="lunora-auth-field">
            <label className="lunora-auth-field__label" htmlFor={id}>
                {label}
            </label>
            <input
                aria-describedby={showError ? errorId : undefined}
                aria-invalid={showError}
                autoComplete={autoComplete}
                className="lunora-auth-field__input"
                id={id}
                inputMode={inputMode}
                name={name}
                onBlur={onBlur}
                onChange={(event) => {
                    onChange(event.target.value);
                }}
                placeholder={placeholder}
                type={type}
                value={field.value}
            />
            {showError ? (
                <p className="lunora-auth-field__error" id={errorId}>
                    {field.error}
                </p>
            ) : null}
        </div>
    );
};

/** Primary submit button with a pending state and an optional resend cooldown. */
interface SubmitButtonProps {
    /** A send/resend flow's `resendAvailableAt`: disabled, with a countdown, until then. */
    availableAt?: number;
    children: ReactNode;
    pending: boolean;
}

const SubmitButton = ({ availableAt, children, pending }: SubmitButtonProps): ReactElement => {
    const { localization: t } = useAuthUI();
    const [wait, setWait] = useState(0);

    useEffect(() => watchCooldown(availableAt, setWait), [availableAt]);

    return (
        <button className="lunora-auth-button" disabled={pending || wait > 0} type="submit">
            {pending ? <span aria-hidden="true" className="lunora-auth-button__spinner" /> : null}
            {children}
            {wait > 0 ? <span className="lunora-auth-button__cooldown">{cooldownLabel(t, wait)}</span> : null}
        </button>
    );
};

/** Top-level error / success banner (error is announced via `role="alert"`). */
interface FormBannerProps {
    error?: string;
    success?: string;
}

const FormBanner = ({ error, success }: FormBannerProps): ReactElement | null => {
    if (error !== undefined) {
        return (
            <p className="lunora-auth-banner lunora-auth-banner--error" role="alert">
                {error}
            </p>
        );
    }

    if (success !== undefined) {
        return (
            <p className="lunora-auth-banner lunora-auth-banner--success" role="status">
                {success}
            </p>
        );
    }

    return null;
};

/** Internal link using the provider's framework `Link` when present, else `<a>`. */
interface AuthLinkProps {
    children: ReactNode;
    href: string;
}

const AuthLink = ({ children, href }: AuthLinkProps): ReactElement => {
    const Link = useAuthUILink() as ComponentType<{ children: ReactNode; className?: string; href: string }> | undefined;

    if (Link) {
        return (
            <Link className="lunora-auth-link" href={href}>
                {children}
            </Link>
        );
    }

    return (
        <a className="lunora-auth-link" href={href}>
            {children}
        </a>
    );
};

/**
 * A "last used" marker, shown against whichever sign-in route the user took
 * last time.
 *
 * A standalone primitive rather than something only `<SocialButtons>` renders,
 * because better-auth records `email`, `magic-link` and `passkey` as well as
 * provider ids: badging only the OAuth buttons makes the feature invisible for
 * the most common case there is.
 */
const LastUsedBadge = (): ReactElement => {
    const { localization: t } = useAuthUI();

    return <span className="lunora-auth-social__badge">{t.lastUsed}</span>;
};

/**
 * OAuth provider buttons. Rendered only when there are providers — which, with
 * server discovery on, is whatever `socialProviders` the deployment configured.
 *
 * The provider's brand mark is left to CSS: each button carries a
 * `lunora-auth-social__icon--<provider>` class, so an app drops in its own icon
 * set with a stylesheet rule and this package ships no SVG payload for a list of
 * providers it can't know in advance.
 */
interface SocialButtonsProps {
    /** Highlight the provider used last on this device, when known. */
    lastUsed?: string;
    onSelect: (provider: string) => void;
    providers: ReadonlyArray<string>;
}

const SocialButtons = ({ lastUsed, onSelect, providers }: SocialButtonsProps): ReactElement | null => {
    const { localization: t } = useAuthUI();

    if (providers.length === 0) {
        return null;
    }

    return (
        <div className="lunora-auth-social">
            {providers.map((provider) => (
                <button
                    className="lunora-auth-button lunora-auth-button--secondary lunora-auth-social__button"
                    key={provider}
                    onClick={() => {
                        onSelect(provider);
                    }}
                    type="button"
                >
                    <span aria-hidden="true" className={`lunora-auth-social__icon lunora-auth-social__icon--${provider}`} />
                    <span className="lunora-auth-social__label">{`${t.signInWith} ${providerLabel(provider)}`}</span>
                    {lastUsed === provider ? <LastUsedBadge /> : null}
                </button>
            ))}
        </div>
    );
};

/**
 * A loading placeholder sized in rows. Purely decorative, and hidden from the
 * accessibility tree: the region it fills is already announced as busy by the
 * card that owns it, and a screen reader has no use for "three grey boxes".
 */
const Skeleton = ({ rows = 3 }: { rows?: number }): ReactElement => (
    <div aria-hidden="true" className="lunora-auth-skeleton">
        {Array.from({ length: rows }, (_, index) => (
            <span className="lunora-auth-skeleton__row" key={index} />
        ))}
    </div>
);

/**
 * A labelled visual separator ("or").
 *
 * The label is repeated as `aria-label` because a `separator` role makes its
 * children presentational — the visible "or" is dropped from the accessibility
 * tree, and naming the separator is the only way to get it back.
 */
const AuthDivider = ({ label }: { label?: string }): ReactElement => {
    const { localization: t } = useAuthUI();
    const text = label ?? t.or;

    return (
        <div aria-label={text} className="lunora-auth-divider" role="separator">
            <span className="lunora-auth-divider__label">{text}</span>
        </div>
    );
};

/**
 * The live requirement checklist under a password field.
 *
 * A checklist rather than a bare strength bar: "weak" tells someone their
 * password is unacceptable without telling them what to change. The bar is
 * derived from the same requirements so the two can never disagree.
 *
 * `aria-live="polite"` on the list, because the ticks change as the user types
 * and a screen reader should hear progress without being interrupted mid-word.
 */
const PasswordStrength = ({ value }: { value: string }): ReactElement | null => {
    const { localization, password } = useAuthUI();

    if (value === "") {
        return null;
    }

    const requirements = passwordRequirements(value, localization, password);
    const score = passwordScore(requirements);

    return (
        <div className="lunora-auth-strength">
            <div className="lunora-auth-strength__bar">
                <span className="lunora-auth-strength__fill" style={{ width: `${String(Math.round(score * 100))}%` }} />
            </div>
            <ul aria-live="polite" className="lunora-auth-strength__list">
                {requirements.map((requirement) => (
                    <li className={`lunora-auth-strength__item${requirement.met ? " lunora-auth-strength__item--met" : ""}`} key={requirement.label}>
                        <span aria-hidden="true">{requirement.met ? "✓" : "○"}</span> {requirement.label}
                    </li>
                ))}
            </ul>
        </div>
    );
};

/**
 * Whether a username is free, shown as the user types.
 *
 * Advisory only — the check races the submit and the server stays the
 * authority — so a failed check reads as nothing rather than as a rejection.
 */
const UsernameAvailability = ({ status }: { status: AvailabilityStatus }): ReactElement | null => {
    const { localization: t } = useAuthUI();

    if (status === "idle" || status === "unknown") {
        return null;
    }

    // Keyed on the narrowed status, so the compiler proves exhaustiveness. A
    // `?? available` fallback here would guess the one answer that tells the
    // user to proceed.
    const messages: Record<Exclude<AvailabilityStatus, "idle" | "unknown">, string> = {
        available: t.usernameAvailable,
        checking: t.usernameChecking,
        taken: t.usernameTaken,
    };

    return (
        <p className={`lunora-auth-availability lunora-auth-availability--${status}`} role="status">
            {messages[status]}
        </p>
    );
};

export type { AuthCardProps, FieldProps };
export { AuthCard, AuthDivider, AuthLink, Field, FormBanner, LastUsedBadge, PasswordStrength, Skeleton, SocialButtons, SubmitButton, UsernameAvailability };
