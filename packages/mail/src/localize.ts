import { LunoraError } from "@lunora/errors";
import type { ReactElement } from "react";

import renderEmail from "./render";

/**
 * One locale's strings, by key. A `{name}` token in a string is filled by `t(key, { name })`.
 * Mapped over `M` rather than `Record<string, string>` so an `interface` catalog fits
 * without an index signature, which would let `t` accept any key.
 */
type EmailMessages<M = Record<string, string>> = { readonly [K in keyof M]: string };

type MessageValues = Readonly<Record<string, number | string>>;

/** Looks a key up in the resolved catalog and fills its `{name}` tokens; a key the catalog lacks is a type error. */
type Translate<M extends EmailMessages<M>> = (key: keyof M & string, values?: MessageValues) => string;

interface EmailTemplateHelpers<M extends EmailMessages<M>> {
    /** The most specific catalog tag that matched (`de` for a `de-AT` send with only a `de` catalog), lowercase. */
    locale: string;
    /** The resolved catalog, for a component that takes the whole table. */
    messages: M;
    t: Translate<M>;
}

/**
 * What a template's `render` returns. Give `html`/`text`, a `react` element, or
 * both — as in `send()`, a string you pass wins over the one rendered from `react`.
 */
interface EmailContent {
    html?: string;
    react?: ReactElement;
    subject: string;
    text?: string;
}

interface RenderedEmail {
    html?: string;
    /** See {@link EmailTemplateHelpers.locale}. */
    locale: string;
    subject: string;
    text?: string;
}

/** A template with its variables bound — what `send()` / `queue()` take as `template`, so the mailer needs no type parameters. */
interface PreparedEmail {
    render: (options?: { locale?: string }) => Promise<RenderedEmail>;
}

type TemplateRender<V, M extends EmailMessages<M>> = (variables: V, helpers: EmailTemplateHelpers<M>) => EmailContent | Promise<EmailContent>;

interface EmailTemplate<V, M extends EmailMessages<M> = EmailMessages> {
    readonly defaultLocale: string;
    /** Every catalog tag the template has, lowercase — what `negotiateLocale` picks from. */
    readonly locales: ReadonlyArray<string>;

    /**
     * Render for `locale`. Each key is looked up along the fallback chain, most
     * specific first: `de-AT` reads `de-at`, then `de`, then the default locale,
     * so a regional catalog lists only what differs and an unknown locale renders
     * in the default one.
     */
    render: (variables: V, options?: { locale?: string }) => Promise<RenderedEmail>;

    /**
     * A copy with app catalogs layered over the template's own. They may be
     * partial: a key a catalog leaves out (or sets to `""`, as an i18n export does
     * for an untranslated string) falls back along the chain at render time.
     */
    /** Bind `variables` for a send: `mailer.send({ locale, template: welcome.with({ name }), to })`. */
    with: (variables: V) => PreparedEmail;

    withMessages: (localizations: Readonly<Record<string, Partial<M>>>) => EmailTemplate<V, M>;
}

/** Tags match case-insensitively and `_` is read as `-`, as `@lunora/auth-ui`'s `locale` does. */
const normalizeTag = (tag: string): string => tag.toLowerCase().replaceAll("_", "-");

/** Every prefix of the tag, broadest first: `zh-Hant-TW` gives `zh`, `zh-hant`, `zh-hant-tw`. */
const localeChain = (locale: string): string[] => {
    const subtags = normalizeTag(locale)
        .split("-")
        .filter((subtag) => subtag !== "");

    return subtags.map((_, index) => subtags.slice(0, index + 1).join("-"));
};

const PLACEHOLDER = /\{(\w+)\}/gu;

/** Fill `{name}` tokens from `values`. A token with no value is left as written, so a gap shows in the mail instead of `undefined`. */
const formatMessage = (message: string, values: MessageValues = {}): string =>
    message.replaceAll(PLACEHOLDER, (token, name: string) => (Object.hasOwn(values, name) ? String(values[name]) : token));

/** Non-empty strings only, so a gap in an app catalog never blanks the string underneath it. */
const filled = <M extends EmailMessages<M>>(table: Partial<M> | undefined): Partial<M> =>
    Object.fromEntries(Object.entries(table ?? {}).filter(([, value]) => typeof value === "string" && value !== "")) as Partial<M>;

const byTag = <M extends EmailMessages<M>>(tables: Readonly<Record<string, Partial<M>>>): Map<string, Partial<M>> =>
    new Map(Object.entries(tables).map(([tag, table]) => [normalizeTag(tag), table]));

