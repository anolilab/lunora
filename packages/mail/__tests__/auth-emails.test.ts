import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";

import { BUILT_IN_AUTH_EMAIL_LOCALIZATIONS, createAuthEmails, DEFAULT_AUTH_EMAIL_LOCALIZATION } from "../src/auth-emails";
import type { MailboxSink } from "../src/capture-transport";
import { createCaptureTransport } from "../src/capture-transport";
import createMailer from "../src/create-mailer";
import type { PreparedEmail } from "../src/localize";
import { negotiateLocale } from "../src/localize";
import type { MailTransport, QueueLike, SendOptions, SendPayload, TemplateSendOptions } from "../src/types";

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

describe("built-in auth email tables", () => {
    it("cannot be edited in place, so one template's customization cannot leak into another's mail", async () => {
        expect.assertions(4);

        const before = await createAuthEmails().verifyEmail.render({ url: "https://x.dev/v" });

        expect(() => {
            (DEFAULT_AUTH_EMAIL_LOCALIZATION as { verifyEmailSubject: string }).verifyEmailSubject = "Hacked";
        }).toThrow(TypeError);
        expect(() => {
            (BUILT_IN_AUTH_EMAIL_LOCALIZATIONS.de as { verifyEmailSubject: string }).verifyEmailSubject = "Gehackt";
        }).toThrow(TypeError);
        expect(() => {
            (BUILT_IN_AUTH_EMAIL_LOCALIZATIONS as Record<string, unknown>)["fr"] = {};
        }).toThrow(TypeError);
        await expect(createAuthEmails().verifyEmail.render({ url: "https://x.dev/v" })).resolves.toStrictEqual(before);
    });

    it("are typed read-only, so an in-place edit is a type error rather than a runtime throw", () => {
        expect.assertions(2);

        expect(() => {
            // @ts-expect-error -- the default table is frozen
            DEFAULT_AUTH_EMAIL_LOCALIZATION.verifyEmailSubject = "Hacked";
        }).toThrow(TypeError);
        expect(() => {
            // @ts-expect-error -- each built-in table is frozen
            BUILT_IN_AUTH_EMAIL_LOCALIZATIONS.de.verifyEmailSubject = "Gehackt";
        }).toThrow(TypeError);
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

describe("app localizations per auth email", () => {
    it("offers a language only for the emails its table translates", () => {
        expect.assertions(3);

        const emails = createAuthEmails({ localizations: { fr: { verifyEmailSubject: "Vérifiez votre adresse" } } });

        expect(emails.verifyEmail.locales).toContain("fr");
        expect(negotiateLocale("fr, de;q=0.8", emails.verifyEmail.locales)).toBe("fr");
        // A French table for verification alone must not outrank the German reset and one-time-code mail.
        expect(
            [emails.resetPassword, emails.otp, emails.magicLink, emails.organizationInvitation].map(({ locales }) => negotiateLocale("fr, de;q=0.8", locales)),
        ).toStrictEqual(["de", "de", "de", "de"]);
    });

    it("does not offer a language for a button label the plain text never shows", async () => {
        expect.assertions(2);

        const emails = createAuthEmails({ localizations: { fr: { invitationAction: "Accepter", resetPasswordAction: "Réinitialiser" } } });

        expect(negotiateLocale("fr, de;q=0.8", emails.resetPassword.locales)).toBe("de");
        expect(negotiateLocale("fr, de;q=0.8", emails.organizationInvitation.locales)).toBe("de");
    });

    it("refuses a table that is not a plain object instead of sending English", () => {
        expect.assertions(1);

        class French {
            readonly #subject = "Réinitialisez votre mot de passe";

            public get resetPasswordSubject(): string {
                return this.#subject;
            }
        }

        expect(() => createAuthEmails({ localizations: { fr: new French() } })).toThrow('the "fr" email catalog must be a plain object');
    });

    it("names the locale of a null table, as a JSON-loaded one can be", () => {
        expect.assertions(1);

        expect(() => createAuthEmails({ localizations: JSON.parse('{ "fr": null }') as Record<string, never> })).toThrow(
            'the "fr" email catalog must be a plain object',
        );
    });
});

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

describe("a localized send", () => {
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

describe("a template send's guards", () => {
    const textOnly = (subject = "Hi"): { render: ReturnType<typeof vi.fn<PreparedEmail["render"]>> } => {
        return {
            render: vi.fn<PreparedEmail["render"]>(async () => {
                return { locale: "en", subject, text: "body" };
            }),
        };
    };

    it("refuses raw content carried in beside a template, without rendering the leftover component", async () => {
        expect.assertions(3);

        const { sent, transport } = capture();
        const leftover = { react: createElement("p", null, "old body"), subject: "Old" } as unknown as Pick<TemplateSendOptions, "react" | "subject">;

        await expect(createMailer({ from: "noreply@x.test", transport }).send({ ...leftover, template: textOnly(), to: "ada@x.dev" })).rejects.toThrow(
            "not both",
        );
        await expect(
            createMailer({ from: "noreply@x.test", transport }).send({ react: leftover.react, template: textOnly(), to: "ada@x.dev" }),
        ).rejects.toThrow("not both");
        expect(sent).toStrictEqual([]);
    });

    it("rejects spreading a plain send's options into a template send at compile time", async () => {
        expect.assertions(1);

        const plain: SendOptions = { react: createElement("p"), subject: "Old", to: "ada@x.dev" };
        const mailer = createMailer({ from: "noreply@x.test", transport: capture().transport });

        await expect(
            // @ts-expect-error -- a template send takes no subject or body of its own
            mailer.send({ ...plain, template: textOnly() }),
        ).rejects.toThrow("not both");
    });

    it("reports a missing queue binding without rendering the template", async () => {
        expect.assertions(2);

        const template = textOnly();

        await expect(createMailer({ from: "noreply@x.test", transport: capture().transport }).queue({ template, to: "ada@x.dev" })).rejects.toThrow(
            "`queue` binding is required",
        );
        expect(template.render).not.toHaveBeenCalled();
    });

    it("refuses an empty rendered subject on send and on queue", async () => {
        expect.assertions(3);

        const { sent, transport } = capture();
        const enqueue = vi.fn<QueueLike["send"]>(async () => undefined);
        const mailer = createMailer({ from: "noreply@x.test", queue: { send: enqueue }, transport });

        await expect(mailer.send({ template: textOnly(""), to: "ada@x.dev" })).rejects.toThrow("non-empty `subject`");
        await expect(mailer.queue({ template: textOnly(""), to: "ada@x.dev" })).rejects.toThrow("non-empty `subject`");
        expect([sent, enqueue.mock.calls]).toStrictEqual([[], []]);
    });

    it("leaves a plain send's empty subject to a custom transport, on send and on queue", async () => {
        expect.assertions(2);

        const { sent, transport } = capture();
        const enqueue = vi.fn<QueueLike["send"]>(async () => undefined);
        const mailer = createMailer({ from: "noreply@x.test", queue: { send: enqueue }, transport });

        await mailer.send({ subject: "", text: "Hi", to: "ada@x.dev" });
        await mailer.queue({ subject: "", text: "Hi", to: "ada@x.dev" });

        expect(sent.map(({ subject }) => subject)).toStrictEqual([""]);
        expect(enqueue).toHaveBeenCalledTimes(1);
    });

    it("lets a queue-only producer enqueue a plain empty subject for the consumer's transport to judge", async () => {
        expect.assertions(1);

        const enqueue = vi.fn<QueueLike["send"]>(async () => undefined);

        await createMailer({ from: "noreply@x.test", queue: { send: enqueue } }).queue({ subject: "", text: "Hi", to: "ada@x.dev" });

        expect(enqueue).toHaveBeenCalledTimes(1);
    });

    it("still refuses a plain empty subject on a built-in provider", async () => {
        expect.assertions(1);

        const mailer = createMailer({ apiKey: "re_test", from: "noreply@x.test", queue: { send: vi.fn<QueueLike["send"]>(async () => undefined) } });

        await expect(mailer.queue({ subject: "", text: "Hi", to: "ada@x.dev" })).rejects.toThrow("non-empty `subject`");
    });

    it("still refuses a plain empty subject on the dev capture transport, which stands in for a provider", async () => {
        expect.assertions(2);

        const record = vi.fn<MailboxSink["record"]>(async () => {
            return { id: "id" };
        });
        const mailer = createMailer({ from: "noreply@x.test", transport: createCaptureTransport({ record }) });

        await expect(mailer.send({ subject: "", text: "Hi", to: "ada@x.dev" })).rejects.toThrow("non-empty `subject`");
        expect(record).not.toHaveBeenCalled();
    });
});
