/**
 * Transactional email templates for the auth flows — the messages better-auth
 * sends: verify your address, reset your password, a magic link, a one-time
 * code, an organization invitation, and the security notices that follow a
 * change.
 *
 * # Why these live here and not beside the cards
 *
 * They are rendered by the **Worker**, not by the UI: `sendAuthEmail` in
 * `lunora/auth/index.ts` calls `renderEmail(<VerifyEmail … />)` from
 * `@lunora/mail`. That makes them framework-agnostic in the way that matters —
 * a Vue or Svelte app sends exactly the same mail — even though they are written
 * in TSX, because `renderEmail` is what turns them into HTML (React's server
 * renderer) and text (converted from that HTML).
 *
 * They ship as the separate `auth-emails` registry item rather than inside
 * `auth-ui-<framework>`, so a project only takes on `react` +
 * `react-dom` when it actually wants styled mail. Without the item,
 * the base `auth` item's plain-text bodies still work.
 *
 * # Languages
 *
 * The strings come from `@lunora/mail`'s auth email tables — English and German
 * built in, the same set auth-ui ships for its screens — so the plain-text
 * `createAuthEmails()` and these styled templates always say the same thing.
 * {@link createStyledAuthEmails} returns them as localized templates under the
 * same names, with the same variables; render one with a `locale` and each
 * string falls back `de-AT` → `de` → English.
 *
 * # Styling
 *
 * Inline styles only, and a table-free single-column layout. Every serious mail
 * client strips `<style>` blocks and most ignore flexbox and grid; `@media` is
 * unreliable. This is the subset that renders the same in Gmail, Outlook and
 * Apple Mail, so resist moving it to a stylesheet.
 */
import type { AuthEmailLocalization, AuthEmails, EmailTemplate } from "@lunora/mail";
import { BUILT_IN_AUTH_EMAIL_LOCALIZATIONS, DEFAULT_AUTH_EMAIL_LOCALIZATION, defineEmailTemplate, formatMessage } from "@lunora/mail";
import type { ReactElement } from "react";

/** The one place the palette lives, so all six templates stay a set. */
const COLORS = {
    background: "#f6f7f9",
    border: "#e5e7eb",
    muted: "#6b7280",
    surface: "#ffffff",
    text: "#111827",
} as const;

const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

interface LayoutProps {
    children: ReactElement | ReactElement[];
    /** Shown small and grey under the main content. */
    footer?: string;
    /** See {@link langOf}. */
    footerLang?: string;
    heading: string;
    headingLang?: string;
    /** The `lang` of the document, so a screen reader reads the mail in the right voice. */
    locale: string;
    /** Your app's name, used in the masthead. */
    product?: string;
}

/** Scripts written right to left, by ISO 15924 code. */
const RTL_SCRIPTS = new Set(["Adlm", "Arab", "Hebr", "Mand", "Nkoo", "Rohg", "Samr", "Syrc", "Thaa", "Yezi"]);

/** The direction of a tag's likely script (`ar` is Arab, so `rtl`); an unparseable tag reads left to right. */
const directionOf = (tag: string): "ltr" | "rtl" => {
    try {
        return RTL_SCRIPTS.has(new Intl.Locale(tag).maximize().script ?? "") ? "rtl" : "ltr";
    } catch {
        return "ltr";
    }
};

/**
 * A `dir` for a string in `lang` inside a `locale` document, set only where the two run in different
 * directions: an English fallback in an Arabic mail would otherwise take the document's right-to-left order.
 */
const directionAgainst = (lang: string | undefined, locale: string): "ltr" | "rtl" | undefined =>
    lang === undefined || directionOf(lang) === directionOf(locale) ? undefined : directionOf(lang);

/**
 * The shared shell. `maxWidth` with `margin: auto` rather than a centering
 * table: the table trick exists for Outlook 2007-2013, which is below the floor
 * this package targets, and it makes every template three times longer.
 */
