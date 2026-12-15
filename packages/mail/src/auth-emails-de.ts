import type { AuthEmailLocalization } from "./auth-emails";

/**
 * German auth emails, formal "Sie" like `@lunora/auth-ui`'s German table — the
 * register a transactional email from a product is expected to use.
 */
const DE_AUTH_EMAIL_LOCALIZATION: Readonly<AuthEmailLocalization> = Object.freeze({
    invitationAction: "Einladung annehmen",
    invitationBody: "Sie wurden eingeladen, {organization} beizutreten.",
    invitationBodyFromInviter: "{inviter} hat Sie eingeladen, {organization} beizutreten.",
    invitationFooter: "Wenn Sie diese Einladung nicht erwartet haben, können Sie diese E-Mail ignorieren.",
    invitationSubject: "Treten Sie {organization} bei",
    magicLinkAction: "Anmelden",
    magicLinkBody: "Melden Sie sich über den folgenden Link an. Er funktioniert nur einmal und läuft bald ab.",
    magicLinkFooter: "Dieser Link meldet jeden an, der ihn öffnet – leiten Sie ihn deshalb nicht weiter.",
    magicLinkSubject: "Ihr Anmeldelink",
    otpBody: "Geben Sie diesen Code ein, um fortzufahren. Er läuft bald ab.",
    otpFooter: "Wenn Sie diesen Code nicht angefordert haben, können Sie diese E-Mail ignorieren.",
    otpSubject: "Ihr Einmalcode",
    resetPasswordAction: "Passwort zurücksetzen",
    resetPasswordBody: "Wählen Sie über den folgenden Link ein neues Passwort. Der Link läuft bald ab.",
    resetPasswordFooter: "Wenn Sie kein neues Passwort angefordert haben, ignorieren Sie diese E-Mail – es wurde nichts geändert.",
    resetPasswordSubject: "Passwort zurücksetzen",
    securityNoticeAction: "Konto überprüfen",
    securityNoticeFooter: "Falls Sie das nicht waren, ändern Sie Ihr Passwort und überprüfen Sie Ihre aktiven Sitzungen.",
    verifyEmailAction: "E-Mail-Adresse bestätigen",
    verifyEmailBody: "Bestätigen Sie diese Adresse, um die Einrichtung Ihres Kontos abzuschließen.",
    verifyEmailFooter: "Wenn Sie dieses Konto nicht erstellt haben, können Sie diese E-Mail ignorieren.",
    verifyEmailSubject: "Bestätigen Sie Ihre E-Mail-Adresse",
});

export default DE_AUTH_EMAIL_LOCALIZATION;
