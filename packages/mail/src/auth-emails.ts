import DE_AUTH_EMAIL_LOCALIZATION from "./auth-emails-de";
import type { EmailTemplate } from "./localize";
import { defineEmailTemplate } from "./localize";

/**
 * The strings of the auth emails — what better-auth sends: verify an address,
 * reset a password, a magic link, a one-time code, an organization invitation —
 * plus the fixed parts of a security notice. One flat table, like
 * `@lunora/auth-ui`'s `Localization`, so a translation is one object.
 *
 * Each `*Subject` is also the email's heading. Keys are sorted alphabetically
 * (lint enforces it). `{organization}`, `{inviter}` are filled at render time.
 */
interface AuthEmailLocalization {
    invitationAction: string;
    invitationBody: string;
    invitationBodyFromInviter: string;
    invitationFooter: string;
    invitationSubject: string;
    magicLinkAction: string;
    magicLinkBody: string;
    magicLinkFooter: string;
    magicLinkSubject: string;
    otpBody: string;
    otpFooter: string;
    otpSubject: string;
    resetPasswordAction: string;
    resetPasswordBody: string;
    resetPasswordFooter: string;
    resetPasswordSubject: string;
    securityNoticeAction: string;
    securityNoticeFooter: string;
    verifyEmailAction: string;
    verifyEmailBody: string;
    verifyEmailFooter: string;
    verifyEmailSubject: string;
}

// Frozen, like the other built-in tables: every template reads these objects, so an in-place edit would change mail
// it was not meant for. `localizations` and `withMessages()` are the scoped ways to override a string.
const DEFAULT_AUTH_EMAIL_LOCALIZATION: Readonly<AuthEmailLocalization> = Object.freeze({
    invitationAction: "Accept invitation",
    invitationBody: "You've been invited to join {organization}.",
    invitationBodyFromInviter: "{inviter} invited you to join {organization}.",
    invitationFooter: "If you weren't expecting this invitation, you can ignore this email.",
    invitationSubject: "Join {organization}",
    magicLinkAction: "Sign in",
    magicLinkBody: "Use the link below to sign in. It works once and expires shortly.",
    magicLinkFooter: "This link signs in whoever opens it, so don't forward it.",
    magicLinkSubject: "Your sign-in link",
    otpBody: "Enter this code to continue. It expires shortly.",
    otpFooter: "If you didn't request this code, you can ignore this email.",
    otpSubject: "Your one-time code",
    resetPasswordAction: "Reset password",
    resetPasswordBody: "Choose a new password using the link below. It expires shortly.",
    resetPasswordFooter: "If you didn't ask to reset your password, ignore this email — nothing has changed.",
    resetPasswordSubject: "Reset your password",
    securityNoticeAction: "Review your account",
    securityNoticeFooter: "If this wasn't you, change your password and review your active sessions.",
    verifyEmailAction: "Verify email",
    verifyEmailBody: "Confirm this address to finish setting up your account.",
    verifyEmailFooter: "If you didn't create this account, you can ignore this email.",
    verifyEmailSubject: "Verify your email address",
});

/**
 * The tables that ship, keyed by lowercase BCP 47 language tag — the same set
 * `@lunora/auth-ui` ships for its screens, so a German UI sends German mail. Add
 * a language by adding a full table here; the parity test fails until it has
 * every key and the same `{placeholder}` tokens.
 */
const BUILT_IN_AUTH_EMAIL_LOCALIZATIONS: Readonly<Record<"de" | "en", Readonly<AuthEmailLocalization>>> = Object.freeze({
    de: DE_AUTH_EMAIL_LOCALIZATION,
    en: DEFAULT_AUTH_EMAIL_LOCALIZATION,
});

interface LinkEmailVariables {
    url: string;
}

interface OtpEmailVariables {
    code: string;
}

interface InvitationEmailVariables {
    /** Optional in better-auth's invitation payload, so the body has a sentence without it. */
    inviterEmail?: string;
    organizationName: string;
    url: string;
}

interface AuthEmails {
    magicLink: EmailTemplate<LinkEmailVariables, AuthEmailLocalization>;
    organizationInvitation: EmailTemplate<InvitationEmailVariables, AuthEmailLocalization>;
    otp: EmailTemplate<OtpEmailVariables, AuthEmailLocalization>;
    resetPassword: EmailTemplate<LinkEmailVariables, AuthEmailLocalization>;
    verifyEmail: EmailTemplate<LinkEmailVariables, AuthEmailLocalization>;
}