const Layout = ({ children, footer, footerLang, heading, headingLang, locale, product = "Lunora" }: LayoutProps): ReactElement => (
    <html dir={directionOf(locale) === "rtl" ? "rtl" : undefined} lang={locale}>
        <body style={{ backgroundColor: COLORS.background, fontFamily: FONT, margin: 0, padding: "32px 16px" }}>
            <div
                style={{
                    backgroundColor: COLORS.surface,
                    border: `1px solid ${COLORS.border}`,
                    borderRadius: "8px",
                    margin: "0 auto",
                    maxWidth: "480px",
                    padding: "32px",
                }}
            >
                <p style={{ color: COLORS.muted, fontSize: "13px", margin: "0 0 24px" }}>{product}</p>
                <h1
                    dir={directionAgainst(headingLang, locale)}
                    lang={headingLang}
                    style={{ color: COLORS.text, fontSize: "20px", fontWeight: 600, margin: "0 0 16px" }}
                >
                    {heading}
                </h1>
                {children}
                {footer === undefined ? null : (
                    <p dir={directionAgainst(footerLang, locale)} lang={footerLang} style={{ color: COLORS.muted, fontSize: "12px", margin: "24px 0 0" }}>
                        {footer}
                    </p>
                )}
            </div>
        </body>
    </html>
);

/** `locale` is the document's, to set a `dir` where `lang` runs the other way. */
const Paragraph = ({ children, lang, locale }: { children: string; lang?: string; locale: string }): ReactElement => (
    <p dir={directionAgainst(lang, locale)} lang={lang} style={{ color: COLORS.text, fontSize: "14px", lineHeight: 1.6, margin: "0 0 16px" }}>
        {children}
    </p>
);

/**
 * The call-to-action.
 *
 * The raw URL is printed underneath on purpose: a link whose text is a verb is
 * unverifiable, and enough clients mangle or strip buttons that a user needs
 * something to copy. It is also the only way the plain-text rendering carries
 * the link at all.
 */
const ActionButton = ({ label, lang, locale, url }: { label: string; lang?: string; locale: string; url: string }): ReactElement => (
    <>
        <a
            dir={directionAgainst(lang, locale)}
            href={url}
            lang={lang}
            style={{
                backgroundColor: COLORS.text,
                borderRadius: "6px",
                color: COLORS.surface,
                display: "inline-block",
                fontSize: "14px",
                fontWeight: 500,
                padding: "10px 18px",
                textDecoration: "none",
            }}
        >
            {label}
        </a>
        <p dir="ltr" style={{ color: COLORS.muted, fontSize: "12px", margin: "16px 0 0", wordBreak: "break-all" }}>
            {url}
        </p>
    </>
);

/** A one-time code, spaced so it is readable and selectable. */
const CodeBlock = ({ code }: { code: string }): ReactElement => (
    <p
        dir="ltr"
        style={{
            backgroundColor: COLORS.background,
            border: `1px solid ${COLORS.border}`,
            borderRadius: "6px",
            color: COLORS.text,
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            fontSize: "24px",
            letterSpacing: "0.2em",
            margin: "0 0 16px",
            padding: "16px",
            textAlign: "center",
        }}
    >
        {code}
    </p>
);

/**
 * What every template takes besides its own variables. Rendered through
 * {@link createStyledAuthEmails} these are filled from the send's locale; set
 * them yourself to render a component directly.
 */
interface LocalizedProps {
    /** BCP 47 tag for `<html lang>`; defaults to `en`. */
    locale?: string;
    /** The tag each string came from, where a partial table fell back; every string is in `locale` without it. */
    localeOf?: (key: keyof AuthEmailLocalization) => string;
    /** The resolved string table; defaults to English. */
    localization?: AuthEmailLocalization;
    product?: string;
}

/**
 * A `lang` for a string whose table differs from the document's, so a screen reader reads an
 * English fallback inside a French mail in an English voice. `undefined` when it matches.
 */
const langOf = (
    locale: string,
    localeOf: LocalizedProps["localeOf"],
    localization: AuthEmailLocalization,
    key: keyof AuthEmailLocalization,
): string | undefined => {
    // Rendered directly on the built-in table with no `localeOf`, the string is English whatever `locale` says.
    const source = localeOf?.(key) ?? (localization === DEFAULT_AUTH_EMAIL_LOCALIZATION ? "en" : undefined);

    return source === undefined || source === locale ? undefined : source;
};

interface LinkEmailProps extends LocalizedProps {
    url: string;
}

type LinkEmailKind = "magicLink" | "resetPassword" | "verifyEmail";

