import { describe, expect, it } from "vitest";

import { defineEmailTemplate, formatMessage, negotiateLocale } from "../src/localize";

const welcome = defineEmailTemplate({
    messages: {
        de: { body: "Hallo {name}.", footer: "Tschüss", subject: "Willkommen" },
        "de-AT": { body: "Servus {name}.", footer: "", subject: "Willkommen" },
        en: { body: "Hi {name}.", footer: "Bye", subject: "Welcome" },
    },
    render: (vars: { name: string }, { t }) => {
        return { subject: t("subject"), text: `${t("body", vars)} ${t("footer")}` };
    },
});

describe(defineEmailTemplate, () => {
    it("walks the fallback chain from the regional tag to its language to the default locale", async () => {
        expect.assertions(4);

        // `de-AT` overrides only the body (its empty footer must not blank the German one).
        await expect(welcome.render({ name: "Ada" }, { locale: "de-AT" })).resolves.toStrictEqual({
            html: undefined,
            locale: "de-at",
            subject: "Willkommen",
            text: "Servus Ada. Tschüss",
        });
        await expect(welcome.render({ name: "Ada" }, { locale: "de-CH" })).resolves.toMatchObject({ locale: "de", text: "Hallo Ada. Tschüss" });
        await expect(welcome.render({ name: "Ada" }, { locale: "fr-FR" })).resolves.toMatchObject({ locale: "en", text: "Hi Ada. Bye" });
        await expect(welcome.render({ name: "Ada" })).resolves.toMatchObject({ locale: "en", subject: "Welcome" });
    });

    it("matches tags case-insensitively and reads _ as -", async () => {
        expect.assertions(1);

        await expect(welcome.render({ name: "Ada" }, { locale: "DE_at" })).resolves.toMatchObject({ locale: "de-at", text: "Servus Ada. Tschüss" });
    });

    it("falls back per key to the default locale when an added catalog is partial", async () => {
        expect.assertions(2);

        const extended = welcome.withMessages({ fr: { subject: "Bienvenue" } });

        await expect(extended.render({ name: "Ada" }, { locale: "fr" })).resolves.toMatchObject({ locale: "fr", subject: "Bienvenue", text: "Hi Ada. Bye" });
        expect(extended.locales).toStrictEqual(["de", "de-at", "en", "fr"]);
    });

    it("lets an added default-locale catalog reword what other locales fall back to", async () => {
        expect.assertions(1);

        await expect(welcome.withMessages({ en: { footer: "Cheers" } }).render({ name: "Ada" }, { locale: "it" })).resolves.toMatchObject({
            text: "Hi Ada. Cheers",
        });
    });

    it("honours a non-English default locale", async () => {
        expect.assertions(1);

        const german = defineEmailTemplate({
            defaultLocale: "de",
            messages: { de: { subject: "Hallo" }, en: { subject: "Hello" } },
            render: (_vars: object, { t }) => {
                return { subject: t("subject"), text: "-" };
            },
        });

        await expect(german.render({}, { locale: "ja" })).resolves.toMatchObject({ locale: "de", subject: "Hallo" });
    });

    it("renders a react template to html and text, in the resolved locale", async () => {
        expect.assertions(3);

        const styled = defineEmailTemplate({
            messages: { de: { greeting: "Hallo {name}" }, en: { greeting: "Hello {name}" } },
            render: (vars: { name: string }, { locale, t }) => {
                return {
                    react: (
                        <html lang={locale}>
                            <body>
                                <p>{t("greeting", vars)}</p>
                            </body>
                        </html>
                    ),
                    subject: t("greeting", vars),
                };
            },
        });

        const rendered = await styled.render({ name: "Ada" }, { locale: "de-DE" });

        expect(rendered.subject).toBe("Hallo Ada");
        expect(rendered.html).toContain('<html lang="de">');
        expect(rendered.text).toContain("Hallo Ada");
    });

    it("binds variables with with()", async () => {
        expect.assertions(1);

        await expect(welcome.with({ name: "Ada" }).render({ locale: "de" })).resolves.toMatchObject({ text: "Hallo Ada. Tschüss" });
    });

    it("refuses a definition with no catalog for its default locale", () => {
        expect.assertions(1);

        // A variable, so the overload error lands on the one argument whichever checker reports it.
        const definition = {
            defaultLocale: "de" as const,
            messages: { en: { subject: "x" } },
            render: () => {
                return { subject: "x" };
            },
        };

        expect(() =>
            // @ts-expect-error -- the default locale must have a catalog
            defineEmailTemplate(definition),
        ).toThrow('no catalog for its default locale "de"');
    });

    it("rejects a missing translation key, an unknown key and wrong variables at compile time", () => {
        expect.assertions(0);

        const partial = {
            messages: { de: { subject: "x" }, en: { body: "b", subject: "s" } },
            render: () => {
                return { subject: "s" };
            },
        };

        // @ts-expect-error -- `de` lacks `body`
        defineEmailTemplate(partial);

        defineEmailTemplate({
            messages: { en: { subject: "s" } },
            render: (_vars: object, { t }) => {
                // @ts-expect-error -- no such key
                return { subject: t("subjcet") };
            },
        });

        // @ts-expect-error -- `name` is required
        welcome.with({});
        // @ts-expect-error -- not a key of the catalog
        welcome.withMessages({ fr: { nope: "x" } });
    });
});

describe(formatMessage, () => {
    it("fills known tokens and leaves the rest as written", () => {
        expect.assertions(1);

        expect(formatMessage("{a} and {b}", { a: 1 })).toBe("1 and {b}");
    });
});

describe(negotiateLocale, () => {
    it("picks the highest-weighted tag whose chain reaches an available locale", () => {
        expect.assertions(4);

        expect(negotiateLocale("fr-CH, fr;q=0.9, de-AT;q=0.8, en;q=0.7", ["de", "en"])).toBe("de-AT");
        expect(negotiateLocale("en;q=0.5, de", ["de", "en"])).toBe("de");
        expect(negotiateLocale("ja, *;q=0.1", ["de", "en"])).toBeUndefined();
        expect(negotiateLocale(null, ["en"])).toBeUndefined();
    });

    it("skips a tag the client refuses with q=0", () => {
        expect.assertions(1);

        expect(negotiateLocale("de;q=0, en;q=0.2", ["de", "en"])).toBe("en");
    });
});
