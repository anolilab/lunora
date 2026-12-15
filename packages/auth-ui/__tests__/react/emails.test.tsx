import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
    createStyledAuthEmails,
    MagicLinkEmail,
    OrganizationInvitationEmail,
    OtpEmail,
    ResetPasswordEmail,
    SecurityNoticeEmail,
    VerifyEmail,
} from "../../src/emails";

const FRENCH_HEADING = /<h1 style="[^"]*">Votre code<\/h1>/u;
const ENGLISH_BODY = /<p lang="en" style="[^"]*">Enter this code to continue\./u;
const LTR_ENGLISH_FOOTER = /<p dir="ltr" lang="en" style="[^"]*">If you didn/u;
const LTR_CODE = /<p dir="ltr" style="[^"]*">424242/u;

/**
 * These are rendered by `@react-email/render` in production, not by
 * testing-library — but that package walks the same React tree, so rendering
 * here is enough to catch the failure that actually happens: a template whose
 * action URL or code never reaches the markup, which ships as an email nobody
 * can act on.
 */
const html = (element: Parameters<typeof render>[0]): string => render(element).container.innerHTML;

describe("auth email templates", () => {
    it("puts the action URL in the markup, and in copyable plain text", () => {
        expect.assertions(4);

        // Twice on purpose: once as the button's href, once as visible text.
        // Mail clients mangle buttons often enough that the bare URL is the
        // only reliable way for a user to act on the message.
        for (const element of [<VerifyEmail key="verify" url="https://x.dev/v?t=1" />, <ResetPasswordEmail key="reset" url="https://x.dev/r?t=2" />]) {
            const markup = html(element);

            expect(markup).toContain("href=");
            expect(markup.split("https://x.dev").length - 1).toBeGreaterThanOrEqual(2);
        }
    });

    it("renders the magic link", () => {
        expect.assertions(1);

        expect(html(<MagicLinkEmail url="https://x.dev/m" />)).toContain("https://x.dev/m");
    });

    it("renders the one-time code", () => {
        expect.assertions(1);

        expect(html(<OtpEmail code="123456" />)).toContain("123456");
    });

    it("names the organization and the inviter", () => {
        expect.assertions(2);

        const markup = html(<OrganizationInvitationEmail inviterEmail="ada@x.dev" organizationName="Acme" url="https://x.dev/i" />);

        expect(markup).toContain("Acme");
        expect(markup).toContain("ada@x.dev");
    });

    it("still reads sensibly when the inviter is unknown", () => {
        expect.assertions(1);

        // `inviterEmail` is optional in better-auth's invitation payload, so the
        // sentence has to work without it rather than rendering "undefined".
        const markup = html(<OrganizationInvitationEmail organizationName="Acme" url="https://x.dev/i" />);

        expect(markup).not.toContain("undefined");
    });

    it("renders a security notice without an action URL", () => {
        expect.assertions(2);

        const markup = html(<SecurityNoticeEmail heading="Your password was changed" message="This happened just now." />);

        expect(markup).toContain("Your password was changed");
        expect(markup).not.toContain("href=");
    });

    it("marks the built-in English strings as English in a directly rendered mail of another locale", () => {
        expect.assertions(2);

        const markup = html(<SecurityNoticeEmail heading="Passwort geändert" locale="de" message="Das ist gerade passiert." url="https://x.dev/a" />);

        // The caller's German heading and message take the document's language; the built-in footer and action are English.
        expect(markup.match(/lang="en"/gu)).toHaveLength(2);
        expect(html(<VerifyEmail locale="de" url="https://x.dev/v" />).match(/lang="en"/gu)).toHaveLength(4);
    });

    it("uses the app's own product name in the masthead", () => {
        expect.assertions(1);

        expect(html(<VerifyEmail product="Acme" url="https://x.dev/v" />)).toContain("Acme");
    });
});