/** The three link emails differ only in their strings, so one body serves all of them. */
const linkEmail =
    (kind: LinkEmailKind) =>
    ({ locale = "en", localeOf, localization = DEFAULT_AUTH_EMAIL_LOCALIZATION, product, url }: LinkEmailProps): ReactElement => (
        <Layout
            footer={localization[`${kind}Footer`]}
            footerLang={langOf(locale, localeOf, localization, `${kind}Footer`)}
            heading={localization[`${kind}Subject`]}
            headingLang={langOf(locale, localeOf, localization, `${kind}Subject`)}
            locale={locale}
            product={product}
        >
            <Paragraph lang={langOf(locale, localeOf, localization, `${kind}Body`)} locale={locale}>
                {localization[`${kind}Body`]}
            </Paragraph>
            <ActionButton label={localization[`${kind}Action`]} lang={langOf(locale, localeOf, localization, `${kind}Action`)} locale={locale} url={url} />
        </Layout>
    );

/** Sent by `emailVerification.sendVerificationEmail`. */
const VerifyEmail = linkEmail("verifyEmail");

/** Sent by `emailAndPassword.sendResetPassword`. */
const ResetPasswordEmail = linkEmail("resetPassword");

/** Sent by the `magicLink` plugin. */
const MagicLinkEmail = linkEmail("magicLink");

const LINK_EMAILS: Readonly<Record<LinkEmailKind, typeof VerifyEmail>> = {
    magicLink: MagicLinkEmail,
    resetPassword: ResetPasswordEmail,
    verifyEmail: VerifyEmail,
};

interface OtpEmailProps extends LocalizedProps {
    code: string;
}

/** Sent by the `emailOTP` plugin, for sign-in, verification, and password reset. */
const OtpEmail = ({ code, locale = "en", localeOf, localization = DEFAULT_AUTH_EMAIL_LOCALIZATION, product }: OtpEmailProps): ReactElement => (
    <Layout
        footer={localization.otpFooter}
        footerLang={langOf(locale, localeOf, localization, "otpFooter")}
        heading={localization.otpSubject}
        headingLang={langOf(locale, localeOf, localization, "otpSubject")}
        locale={locale}
        product={product}
    >
        <Paragraph lang={langOf(locale, localeOf, localization, "otpBody")} locale={locale}>
            {localization.otpBody}
        </Paragraph>
        <CodeBlock code={code} />
    </Layout>
);

interface InvitationEmailProps extends LocalizedProps {
    inviterEmail?: string;
    organizationName: string;
    url: string;
}

/** Sent when `organization.inviteMember` creates an invitation. */
const OrganizationInvitationEmail = ({
    inviterEmail,
    locale = "en",
    localeOf,
    localization = DEFAULT_AUTH_EMAIL_LOCALIZATION,
    organizationName,
    product,
    url,
}: InvitationEmailProps): ReactElement => (
    <Layout
        footer={localization.invitationFooter}
        footerLang={langOf(locale, localeOf, localization, "invitationFooter")}
        heading={formatMessage(localization.invitationSubject, { organization: organizationName })}
        headingLang={langOf(locale, localeOf, localization, "invitationSubject")}
        locale={locale}
        product={product}
    >
        <Paragraph lang={langOf(locale, localeOf, localization, inviterEmail === undefined ? "invitationBody" : "invitationBodyFromInviter")} locale={locale}>
            {inviterEmail === undefined
                ? formatMessage(localization.invitationBody, { organization: organizationName })
                : formatMessage(localization.invitationBodyFromInviter, { inviter: inviterEmail, organization: organizationName })}
        </Paragraph>
        <ActionButton label={localization.invitationAction} lang={langOf(locale, localeOf, localization, "invitationAction")} locale={locale} url={url} />
    </Layout>
);

interface NoticeEmailProps extends LocalizedProps {
    /** What changed, e.g. "Your password was changed" — in the recipient's language, since only you know the event. */
    heading: string;
    message: string;
    /** Where to go if it wasn't them. */
    url?: string;
}

/**
 * The after-the-fact security notices — password changed, email changed, a new
 * device signed in.
 *
 * One template rather than three, because the only thing that differs is the
 * sentence: they all say "this happened, and here is what to do if it wasn't
 * you". Splitting them would be three files that drift apart.
 */
const SecurityNoticeEmail = ({
    heading,
    locale = "en",
    localeOf,
    localization = DEFAULT_AUTH_EMAIL_LOCALIZATION,
    message,
    product,
    url,
}: NoticeEmailProps): ReactElement => (
    <Layout
        footer={localization.securityNoticeFooter}
        footerLang={langOf(locale, localeOf, localization, "securityNoticeFooter")}
        heading={heading}
        locale={locale}
        product={product}
    >
        <Paragraph locale={locale}>{message}</Paragraph>
        {url === undefined ? (
            <></>
        ) : (
            <ActionButton
                label={localization.securityNoticeAction}
                lang={langOf(locale, localeOf, localization, "securityNoticeAction")}
                locale={locale}
                url={url}
            />
        )}
    </Layout>
);

