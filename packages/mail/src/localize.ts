import { LunoraError } from "@lunora/errors";
import type { ReactElement } from "react";

import renderEmail from "./render";

/**
 * One locale's strings, by key. A `{name}` token in a string is filled by `t(key, { name })`.
 * Mapped over `M` rather than `Record<string, string>` so an `interface` catalog fits
 * without an index signature, which would let `t` accept any key. `-?` because `t` promises a
 * string for every key: an optional one would render `undefined`.
 */
type EmailMessages<M = Record<string, string>> = { readonly [K in keyof M]-?: string };

type MessageValues = Readonly<Record<string, number | string>>;

/** Looks a key up in the resolved catalog and fills its `{name}` tokens; a key the catalog lacks is a type error. */
type Translate<M extends EmailMessages<M>> = (key: keyof M & string, values?: MessageValues) => string;

interface EmailTemplateHelpers<M extends EmailMessages<M>> {
    /** The most specific catalog tag that matched (`de` for a `de-AT` send with only a `de` catalog), lowercase. */
    locale: string;

    /**
     * The catalog tag a key's string came from. It differs from `locale` where a partial catalog
     * fell back, so a template can mark that string with its own `lang`.
     */
    localeOf: (key: keyof M & string) => string;
    /** The resolved catalog, for a component that takes the whole table. */
    messages: M;
    t: Translate<M>;
}

/**
 * What a template's `render` returns. Give `html`/`text`, a `react` element, or
 * both — as in `send()`, a string you pass wins over the one rendered from `react`.
 * At least one body is required: `send()` and `queue()` refuse a mail without one.
 */
type EmailContent = ({ html: string } | { react: ReactElement } | { text: string }) & {
    html?: string;
    react?: ReactElement;
    subject: string;
    text?: string;
};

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
    /** Every catalog tag the template has, lowercase and default first — what `negotiateLocale` picks from. */
    readonly locales: ReadonlyArray<string>;

    /**
     * Render for `locale`. Each key is looked up along the fallback chain, most
     * specific first: `de-AT` reads `de-at`, then `de`, then the default locale,
     * so a regional catalog lists only what differs and an unknown locale renders
     * in the default one.
     */
    render: (variables: V, options?: { locale?: string }) => Promise<RenderedEmail>;

    /** Bind `variables` for a send: `mailer.send({ locale, template: welcome.with({ name }), to })`. */
    with: (variables: V) => PreparedEmail;

    /**
     * A copy with app catalogs layered over the template's own. They may be
     * partial: a key a catalog leaves out (or sets to `""`, as an i18n export does
     * for an untranslated string) falls back along the chain at render time.
     */
    withMessages: (localizations: Readonly<Record<string, Partial<M>>>) => EmailTemplate<V, M>;
}

/** Tags match case-insensitively and `_` is read as `-`, as `@lunora/auth-ui`'s `locale` does. */
const normalizeTag = (tag: string): string => tag.toLowerCase().replaceAll("_", "-");

/** The longest tag looked at; RFC 5646 asks implementations to handle at least this many characters. */
const MAX_TAG_LENGTH = 35;

/**
 * Every prefix of the tag, broadest first: `zh-Hant-TW` gives `zh`, `zh-hant`, `zh-hant-tw`.
 * Only the whole subtags within the first {@link MAX_TAG_LENGTH} characters count: tags come from
 * request headers and action args, and the prefixes grow quadratically with the tag, while a long
 * one (`de-DE-u-ca-gregory-…`) still falls back to its language. A longer tag that is one of `known` (the
 * catalogs on offer) is matched whole as well, so an app's own long tag stays reachable.
 */
const localeChain = (locale: string, known: ReadonlySet<string>): string[] => {
    const read = normalizeTag(locale.slice(0, MAX_TAG_LENGTH + 1)).split("-");
    // The last subtag read may be cut off when the tag runs on.
    const subtags = (locale.length > MAX_TAG_LENGTH ? read.slice(0, -1) : read).filter((subtag) => subtag !== "");
    const chain = subtags.map((_, index) => subtags.slice(0, index + 1).join("-"));
    const whole = locale.length > MAX_TAG_LENGTH ? normalizeTag(locale) : undefined;

    return whole !== undefined && known.has(whole) ? [...chain, whole] : chain;
};

const PLACEHOLDER = /\{(\w+)\}/gu;

/** Fill `{name}` tokens from `values`. A token with no value is left as written, so a gap shows in the mail instead of `undefined`. */
const formatMessage = (message: string, values: MessageValues = {}): string =>
    message.replaceAll(PLACEHOLDER, (token, name: string) => (Object.hasOwn(values, name) ? String(values[name]) : token));

/**
 * Non-empty strings only, so a gap in an app catalog never blanks the string underneath it. Symbol keys count too: the
 * default catalog is spread, which keeps them, so a translation under one must not be dropped here.
 */