describe(createStyledAuthEmails, () => {
    it("renders German markup, subject and lang for a regional German locale", async () => {
        expect.assertions(4);

        const {
            html: markup,
            subject,
            text,
        } = await createStyledAuthEmails({ product: "Acme" }).verifyEmail.render({ url: "https://x.dev/v" }, { locale: "de-AT" });

        expect(subject).toBe("Bestätigen Sie Ihre E-Mail-Adresse");
        expect(markup).toContain('lang="de"');
        expect(markup).toContain("E-Mail-Adresse bestätigen");
        expect(text).toContain("https://x.dev/v");
    });

    it("falls back to English per key under a partial app table", async () => {
        expect.assertions(2);

        const { html: markup, subject } = await createStyledAuthEmails({ localizations: { fr: { otpSubject: "Votre code" } } }).otp.render(
            { code: "424242" },
            { locale: "fr" },
        );

        expect(subject).toBe("Votre code");
        expect(markup).toContain("Enter this code to continue.");
    });

    it("offers a language only for the emails its app table translates", () => {
        expect.assertions(2);

        const emails = createStyledAuthEmails({ localizations: { fr: { verifyEmailSubject: "Vérifiez votre adresse" } } });

        expect(emails.verifyEmail.locales).toContain("fr");
        // Offered for the other emails, French would outrank a German they do translate.
        expect(
            [emails.resetPassword, emails.otp, emails.magicLink, emails.organizationInvitation].filter(({ locales }) => locales.includes("fr")),
        ).toStrictEqual([]);
    });

    it("refuses an app table that is not a plain object instead of sending English", () => {
        expect.assertions(1);

        class French {
            readonly #subject = "Réinitialisez votre mot de passe";

            public get resetPasswordSubject(): string {
                return this.#subject;
            }
        }

        expect(() => createStyledAuthEmails({ localizations: { fr: new French() } })).toThrow('the "fr" email catalog must be a plain object');
    });

    it("names the locale of a null app table, as a JSON-loaded one can be", () => {
        expect.assertions(1);

        expect(() => createStyledAuthEmails({ localizations: JSON.parse('{ "fr": null }') as Record<string, never> })).toThrow(
            'the "fr" email catalog must be a plain object',
        );
    });

    it("marks the strings that fell back to another language with their own lang", async () => {
        expect.assertions(4);

        const { html: markup = "" } = await createStyledAuthEmails({ localizations: { fr: { otpSubject: "Votre code" } } }).otp.render(
            { code: "424242" },
            { locale: "fr" },
        );

        expect(markup).toContain('<html lang="fr">');
        // The French heading takes the document's language; the English body and footer say they are English.
        expect(markup).toMatch(FRENCH_HEADING);
        expect(markup).toMatch(ENGLISH_BODY);
        expect(markup.match(/<p lang="en"/gu)).toHaveLength(2);
    });

    it("sets a right-to-left direction for an Arabic mail, and keeps English fallbacks and codes left to right", async () => {
        expect.assertions(4);

        const emails = createStyledAuthEmails({ localizations: { ar: { otpBody: "أدخل هذا الرمز للمتابعة.", otpSubject: "رمزك" } } });
        const { html: markup = "" } = await emails.otp.render({ code: "424242" }, { locale: "ar" });
        const { html: link = "" } = await emails.verifyEmail.render({ url: "https://x.dev/v" }, { locale: "ar" });

        expect(markup).toContain('<html dir="rtl" lang="ar">');
        expect(markup).toMatch(LTR_ENGLISH_FOOTER);
        expect(markup).toMatch(LTR_CODE);
        // Nothing translates the verification mail into Arabic, so it stays English and left to right.
        expect(link).toContain('<html lang="en">');
    });

    it("names the organization and inviter in the recipient's language", async () => {
        expect.assertions(2);

        const { html: markup, subject } = await createStyledAuthEmails().organizationInvitation.render(
            { inviterEmail: "ada@x.dev", organizationName: "Acme", url: "https://x.dev/i" },
            { locale: "de" },
        );

        expect(subject).toBe("Treten Sie Acme bei");
        expect(markup).toContain("ada@x.dev hat Sie eingeladen, Acme beizutreten.");
    });
});