type AuthEmailLocalizations = Readonly<Record<string, Partial<AuthEmailLocalization>>>;

const isPlainObject = (value: object): boolean => {
    const prototype: unknown = Object.getPrototypeOf(value);

    return prototype === Object.prototype || prototype === null;
};

/**
 * The strings of one auth email (its keys share a prefix), so a table that translates only, say,
 * verification does not offer its language for the reset mail, where it would outrank a language
 * that translates it. `*Action` is a styled button label the plain text never shows, so it is left
 * out for the same reason. A table that is not a plain object goes through whole, for `withMessages`
 * to refuse: filtering would copy away a class instance's getters and render English without a word.
 */
const ownStrings = (localizations: AuthEmailLocalizations, prefix: string): AuthEmailLocalizations =>
    Object.fromEntries(
        Object.entries(localizations).map(([tag, table]) => [
            tag,
            isPlainObject(table) ? Object.fromEntries(Object.entries(table).filter(([key]) => key.startsWith(prefix) && !key.endsWith("Action"))) : table,
        ]),
    );

/** The plain-text layout: what the styled templates show, in reading order. The URL is printed bare because it is the only way a text part carries a link. */
const paragraphs = (...parts: string[]): string => parts.join("\n\n");

const linkEmail = (prefix: "magicLink" | "resetPassword" | "verifyEmail"): EmailTemplate<LinkEmailVariables, AuthEmailLocalization> =>
    defineEmailTemplate({
        messages: BUILT_IN_AUTH_EMAIL_LOCALIZATIONS,
        render: ({ url }: LinkEmailVariables, { t }) => {
            return {
                subject: t(`${prefix}Subject`),
                text: paragraphs(t(`${prefix}Body`), url, t(`${prefix}Footer`)),
            };
        },
    });

/**
 * Plain-text auth emails in English and German. Each is an `EmailTemplate`, so
 * pass one to `send()` / `queue()` with a `locale`, or `render()` it yourself.
 * `localizations` layers app tables over the built-in ones, as auth-ui's
 * provider prop does: add a language or reword a string, and a key a table
 * leaves out falls back to the built-in string for that locale, then English.
 *
 * The `auth-emails` registry item ships styled React versions with the same
 * names and variables, so switching is an import change.
 */
const createAuthEmails = (options: { localizations?: AuthEmailLocalizations } = {}): AuthEmails => {
    const emails: AuthEmails = {
        magicLink: linkEmail("magicLink"),
        organizationInvitation: defineEmailTemplate({
            messages: BUILT_IN_AUTH_EMAIL_LOCALIZATIONS,
            render: ({ inviterEmail, organizationName, url }: InvitationEmailVariables, { t }) => {
                return {
                    subject: t("invitationSubject", { organization: organizationName }),
                    text: paragraphs(
                        inviterEmail === undefined
                            ? t("invitationBody", { organization: organizationName })
                            : t("invitationBodyFromInviter", { inviter: inviterEmail, organization: organizationName }),
                        url,
                        t("invitationFooter"),
                    ),
                };
            },
        }),
        otp: defineEmailTemplate({
            messages: BUILT_IN_AUTH_EMAIL_LOCALIZATIONS,
            render: ({ code }: OtpEmailVariables, { t }) => {
                return { subject: t("otpSubject"), text: paragraphs(t("otpBody"), code, t("otpFooter")) };
            },
        }),
        resetPassword: linkEmail("resetPassword"),
        verifyEmail: linkEmail("verifyEmail"),
    };

    const { localizations } = options;

    if (localizations === undefined) {
        return emails;
    }

    return {
        magicLink: emails.magicLink.withMessages(ownStrings(localizations, "magicLink")),
        organizationInvitation: emails.organizationInvitation.withMessages(ownStrings(localizations, "invitation")),
        otp: emails.otp.withMessages(ownStrings(localizations, "otp")),
        resetPassword: emails.resetPassword.withMessages(ownStrings(localizations, "resetPassword")),
        verifyEmail: emails.verifyEmail.withMessages(ownStrings(localizations, "verifyEmail")),
    };
};

export type { AuthEmailLocalization, AuthEmails, InvitationEmailVariables, LinkEmailVariables, OtpEmailVariables };
export { BUILT_IN_AUTH_EMAIL_LOCALIZATIONS, createAuthEmails, DEFAULT_AUTH_EMAIL_LOCALIZATION };