const isPlainObject = (value: unknown): boolean => {
    // A JSON-loaded table can be `null`, which `getPrototypeOf` throws on before `withMessages` could name its locale.
    if (typeof value !== "object" || value === null) {
        return false;
    }

    const prototype: unknown = Object.getPrototypeOf(value);

    return prototype === Object.prototype || prototype === null;
};

/**
 * The auth emails as localized templates — the same names and variables as
 * `@lunora/mail`'s plain-text `createAuthEmails()`, rendered as styled HTML with
 * a text part. `localizations` layers app tables over the built-in English and
 * German ones; a key a table leaves out falls back per key.
 *
 * ```ts
 * const emails = createStyledAuthEmails({ product: "Acme" });
 * const { html, subject, text } = await emails.resetPassword.render({ url }, { locale: "de-AT" });
 * ```
 */
const createStyledAuthEmails = (options: { localizations?: Readonly<Record<string, Partial<AuthEmailLocalization>>>; product?: string } = {}): AuthEmails => {
    const { localizations, product } = options;
    // Each template gets only its own strings (its keys share a prefix), so a table that translates only one email
    // does not offer its language for the others, where it would outrank a language that translates them.
    // A table that is not a plain object goes through whole, for `withMessages` to refuse: filtering would copy away
    // a class instance's getters and render English without a word.
    const localized = <V,>(template: EmailTemplate<V, AuthEmailLocalization>, prefix: string): EmailTemplate<V, AuthEmailLocalization> =>
        localizations === undefined
            ? template
            : template.withMessages(
                  Object.fromEntries(
                      Object.entries(localizations).map(([tag, table]) => [
                          tag,
                          isPlainObject(table) ? Object.fromEntries(Object.entries(table).filter(([key]) => key.startsWith(prefix))) : table,
                      ]),
                  ),
              );

    const linkTemplate = (kind: LinkEmailKind): EmailTemplate<{ url: string }, AuthEmailLocalization> =>
        localized(
            defineEmailTemplate({
                messages: BUILT_IN_AUTH_EMAIL_LOCALIZATIONS,
                render: ({ url }: { url: string }, { locale, localeOf, messages }) => {
                    const Email = LINK_EMAILS[kind];

                    return {
                        react: <Email locale={locale} localeOf={localeOf} localization={messages} product={product} url={url} />,
                        subject: messages[`${kind}Subject`],
                    };
                },
            }),
            kind,
        );

    return {
        magicLink: linkTemplate("magicLink"),
        organizationInvitation: localized(
            defineEmailTemplate({
                messages: BUILT_IN_AUTH_EMAIL_LOCALIZATIONS,
                render: (variables: { inviterEmail?: string; organizationName: string; url: string }, { locale, localeOf, messages, t }) => {
                    return {
                        react: (
                            <OrganizationInvitationEmail
                                inviterEmail={variables.inviterEmail}
                                locale={locale}
                                localeOf={localeOf}
                                localization={messages}
                                organizationName={variables.organizationName}
                                product={product}
                                url={variables.url}
                            />
                        ),
                        subject: t("invitationSubject", { organization: variables.organizationName }),
                    };
                },
            }),
            "invitation",
        ),
        otp: localized(
            defineEmailTemplate({
                messages: BUILT_IN_AUTH_EMAIL_LOCALIZATIONS,
                render: ({ code }: { code: string }, { locale, localeOf, messages }) => {
                    return {
                        react: <OtpEmail code={code} locale={locale} localeOf={localeOf} localization={messages} product={product} />,
                        subject: messages.otpSubject,
                    };
                },
            }),
            "otp",
        ),
        resetPassword: linkTemplate("resetPassword"),
        verifyEmail: linkTemplate("verifyEmail"),
    };
};

export type { InvitationEmailProps, LinkEmailProps, LocalizedProps, NoticeEmailProps, OtpEmailProps };
export { createStyledAuthEmails, MagicLinkEmail, OrganizationInvitationEmail, OtpEmail, ResetPasswordEmail, SecurityNoticeEmail, VerifyEmail };
