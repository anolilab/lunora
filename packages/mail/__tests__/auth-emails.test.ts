import { describe, expect, it, vi } from "vitest";

import { BUILT_IN_AUTH_EMAIL_LOCALIZATIONS, createAuthEmails, DEFAULT_AUTH_EMAIL_LOCALIZATION } from "../src/auth-emails";
import createMailer from "../src/create-mailer";
import type { MailTransport, SendPayload } from "../src/types";

const PLACEHOLDER = /\{\w+\}/gu;
const tokens = (message: string): string[] => [...message.matchAll(PLACEHOLDER)].map(([token]) => token).toSorted((a, b) => a.localeCompare(b));

describe("built-in auth email localizations", () => {
    it.each(Object.entries(BUILT_IN_AUTH_EMAIL_LOCALIZATIONS))("%s has every key, each non-empty and with the English tokens", (_tag, table) => {
        expect.hasAssertions();

        expect(Object.keys(table).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(
            Object.keys(DEFAULT_AUTH_EMAIL_LOCALIZATION).toSorted((a, b) => a.localeCompare(b)),
        );

        for (const [key, english] of Object.entries(DEFAULT_AUTH_EMAIL_LOCALIZATION)) {
            const message = table[key as keyof typeof table];

            expect(message).not.toBe("");
            expect(tokens(message)).toStrictEqual(tokens(english));
        }
    });
});

describe(createAuthEmails, () => {
    const emails = createAuthEmails();

    it("renders German for a regional German locale and English for an unknown one", async () => {
        expect.assertions(3);

        const german = await emails.resetPassword.render({ url: "https://x.dev/r" }, { locale: "de-AT" });

        expect(german.subject).toBe("Passwort zurücksetzen");
        expect(german.text).toContain("https://x.dev/r");
        await expect(emails.resetPassword.render({ url: "https://x.dev/r" }, { locale: "pt-BR" })).resolves.toMatchObject({ subject: "Reset your password" });
    });

    it("fills the organization and inviter, with a sentence for an unknown inviter", async () => {
        expect.assertions(3);

        const named = await emails.organizationInvitation.render(
            { inviterEmail: "ada@x.dev", organizationName: "Acme", url: "https://x.dev/i" },
            { locale: "de" },
        );
        const anonymous = await emails.organizationInvitation.render({ organizationName: "Acme", url: "https://x.dev/i" });

        expect(named.subject).toBe("Treten Sie Acme bei");
        expect(named.text).toContain("ada@x.dev hat Sie eingeladen, Acme beizutreten.");
        expect(anonymous.text).toContain("You've been invited to join Acme.");
    });

    it("puts the one-time code in the body", async () => {
        expect.assertions(1);

        await expect(emails.otp.render({ code: "123456" })).resolves.toMatchObject({ text: expect.stringContaining("123456") });
    });

    it("layers app localizations over the built-in tables, falling back per key", async () => {
        expect.assertions(2);

        const french = createAuthEmails({
            localizations: { de: { verifyEmailSubject: "E-Mail bestätigen" }, fr: { verifyEmailSubject: "Vérifiez votre adresse" } },
        });

        await expect(french.verifyEmail.render({ url: "u" }, { locale: "fr-CA" })).resolves.toMatchObject({
            subject: "Vérifiez votre adresse",
            text: expect.stringContaining(DEFAULT_AUTH_EMAIL_LOCALIZATION.verifyEmailBody),
        });
        await expect(french.verifyEmail.render({ url: "u" }, { locale: "de" })).resolves.toMatchObject({
            subject: "E-Mail bestätigen",
            text: expect.stringContaining(BUILT_IN_AUTH_EMAIL_LOCALIZATIONS.de.verifyEmailBody),
        });
    });
});

describe("a localized send", () => {
    const capture = (): { sent: SendPayload[]; transport: MailTransport } => {
        const sent: SendPayload[] = [];

        return {
            sent,
            transport: {
                send: vi.fn<MailTransport["send"]>(async (payload) => {
                    sent.push(payload);

                    return { id: "id" };
                }),
            },
        };
    };

    it("renders the template in the send's locale", async () => {
        expect.assertions(1);

        const { sent, transport } = capture();

        await createMailer({ from: "noreply@x.test", transport }).send({
            locale: "de-AT",
            template: createAuthEmails().magicLink.with({ url: "https://x.dev/m" }),
            to: "ada@x.dev",
        });

        expect(sent[0]).toMatchObject({ subject: "Ihr Anmeldelink", text: expect.stringContaining("https://x.dev/m"), to: "ada@x.dev" });
    });

    it("enqueues the rendered mail, not the template", async () => {
        expect.assertions(2);

        const enqueued: unknown[] = [];
        const { transport } = capture();

        await createMailer({
            from: "noreply@x.test",
            queue: {
                send: async (body) => {
                    enqueued.push(body);
                },
            },
            transport,
        }).queue({
            idempotencyKey: "k",
            locale: "de",
            template: createAuthEmails().otp.with({ code: "424242" }),
            to: "ada@x.dev",
        });

        expect(enqueued[0]).toMatchObject({ subject: "Ihr Einmalcode", text: expect.stringContaining("424242") });
        expect(enqueued[0]).not.toHaveProperty("template");
    });
});
