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

    it("renders a translation kept under a symbol key in the selected locale", async () => {
        expect.assertions(1);

        const note = Symbol("note");
        const noted = defineEmailTemplate({
            messages: { de: { [note]: "Hinweis", subject: "Betreff" }, en: { [note]: "Note", subject: "Subject" } },
            render: (_vars: object, { messages }) => {
                return { subject: messages.subject, text: messages[note] };
            },
        });

        await expect(noted.render({}, { locale: "de" })).resolves.toMatchObject({ subject: "Betreff", text: "Hinweis" });
    });

    it("matches tags case-insensitively and reads _ as -", async () => {
        expect.assertions(1);

        await expect(welcome.render({ name: "Ada" }, { locale: "DE_at" })).resolves.toMatchObject({ locale: "de-at", text: "Servus Ada. Tschüss" });
    });

    it("falls back per key to the default locale when an added catalog is partial", async () => {
        expect.assertions(2);

        const extended = welcome.withMessages({ fr: { subject: "Bienvenue" } });

        await expect(extended.render({ name: "Ada" }, { locale: "fr" })).resolves.toMatchObject({ locale: "fr", subject: "Bienvenue", text: "Hi Ada. Bye" });
        expect(extended.locales).toStrictEqual(["en", "de", "de-at", "fr"]);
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

    it("lets a regional default beat its language's catalog when asked for by name", async () => {
        expect.assertions(3);

        const austrian = defineEmailTemplate({
            defaultLocale: "de-AT",
            messages: { de: { subject: "Guten Tag" }, "de-AT": { subject: "Servus" }, en: { subject: "Hello" } },
            render: (_vars: object, { t }) => {
                return { subject: t("subject"), text: "-" };
            },
        });

        await expect(austrian.render({}, { locale: "de-AT" })).resolves.toMatchObject({ locale: "de-at", subject: "Servus" });
        await expect(austrian.render({})).resolves.toMatchObject({ locale: "de-at", subject: "Servus" });
        await expect(austrian.render({}, { locale: "de-CH" })).resolves.toMatchObject({ locale: "de", subject: "Guten Tag" });
    });

    it("tells the template which catalog each string came from", async () => {
        expect.assertions(1);

        const sourced = defineEmailTemplate({
            messages: { en: { body: "Hi", subject: "Welcome" } },
            render: (_vars: object, { locale, localeOf, t }) => {
                return { subject: t("subject"), text: [locale, localeOf("subject"), localeOf("body")].join(" ") };
            },
        }).withMessages({ fr: { subject: "Bienvenue" } });

        await expect(sourced.render({}, { locale: "fr-CA" })).resolves.toMatchObject({ text: "fr fr en" });
    });

    it("falls back to the language of a tag longer than RFC 5646's minimum, reading only its start", async () => {
        expect.assertions(2);

        await expect(welcome.render({ name: "Ada" }, { locale: "de-DE-u-ca-gregory-nu-latn-tz-usnyc-va-posix" })).resolves.toMatchObject({
            locale: "de",
            text: "Hallo Ada. Tschüss",
        });
        await expect(welcome.render({ name: "Ada" }, { locale: `de-${"a-".repeat(2000)}x` })).resolves.toMatchObject({
            locale: "de",
            text: "Hallo Ada. Tschüss",
        });
    });

    it("does not offer a catalog with only blank strings", async () => {
        expect.assertions(3);

        const blankFrench = welcome.withMessages({ fr: { body: "", subject: "" } });

        expect(blankFrench.locales).not.toContain("fr");
        expect(negotiateLocale("fr, de;q=0.8", blankFrench.locales)).toBe("de");
        await expect(blankFrench.render({ name: "Ada" }, { locale: "fr" })).resolves.toMatchObject({ locale: "en" });
    });

    it("keeps the catalogs it was made with when the caller edits them later", async () => {
        expect.assertions(2);

        const french = { subject: "Bienvenue" };
        const extended = welcome.withMessages({ fr: french });

        french.subject = "";

        expect(negotiateLocale("fr, de;q=0.5", extended.locales)).toBe("fr");
        await expect(extended.render({ name: "Ada" }, { locale: "fr" })).resolves.toMatchObject({ locale: "fr", subject: "Bienvenue" });
    });

    it("keeps earlier catalogs in a template derived after the caller edits them", async () => {
        expect.assertions(2);

        const english = { body: "Hi {name}.", footer: "Bye", subject: "Welcome" };
        const french = { subject: "Bienvenue" };
        const parent = defineEmailTemplate({
            messages: { en: english },
            render: (vars: { name: string }, { t }) => {
                return { subject: t("subject"), text: `${t("body", vars)} ${t("footer")}` };
            },
        }).withMessages({ fr: french });

        english.body = "";
        french.subject = "";

        const derived = parent.withMessages({ it: { subject: "Benvenuto" } });

        await expect(derived.render({ name: "Ada" }, { locale: "en" })).resolves.toMatchObject({ subject: "Welcome", text: "Hi Ada. Bye" });
        await expect(derived.render({ name: "Ada" }, { locale: "fr" })).resolves.toMatchObject({ locale: "fr", subject: "Bienvenue" });
    });

    it("merges catalogs whose tags differ only in case or separator", async () => {
        expect.assertions(1);

        const split = welcome.withMessages({ "de-CH": { subject: "Grüezi" }, de_CH: { body: "Hoi {name}.", subject: "" } });

        await expect(split.render({ name: "Ada" }, { locale: "de-CH" })).resolves.toMatchObject({ subject: "Grüezi", text: "Hoi Ada. Tschüss" });
    });

    it("accepts interface-typed catalogs with an explicit default locale", async () => {
        expect.assertions(1);

        interface Strings {
            subject: string;
        }

        const de: Strings = { subject: "Willkommen" };
        const en: Strings = { subject: "Welcome" };
        const typed = defineEmailTemplate({
            defaultLocale: "de",
            messages: { de, en },
            render: (_vars: object, { t }) => {
                return { subject: t("subject"), text: "-" };
            },
        });

        await expect(typed.render({}, { locale: "en" })).resolves.toMatchObject({ subject: "Welcome" });
    });

    it("accepts translations that differ from an `as const` default catalog", () => {
        expect.assertions(0);

        const frozen = defineEmailTemplate({
            messages: { de: { subject: "Willkommen" }, en: { subject: "Welcome" } } as const,
            render: (_vars: object, { t }) => {
                return { subject: t("subject"), text: "-" };
            },
        });

        frozen.withMessages({ de: { subject: "Hallo" } });
        defineEmailTemplate({
            defaultLocale: "de",
            messages: { de: { subject: "Willkommen" }, en: { subject: "Welcome" } } as const,
            render: (_vars: object, { t }) => {
                return { subject: t("subject"), text: "-" };
            },
        });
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
                return { subject: "x", text: "-" };
            },
        };

        expect(() =>
            // @ts-expect-error -- the default locale must have a catalog
            defineEmailTemplate(definition),
        ).toThrow('no catalog for its default locale "de"');
    });

    it("refuses a catalog whose strings are not its own keys, such as a class instance's getters", () => {
        expect.assertions(2);

        class Greeting {
            readonly #subject = "Hi";

            public get subject(): string {
                return this.#subject;
            }
        }

        const render = (_variables: object, { t }: { t: (key: "subject") => string }): { subject: string; text: string } => {
            return { subject: t("subject"), text: "-" };
        };

        expect(() => defineEmailTemplate({ messages: { en: new Greeting() }, render })).toThrow('the "en" email catalog must be a plain object');
        expect(() => welcome.withMessages({ fr: new Greeting() })).toThrow('the "fr" email catalog must be a plain object');
    });

    it("names the locale of a null catalog, as a JSON-loaded table can be", () => {
        expect.assertions(1);

        expect(() => welcome.withMessages(JSON.parse('{ "fr": null }') as Record<string, never>)).toThrow('the "fr" email catalog must be a plain object');
    });

    it("rejects a missing translation key, an unknown key and wrong variables at compile time", () => {
        expect.assertions(0);

        const partial = {
            messages: { de: { subject: "x" }, en: { body: "b", subject: "s" } },
            render: () => {
                return { subject: "s", text: "-" };
            },
        };

        // @ts-expect-error -- `de` lacks `body`
        defineEmailTemplate(partial);

        defineEmailTemplate({
            messages: { en: { subject: "s" } },
            render: (_vars: object, { t }) => {
                // @ts-expect-error -- no such key
                return { subject: t("subjcet"), text: "-" };
            },
        });

        // A key `t` would promise a string for must be in the default catalog.
        const optional: { body?: string; subject: string } = { subject: "s" };
        const withOptionalKey = {
            messages: { en: optional },
            render: (_vars: object, { t }: { t: (key: "body" | "subject") => string }) => {
                return { subject: t("body"), text: "-" };
            },
        };

        // @ts-expect-error -- `body` is optional in the default catalog
        defineEmailTemplate(withOptionalKey);

        // @ts-expect-error -- `name` is required
        welcome.with({});
        // @ts-expect-error -- not a key of the catalog
        welcome.withMessages({ fr: { nope: "x" } });
    });

    it("rejects a default catalog typed with a string index at compile time, as it would let t take any key", () => {
        expect.assertions(0);

        const broad: Record<string, string> = { subject: "s" };
        const render = (_vars: object, { t }: { t: (key: string) => string }): { subject: string; text: string } => {
            return { subject: t("subjcet"), text: "-" };
        };

        // @ts-expect-error -- a misspelled key would compile
        defineEmailTemplate({ messages: { en: broad }, render });
        // @ts-expect-error -- a misspelled key would compile
        defineEmailTemplate({ defaultLocale: "de", messages: { de: broad }, render });
    });

    it("rejects a string-indexed catalog map without the default locale at compile time, as creating it would throw", () => {
        expect.assertions(1);

        const loaded: Record<string, { subject: string }> = { en: { subject: "s" } };
        const render = (_vars: object, { t }: { t: (key: "subject") => string }): { subject: string; text: string } => {
            return { subject: t("subject"), text: "-" };
        };

        // @ts-expect-error -- the map need not hold "de"
        expect(() => defineEmailTemplate({ defaultLocale: "de", messages: loaded, render })).toThrow('no catalog for its default locale "de"');
    });

    it("names a key its catalogs lack when an untyped caller asks for one", async () => {
        expect.assertions(1);

        const untyped = defineEmailTemplate({
            messages: { en: { subject: "s" } },
            render: (_vars: object, { t }) => {
                return { subject: t("subjcet" as "subject"), text: "-" };
            },
        });

        await expect(untyped.render({})).rejects.toThrow('asked for "subjcet", which its catalogs do not have');
    });

    it("rejects a renderer that returns no body at compile time, as send() and queue() refuse one", () => {
        expect.assertions(0);

        defineEmailTemplate({
            messages: { en: { subject: "s" } },
            // @ts-expect-error -- a subject alone is not a mail
            render: (_vars: object, { t }) => {
                return { subject: t("subject") };
            },
        });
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
        expect(negotiateLocale("ja, *;q=0.1", ["en", "de"])).toBe("en");
        expect(negotiateLocale(null, ["en"])).toBeUndefined();
    });

    it("lets a wildcard pick a language no other entry names, as the default may be refused", () => {
        expect.assertions(4);

        expect(negotiateLocale("en;q=0, *;q=0.8", ["en", "de"])).toBe("de");
        expect(negotiateLocale("en;q=0, *;q=0.8", welcome.locales)).toBe("de");
        expect(negotiateLocale("de;q=0.1, *;q=0.8", ["de", "en"])).toBe("en");
        expect(negotiateLocale("de;q=0, en;q=0, *", ["de", "de-at", "en"])).toBeUndefined();
    });

    it("skips a tag the client refuses with q=0", () => {
        expect.assertions(1);

        expect(negotiateLocale("de;q=0, en;q=0.2", ["de", "en"])).toBe("en");
    });

    it("reads the weight case-insensitively and ignores an invalid one", () => {
        expect.assertions(6);

        expect(negotiateLocale("de;Q=0, en;q=0.8", ["de", "en"])).toBe("en");
        expect(negotiateLocale("de;Q=0.3, en;q=0.8", ["de", "en"])).toBe("en");
        expect(negotiateLocale("de;q=2, en;q=0.8", ["de", "en"])).toBe("en");
        expect(negotiateLocale("de;q=abc, en;q=0.1", ["de", "en"])).toBe("en");
        // A malformed weight is no refusal, so it does not block the valid de-AT's fallback to de.
        expect(negotiateLocale("de-AT, de;q=abc, en;q=0.8", ["de", "en"])).toBe("de-AT");
        expect(negotiateLocale("de-AT, de;q=0, en;q=0.8", ["de", "en"])).toBe("en");
    });

    it("matches a long tag by its leading subtags", () => {
        expect.assertions(2);

        expect(negotiateLocale("de-DE-u-ca-gregory-nu-latn-tz-usnyc-va-posix, en;q=0.1", ["de", "en"])).toBe("de-DE-u-ca-gregory-nu-latn-tz-usnyc-va-posix");
        expect(negotiateLocale(`ja-${"a-".repeat(2000)}x, en;q=0.1`, ["de", "en"])).toBe("en");
    });

    it("matches a configured tag longer than the prefix limit by its whole tag", async () => {
        expect.assertions(4);

        const long = "de-DE-u-ca-gregory-nu-latn-tz-usnyc-va-posix";
        const regional = welcome.withMessages({ [long]: { subject: "Servus" } });

        expect(negotiateLocale(`${long}, en;q=0.1`, regional.locales)).toBe(long);
        expect(negotiateLocale(`${long}, en;q=0.1`, [long, "en"])).toBe(long);
        await expect(regional.render({ name: "Ada" }, { locale: long })).resolves.toMatchObject({ locale: long.toLowerCase(), subject: "Servus" });
        // An unconfigured long tag still falls back by its leading subtags.
        await expect(regional.render({ name: "Ada" }, { locale: `${long}-x-more` })).resolves.toMatchObject({ locale: "de" });
    });

    it("does not fall back to a language the client refused with q=0", () => {
        expect.assertions(3);

        expect(negotiateLocale("de-AT, de;q=0, en;q=0.8", ["de", "en"])).toBe("en");
        expect(negotiateLocale("de-AT, de;q=0, en;q=0.8", ["de-at", "en"])).toBe("de-AT");
        expect(negotiateLocale("de-AT, de;q=0, en;q=0.8", ["de", "de-at", "en"])).toBe("en");
    });

    it("does not render a long tag through a catalog the client refused with q=0", () => {
        expect.assertions(1);

        // `refused` fits the prefix limit and `requested` does not, so the requested tag's chain ends at `refused`.
        const refused = "de-AT-x-aaaaaaaa-bbbbbbbb-cccccccc";
        const requested = `${refused}-dddddddd`;

        expect(negotiateLocale(`${requested};q=1, ${refused};q=0, en;q=0.8`, ["en", refused])).toBe("en");
    });

    it("sends no string from a refused language under a partial regional catalog", async () => {
        expect.assertions(1);

        // `de-AT` translates only the subject, so a de-AT render would take the body and footer from the refused `de`.
        const austrian = welcome.withMessages({ "de-AT": { subject: "Grüß Gott" } });
        const locale = negotiateLocale("de-AT, de;q=0, en;q=0.8", austrian.locales);

        await expect(austrian.render({ name: "Ada" }, { locale })).resolves.toMatchObject({ subject: "Welcome", text: "Hi Ada. Bye" });
    });
});