const createTemplate = <V, M extends EmailMessages<M>>(
    render: TemplateRender<V, M>,
    defaultLocale: string,
    sources: ReadonlyArray<Readonly<Record<string, Partial<M>>>>,
): EmailTemplate<V, M> => {
    const defaultTag = normalizeTag(defaultLocale);
    const layers = sources.map((tables) => byTag(tables));
    const base = layers[0]?.get(defaultTag);

    if (base === undefined) {
        throw new LunoraError("INTERNAL", `@lunora/mail: an email template's messages have no catalog for its default locale "${defaultLocale}"`);
    }

    const locales = [...new Set(layers.flatMap((layer) => [...layer.keys()]))];

    /**
     * Lowest precedence first: every layer's default-locale catalog, then the
     * chain layer by layer — language before region within a layer, each
     * `withMessages` layer over the template's own. That is the order
     * `@lunora/auth-ui` layers its tables in, so an app's `de` beats a built-in `de-at`.
     */
    const resolve = (locale: string | undefined): { locale: string; messages: M } => {
        const chain = locale === undefined ? [] : localeChain(locale).filter((tag) => tag !== defaultTag);
        // The base default catalog is complete (the definition's types require it), so the spread yields a full M.
        const messages = { ...base } as M;

        for (const layer of layers) {
            Object.assign(messages, filled(layer.get(defaultTag)));
        }

        for (const layer of layers) {
            for (const tag of chain) {
                Object.assign(messages, filled(layer.get(tag)));
            }
        }

        const matched = chain.findLast((tag) => layers.some((layer) => layer.has(tag))) ?? defaultTag;

        return { locale: matched, messages };
    };

    const renderFor = async (variables: V, options?: { locale?: string }): Promise<RenderedEmail> => {
        const { locale, messages } = resolve(options?.locale);
        const t: Translate<M> = (key, values) => formatMessage(messages[key], values);
        const content = await render(variables, { locale, messages, t });
        let { html, text } = content;

        if (content.react) {
            const rendered = await renderEmail(content.react);

            html = html ?? rendered.html;
            text = text ?? rendered.text;
        }

        return { html, locale, subject: content.subject, text };
    };

    return {
        defaultLocale: defaultTag,
        locales,
        render: renderFor,
        with: (variables) => {
            return { render: async (options) => renderFor(variables, options) };
        },
        withMessages: (localizations) => createTemplate(render, defaultLocale, [...sources, localizations]),
    };
};

/**
 * Define an email whose strings come from per-locale catalogs.
 *
 * The default locale's catalog (`en` unless you set `defaultLocale`) fixes the
 * keys: every other catalog must have all of them, and `t` only accepts them, so
 * a missing translation or a typo is a type error. Catalogs added later with
 * `withMessages` may be partial and fall back at render time instead.
 *
 * Annotate `render`'s first parameter to type the template's variables; `render()`
 * and `with()` then check them.
 *
 * ```ts
 * const welcome = defineEmailTemplate({
 *     messages: {
 *         de: { body: "Hallo {name}, willkommen.", subject: "Willkommen" },
 *         en: { body: "Hi {name}, welcome.", subject: "Welcome" },
 *     },
 *     render: (variables: { name: string }, { t }) => ({ subject: t("subject"), text: t("body", variables) }),
 * });
 *
 * await mailer.send({ locale: "de-AT", template: welcome.with({ name: user.name }), to: user.email });
 * ```
 */
function defineEmailTemplate<V, C extends Readonly<Record<string, EmailMessages>>, L extends keyof C & string>(definition: {
    defaultLocale: L;
    messages: C & Readonly<Record<string, NoInfer<C[L]>>>;
    render: TemplateRender<V, NoInfer<C[L]>>;
}): EmailTemplate<V, C[L]>;
function defineEmailTemplate<V, M extends EmailMessages<M>>(definition: {
    defaultLocale?: never;
    messages: Readonly<Record<string, NoInfer<M>>> & { readonly en: M };
    render: TemplateRender<V, NoInfer<M>>;
}): EmailTemplate<V, M>;
function defineEmailTemplate<V, M extends EmailMessages<M>>(definition: {
    defaultLocale?: string;
    messages: Readonly<Record<string, M>>;
    render: TemplateRender<V, M>;
}): EmailTemplate<V, M> {
    return createTemplate(definition.render, definition.defaultLocale ?? "en", [definition.messages]);
}

const QUALITY = /^q=(?<q>[\d.]+)$/u;

/**
 * Pick the `Accept-Language` entry to render in: the highest-weighted tag whose
 * fallback chain reaches one of `locales` (a template's `locales`). Returns the
 * tag as asked for, so a regional catalog still applies, or `undefined` when
 * nothing matches and the default locale should be used.
 */
const negotiateLocale = (acceptLanguage: string | null | undefined, locales: ReadonlyArray<string>): string | undefined => {
    if (!acceptLanguage) {
        return undefined;
    }

    const available = new Set(locales.map((tag) => normalizeTag(tag)));
    const ranked = acceptLanguage
        .split(",")
        .map((entry, index) => {
            const [tag = "", ...parameters] = entry.trim().split(";");
            const weight = parameters.map((parameter) => QUALITY.exec(parameter.trim())?.groups?.["q"]).find((q) => q !== undefined);

            return { index, q: weight === undefined ? 1 : Number(weight), tag: tag.trim() };
        })
        .filter(({ q, tag }) => tag !== "" && tag !== "*" && q > 0)
        // Equal weights keep the header's order, which is the client's preference.
        .toSorted((a, b) => b.q - a.q || a.index - b.index);

    return ranked.find(({ tag }) => localeChain(tag).some((candidate) => available.has(candidate)))?.tag;
};

export type { EmailContent, EmailMessages, EmailTemplate, EmailTemplateHelpers, PreparedEmail, RenderedEmail, Translate };
export { defineEmailTemplate, formatMessage, negotiateLocale };