const filled = <M extends EmailMessages<M>>(table: Partial<M> | undefined): Partial<M> => {
    const source: Readonly<Record<PropertyKey, unknown>> = table ?? {};

    return Object.fromEntries(
        Reflect.ownKeys(source)
            .filter((key) => Object.prototype.propertyIsEnumerable.call(source, key) && typeof source[key] === "string" && source[key] !== "")
            .map((key) => [key, source[key]]),
    ) as Partial<M>;
};

const isPlainObject = (value: unknown): boolean => {
    // A JSON-loaded table can be `null`, which `getPrototypeOf` throws on before the refusal could name its locale.
    if (typeof value !== "object" || value === null) {
        return false;
    }

    const prototype: unknown = Object.getPrototypeOf(value);

    return prototype === Object.prototype || prototype === null;
};

/**
 * Tables whose tags normalize alike (`de-AT`, `de_AT`) merge, a later one's strings over an earlier one's.
 * Each is copied: `locales` is worked out once, so a later edit to the caller's object must not change what renders.
 * Catalogs are read by their own enumerable keys, so a class instance's getters would be missed and `t()` would
 * format `undefined`: such a table is refused here, when the template is made.
 */
const byTag = <M extends EmailMessages<M>>(tables: Readonly<Record<string, Partial<M>>>): Map<string, Partial<M>> => {
    const merged = new Map<string, Partial<M>>();

    for (const [tag, table] of Object.entries(tables)) {
        if (!isPlainObject(table)) {
            throw new LunoraError("INTERNAL", `@lunora/mail: the "${tag}" email catalog must be a plain object of strings`);
        }

        const key = normalizeTag(tag);
        const earlier = merged.get(key);

        merged.set(key, earlier === undefined ? { ...table } : { ...earlier, ...filled(table) });
    }

    return merged;
};

/** `layers` are {@link byTag}'s copies, so a template derived with `withMessages` reuses its parent's snapshots. */
const createTemplate = <V, M extends EmailMessages<M>>(
    render: TemplateRender<V, M>,
    defaultLocale: string,
    layers: ReadonlyArray<Map<string, Partial<M>>>,
): EmailTemplate<V, M> => {
    const defaultTag = normalizeTag(defaultLocale);
    const base = layers[0]?.get(defaultTag);

    if (base === undefined) {
        throw new LunoraError("INTERNAL", `@lunora/mail: an email template's messages have no catalog for its default locale "${defaultLocale}"`);
    }

    // Only a tag with a string to give counts as available, so a blank catalog cannot win negotiation over a filled one.
    // The default comes first: it is what an `Accept-Language` wildcard picks when nothing refuses it.
    const usable = new Set([
        defaultTag,
        ...layers.flatMap((layer) => [...layer].filter(([, table]) => Reflect.ownKeys(filled(table)).length > 0).map(([tag]) => tag)),
    ]);
    const locales = [...usable];

    /**
     * Lowest precedence first: every layer's default-locale catalog, then the
     * chain layer by layer — language before region within a layer, each
     * `withMessages` layer over the template's own. That is the order
     * `@lunora/auth-ui` layers its tables in, so an app's `de` beats a built-in `de-at`.
     */
    const resolve = (locale: string | undefined): Pick<EmailTemplateHelpers<M>, "locale" | "localeOf" | "messages"> => {
        // The default tag stays in the chain at its own precedence, so a regional default (`de-AT`)
        // asked for by name still beats its language's catalog.
        const chain = locale === undefined ? [] : localeChain(locale, usable);
        // The base default catalog is complete (the definition's types require it), so the spread yields a full M.
        const messages = { ...base } as M;
        const origins = new Map<string, string>();
        const apply = (table: Partial<M> | undefined, tag: string): void => {
            const strings = filled(table);

            Object.assign(messages, strings);

            for (const key of Object.keys(strings)) {
                origins.set(key, tag);
            }
        };

        for (const layer of layers) {
            apply(layer.get(defaultTag), defaultTag);
        }

        for (const layer of layers) {
            for (const tag of chain) {
                apply(layer.get(tag), tag);
            }
        }

        const matched = chain.findLast((tag) => usable.has(tag)) ?? defaultTag;

        return { locale: matched, localeOf: (key) => origins.get(key) ?? defaultTag, messages };
    };

    const renderFor = async (variables: V, options?: { locale?: string }): Promise<RenderedEmail> => {
        const { locale, localeOf, messages } = resolve(options?.locale);
        const t: Translate<M> = (key, values) => {
            const message: unknown = messages[key];

            // The types rule an unknown key out, but not for an untyped caller.
            if (typeof message !== "string") {
                throw new LunoraError("INTERNAL", `@lunora/mail: an email template asked for "${key}", which its catalogs do not have`);
            }

            return formatMessage(message, values);
        };
        const content = await render(variables, { locale, localeOf, messages, t });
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
        withMessages: (localizations) => createTemplate(render, defaultLocale, [...layers, byTag(localizations)]),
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
// The other catalogs are checked against `EmailMessages<…>` of the default one rather than the default itself:
// that keeps its keys but widens its values to `string`, so an `as const` catalog's English text is not
// demanded of every translation.
// `object` rather than `EmailMessages` for `C`'s values, which has an index signature an `interface` catalog lacks.
// A default catalog typed with a string index (`Record<string, string>`) is refused through `render`: it would let
// `t` take any key, so a typo would compile and fail at send time.
function defineEmailTemplate<V, C extends Readonly<Record<string, object>>, L extends keyof C & string>(definition: {
    defaultLocale: L;
    // `Record<L, object>` because `L extends keyof C` alone accepts any tag for a string-indexed map, which may lack it.
    messages: C & Readonly<Record<L, object>> & Readonly<Record<string, EmailMessages<NoInfer<C[L]>>>>;
    render: string extends keyof C[L] ? never : TemplateRender<V, EmailMessages<NoInfer<C[L]>>>;
}): EmailTemplate<V, EmailMessages<C[L]>>;
function defineEmailTemplate<V, M extends EmailMessages<M>>(definition: {
    defaultLocale?: never;
    messages: Readonly<Record<string, EmailMessages<NoInfer<M>>>> & { readonly en: M };
    render: string extends keyof M ? never : TemplateRender<V, EmailMessages<NoInfer<M>>>;
}): EmailTemplate<V, EmailMessages<M>>;
function defineEmailTemplate<V, M extends EmailMessages<M>>(definition: {
    defaultLocale?: string;
    messages: Readonly<Record<string, M>>;
    render: TemplateRender<V, M>;
}): EmailTemplate<V, M> {
    return createTemplate(definition.render, definition.defaultLocale ?? "en", [byTag(definition.messages)]);
}

/** RFC 9110's qvalue: 0 to 1, at most three decimals. The parameter name is case-insensitive. */
const QUALITY = /^q=(?<q>0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/iu;
const QUALITY_PARAMETER = /^q=/iu;

/**
 * Pick the `Accept-Language` entry to render in: the highest-weighted tag whose
 * fallback chain reaches one of `locales` (a template's `locales`). A `*` entry
 * stands for the first of `locales` that no other entry names. Returns the
 * tag as asked for, so a regional catalog still applies, or `undefined` when
 * nothing matches and the default locale should be used.
 */
const negotiateLocale = (acceptLanguage: string | null | undefined, locales: ReadonlyArray<string>): string | undefined => {
    if (!acceptLanguage) {
        return undefined;
    }

    const available = new Set(locales.map((tag) => normalizeTag(tag)));
    const entries = acceptLanguage
        .split(",")
        .map((entry, index) => {
            const [tag = "", ...parameters] = entry.trim().split(";");
            const quality = parameters.map((parameter) => parameter.trim()).find((parameter) => QUALITY_PARAMETER.test(parameter));
            const weight = quality === undefined ? "1" : QUALITY.exec(quality)?.groups?.["q"];

            return { index, q: weight === undefined ? undefined : Number(weight), tag: tag.trim() };
        })
        // An entry whose weight is not a valid qvalue is dropped: it neither ranks nor refuses a language, so a
        // malformed `de;q=abc` cannot veto the `de` fallback of a valid `de-AT`.
        .filter((entry): entry is { index: number; q: number; tag: string } => entry.q !== undefined && entry.tag !== "");
    const rejected = new Set(entries.filter(({ q }) => q === 0).map(({ tag }) => normalizeTag(tag)));
    const listed = new Set(entries.map(({ tag }) => normalizeTag(tag)).filter((tag) => tag !== "*"));
    const ranked = entries
        .filter(({ q }) => q > 0)
        // Equal weights keep the header's order, which is the client's preference.
        .toSorted((a, b) => b.q - a.q || a.index - b.index);

    // `render` fills a regional catalog's gaps from the broader ones in its chain, so a tag with a broader catalog the
    // client refused with q=0 is passed over: its mail could carry strings in the refused language. Only the tag itself
    // is exempt: a long tag's chain can end at a broader catalog, which renders in its place.
    // `*` stands for any language the header does not name (RFC 4647), so it takes the first catalog no listed tag,
    // refused or not, covers: `en;q=0, *;q=0.8` picks German over the refused English.
    const unlisted = locales.find((locale) => !localeChain(locale, available).some((candidate) => listed.has(candidate)));

    return ranked
        .map(({ tag }) => (tag === "*" ? unlisted : tag))
        .find((tag): tag is string => {
            if (tag === undefined) {
                return false;
            }

            const requested = normalizeTag(tag);
            const chain = localeChain(tag, available);

            return (
                chain.some((candidate) => available.has(candidate)) &&
                !chain.some((candidate) => candidate !== requested && available.has(candidate) && rejected.has(candidate))
            );
        });
};

export type { EmailContent, EmailMessages, EmailTemplate, EmailTemplateHelpers, PreparedEmail, RenderedEmail, Translate };
export { defineEmailTemplate, formatMessage, isPlainObject, negotiateLocale };
