import { LunoraError } from "@lunora/errors";
import type { Validator } from "@lunora/values";

import { copycat } from "./copycat";
import { metaOf, unwrapOptional } from "./introspect";

/**
 * Generate one deterministic fake value for a validator, in the native form that
 * validator parses (a `bigint`, an `ArrayBuffer`, …). An adapter that sends it as
 * JSON encodes it with `@lunora/wire`. The `input` is the
 * copycat hash seed — pass something stable and unique per (table, row, field)
 * so the same plan always reproduces, e.g. `["users", 3, "email"]`.
 *
 * Field-name heuristics come first for `string` columns (a column called `email`
 * becomes an email, `firstName` a first name, …); otherwise the value is chosen
 * by validator `kind`. Foreign keys (`v.id("table")`) are NOT resolved here — the
 * plan layer assigns those from already-seeded parent ids; if a raw `id` column
 * reaches this function it falls back to a fresh uuid.
 */

/** JSON Schema constraint fragment a `.check()` / `.meta()` may have attached. */
interface Constraints {
    enum?: ReadonlyArray<unknown>;
    /** `.positive()` — a bound the value must be strictly above; folded into `minimum` by {@link constraintsOf}. */
    exclusiveMinimum?: number;
    /** `.email()` / `.url()` — a named JSON Schema format the value must satisfy. */
    format?: string;
    maximum?: number;
    /** Array `.max()` — the most items the value may hold. */
    maxItems?: number;
    maxLength?: number;
    minimum?: number;
    /** Set by {@link constraintsOf} when `minimum` was derived from `exclusiveMinimum` alone, with no declared `minimum`. */
    minimumFromExclusive?: boolean;
    /** Array `.min()` — the fewest items the value must hold. */
    minItems?: number;
    minLength?: number;
    /** `.pattern()` — a regular expression source the value must match. */
    pattern?: string;
    /** `.int()` — `"integer"` forces a whole number. */
    type?: string;
}

/** Gap above an exclusive float lower bound. */
const EXCLUSIVE_EPSILON = 1e-6;

/** The lowest value strictly above `exclusive` the column can hold. */
const inclusiveAbove = (exclusive: number, maximum: number | undefined, integer: boolean): number => {
    const step = integer ? Math.floor(exclusive) + 1 : exclusive + EXCLUSIVE_EPSILON;
    // Past about 2^53 a fixed step rounds back onto the bound, which the column forbids; a step
    // relative to the bound's magnitude always moves it (and lands on a whole number there).
    const above = step > exclusive ? step : exclusive + Math.abs(exclusive) * Number.EPSILON;

    if (integer) {
        return above;
    }

    // A maximum at or below the bound keeps the overshoot, so resolveRange refuses it.
    if (maximum === undefined || above <= maximum || maximum <= exclusive) {
        return above;
    }

    // A float interval narrower than the step still has values: its midpoint is strictly inside it,
    // and where the midpoint rounds back onto the bound the (inclusive) maximum is the value left.
    const halfway = (exclusive + maximum) / 2;

    return halfway > exclusive ? halfway : maximum;
};

/**
 * A validator's constraints with the numeric ones normalised into plain inclusive
 * `minimum` / `maximum`, so the generator and the `.unique()` deal read one range:
 * `exclusiveMinimum` becomes the next integer (or `+ε` for a float, the interval's
 * midpoint when the maximum is closer than `ε`), and an
 * `integer` or `v.bigint()` column rounds its bounds inward. JSON Schema has no
 * bigint, so a `v.bigint()` column's `enum` may list plain integers; those are
 * turned into the bigints the column accepts.
 */
const constraintsOf = (validator: Validator): Constraints => {
    const raw = (metaOf(validator).constraints ?? {}) as Constraints;
    const isBigint = validator.kind === "bigint";
    const integer = isBigint || raw.type === "integer";
    let { maximum, minimum } = raw;

    if (typeof raw.exclusiveMinimum === "number") {
        const above = inclusiveAbove(raw.exclusiveMinimum, maximum, integer);

        minimum = minimum === undefined ? above : Math.max(minimum, above);
    }

    if (integer) {
        minimum = minimum === undefined ? undefined : Math.ceil(minimum);
        maximum = maximum === undefined ? undefined : Math.floor(maximum);
    }

    return {
        ...raw,
        enum: isBigint ? raw.enum?.map((value) => (Number.isInteger(value) ? BigInt(value as number) : value)) : raw.enum,
        maximum,
        minimum,
        minimumFromExclusive: raw.minimum === undefined && typeof raw.exclusiveMinimum === "number",
    };
};

/**
 * Field-name → generator heuristics, tried in order; the first rule whose any
 * keyword is a substring of the (lower-cased) column name wins. Order matters:
 * `firstname`/`lastname`/`username` precede the broad `name` rule so a `username`
 * column doesn't collapse to a full name.
 */
const STRING_HEURISTICS: ReadonlyArray<{ generate: (input: unknown) => string; keywords: ReadonlyArray<string> }> = [
    { generate: (input) => copycat.email(input), keywords: ["email"] },
    { generate: (input) => copycat.firstName(input), keywords: ["firstname"] },
    { generate: (input) => copycat.lastName(input), keywords: ["lastname", "surname"] },
    { generate: (input) => copycat.username(input), keywords: ["username"] },
    { generate: (input) => copycat.fullName(input), keywords: ["name"] },
    { generate: (input) => copycat.sentence(input, { max: 5, min: 2 }), keywords: ["title"] },
    { generate: (input) => copycat.url(input), keywords: ["url", "link", "image", "avatar"] },
    { generate: (input) => copycat.phoneNumber(input), keywords: ["phone"] },
    { generate: (input) => copycat.paragraph(input), keywords: ["description", "bio", "body", "content", "text"] },
    { generate: (input) => copycat.slug(input), keywords: ["slug", "key", "code"] },
    { generate: (input) => copycat.city(input), keywords: ["city"] },
    { generate: (input) => copycat.country(input), keywords: ["country"] },
    { generate: (input) => copycat.streetAddress(input), keywords: ["address", "street"] },
    { generate: (input) => copycat.password(input), keywords: ["password", "secret", "token"] },
];

/**
 * Column-name suffixes/keywords that mean "this number is a moment in time".
 *
 * Lunora stores dates as epoch-ms NUMBERS (see the `date`/`timestamp` arm
 * below), so a `createdAt: v.number()` column is indistinguishable from a
 * quantity by validator kind alone — and seeding it as `641` produces rows no
 * date filter, sort, or range search can do anything with. The name is the only
 * signal available, and it is the same signal the string heuristics already use.
 *
 * Bare `time` is deliberately NOT in this set: `responseTime`, `loadTime`, and
 * `elapsedTime` are durations, and seeding a duration as ~1.7e12 is worse than
 * leaving it a plain number. A false negative here is boring data; a false
 * positive is nonsense data. `timestamp` stays because it is unambiguous.
 */
const TIMESTAMP_WORDS: ReadonlySet<string> = new Set(["at", "date", "deadline", "expires", "expiry", "since", "timestamp", "until"]);

/** camelCase boundary — `lastSeenAt` → `last Seen At`. Module scope so it is compiled once. */
const CAMEL_BOUNDARY = /([a-z\d])([A-Z])/gu;

/** `_`, `-`, and whitespace separators. */
const WORD_SEPARATORS = /[\s_-]+/u;

/** Split a column name into lower-cased words across camelCase and `_`/`-`/space boundaries: `lastSeenAt` becomes `last`, `seen`, `at`. */
const wordsOf = (fieldName: string): string[] =>
    fieldName
        .replaceAll(CAMEL_BOUNDARY, "$1 $2")
        .split(WORD_SEPARATORS)
        .filter((word) => word !== "")
        .map((word) => word.toLowerCase());

/**
 * Default numeric bounds, used when a column declares none. Named (rather than
 * inlined at the two `??` sites) because `@lunora/seed`'s unique-value planner
 * has to know the exact range a column will draw from to decide how many
 * distinct rows it can produce — an inlined literal would drift.
 */
const NUMBER_RANGE = { max: 1000, min: 0 } as const;

/** Default `v.bigint()` bounds. Plain numbers, like declared bounds: the value is drawn as a number and converted last. */
const BIGINT_RANGE = { max: 1_000_000, min: 0 } as const;

/** How far back a generated timestamp may fall. Six months is wide enough that a `YYYY-MM` search selects a real subset rather than everything or nothing. */
const TIMESTAMP_WINDOW_MS = 180 * 24 * 60 * 60 * 1000;

/**
 * The interval a numeric column actually draws from: its declared bounds, with
 * the default range supplying only the side the column left open.
 *
 * A ONE-SIDED bound that falls outside the default window SLIDES that window
 * rather than crossing it. Completing the missing side with the raw default
 * produced `min: 0, max: -1` for `v.bigint().max(-1)` and `min: 1_000_001, max:
 * 1_000_000` for `v.bigint().min(1_000_001)` — empty intervals no generator can
 * draw from, and the `.unique()` twin read the same pair as a capacity of zero
 * and refused the column outright. A one-sided bound that still overlaps the
 * default window leaves it alone, so `v.number().max(5)` keeps drawing a rating
 * from `[0, 5]` instead of from a window slid a thousand below zero.
 *
 * Two declared bounds that cross are the schema's own contradiction, and are
 * refused with the column named rather than passed on as a raw generator error.
 */
const resolveRange = (constraints: Constraints, defaults: { max: number; min: number }, fieldName: string): { max: number; min: number } => {
    const { maximum, minimum } = constraints;

    if (maximum !== undefined && minimum !== undefined && minimum > maximum) {
        throw new LunoraError(
            "INTERNAL",
            `Seed constraint error for field "${fieldName}": minimum (${String(minimum)}) > maximum (${String(maximum)}). Adjust the schema constraints.`,
        );
    }

    const width = defaults.max - defaults.min;

    return {
        max: maximum ?? (minimum !== undefined && minimum > defaults.max ? minimum + width : defaults.max),
        min: minimum ?? (maximum !== undefined && maximum < defaults.min ? maximum - width : defaults.min),
    };
};

/**
 * Whether `fieldName` names a moment in time.
 *
 * Matches on the LAST WORD, not on a substring: `format` ends in "at",
 * `candidateId` contains "date", and `timeout` contains "time" — none of them is
 * a timestamp, and a latitude of 1.78e12 is not a latitude.
 * Naming a column `somethingAt` / `somethingDate` is the convention this leans on.
 */
const isTimestampField = (fieldName: string): boolean => {
    const words = wordsOf(fieldName);
    const last = words.at(-1);

    return last !== undefined && TIMESTAMP_WORDS.has(last);
};

/**
 * Whether a numeric column takes epoch-ms: time-named, with no declared bounds.
 * A `.positive()` bound (an exclusive minimum at or below zero) does not count —
 * every timestamp clears it, and treating it as a bound turned `createdAt:
 * v.number().positive()` into a quantity in `[0, 1000]`.
 */
const isEpochColumn = (constraints: Constraints, fieldName: string): boolean =>
    constraints.maximum === undefined &&
    (constraints.minimum === undefined || (constraints.minimumFromExclusive === true && (constraints.exclusiveMinimum ?? 0) <= 0)) &&
    isTimestampField(fieldName);

/**
 * A deterministic epoch-ms within {@link TIMESTAMP_WINDOW_MS} before `now`.
 *
 * `now` is injected rather than read here — and is REQUIRED, with no default —
 * so a plan stays reproducible: the same seed plus the same `now` yields the
 * same rows, which is what makes a seeded screenshot or a bug report
 * replayable. A default here would let a caller silently forget to pass one
 * and quietly lose the determinism the package promises.
 */
const generateTimestamp = (input: unknown, now: number): number => now - copycat.int(input, { max: TIMESTAMP_WINDOW_MS, min: 0 });

/**
 * Refuse a column the seeder cannot invent a conforming value for, naming it.
 *
 * Falling through to the generic `copycat.word` would produce a value the very
 * next `ctx.db.insert` rejects, reported as a validation failure on a row
 * nobody wrote by hand. The `.unique()` twin (`planUniqueDeal`) refuses the
 * same shapes for the same reason, so the two paths agree on which columns are
 * seedable at all.
 */
const refuseColumn = (fieldName: string, why: string): never => {
    throw new LunoraError(
        "INTERNAL",
        `@lunora/seed: column "${fieldName}" ${why}. ` +
            `Supply a value via \`overrides\` (\`{ <table>: { ${fieldName}: … } }\`) or restrict the run with \`only\` so the table is skipped.`,
    );
};

/** The length window a generated string has to land in. `max` is `Infinity` when the column declares no `maxLength`. */
interface LengthBounds {
    max: number;
    min: number;
}

/**
 * The shortest string inside `bounds` that `seed` can reach: repeated until it
 * clears `bounds.min`, then cut to `bounds.max`. An empty seed repeats `"x"` so
 * the result is never the empty string.
 *
 * Safe on a SHAPELESS value only — repeating or cutting one that has to satisfy
 * a `format` is what {@link FormatSpec.fit} exists to do properly.
 */
const stretch = (seed: string, bounds: LengthBounds): string => {
    const base = seed === "" ? "x" : seed;
    const length = Math.min(Math.max(base.length, bounds.min), bounds.max);

    return base.padEnd(length, base).slice(0, length);
};

/**
 * Domain a refitted address is rebuilt around when the generated one leaves no
 * room for a local part. Shared with `unique-value.ts`, whose `stringCapacity`
 * budgets for this exact width — the two have to agree, or one path refuses a
 * column the other happily seeds over its `maxLength`.
 */
const FALLBACK_EMAIL_DOMAIN = "@example.com";

/** Scheme a refitted `uri` value is rebuilt on. */
const URL_SCHEME = "https://";

/** Characters `v.string().email()`'s pattern forbids in the local part. */
const NOT_EMAIL_LOCAL = /[\s@]/gu;

/** Everything but an ASCII alphanumeric. A purely alphanumeric label is a valid host at EVERY length, so a host reduced to one survives any cut or repeat. */
const NOT_HOST_ALNUM = /[^a-z\d]/gu;

/**
 * Rebuild `value` as an address inside `bounds`, keeping its generated domain
 * when the column is wide enough for it and falling back to
 * {@link FALLBACK_EMAIL_DOMAIN} when it is not. Only the local part is cut or
 * repeated — it is the one span whose length the address's shape does not
 * depend on.
 */
const fitEmail = (value: string, bounds: LengthBounds): string => {
    const at = value.lastIndexOf("@");
    const generated = at > 0 ? value.slice(at) : "";
    // A generated domain as wide as the whole column leaves nothing for a local
    // part, and an address with an empty local part is not one.
    const domain = generated.length > 0 && generated.length < bounds.max ? generated : FALLBACK_EMAIL_DOMAIN;
    const local = (at > 0 ? value.slice(0, at) : value).replaceAll(NOT_EMAIL_LOCAL, "");

    return `${stretch(local, { max: bounds.max - domain.length, min: Math.max(1, bounds.min - domain.length) })}${domain}`;
};

/**
 * Rebuild `value` as an `https:` URL inside `bounds`. The host is reduced to its
 * alphanumerics before being cut or repeated, so the result parses at every
 * length the bounds admit — cutting the generated URL in place instead is what
 * produced `"https://"` and `"https:/"` for a narrow column.
 */
const fitUrl = (value: string, bounds: LengthBounds): string => {
    const host = URL.canParse(value) ? new URL(value).hostname.replaceAll(NOT_HOST_ALNUM, "") : "";

    return `${URL_SCHEME}${stretch(host, { max: bounds.max - URL_SCHEME.length, min: Math.max(1, bounds.min - URL_SCHEME.length) })}`;
};

/**
 * How one JSON Schema `format` keyword a string column can declare
 * (`v.string().email()` → `email`, `v.string().url()` → `uri`) is generated and,
 * when the column's length bounds exclude what was generated, rebuilt.
 *
 * A declared format is authoritative over the field-name heuristics below — the
 * column's own validator re-checks it on insert, and it is the same rule the
 * `number` arm applies to declared bounds ("a schema that says `minimum: 0,
 * maximum: 5` means a rating, whatever the column is called").
 */
interface FormatSpec {
    /** Rebuild a conforming value inside `bounds`. Called only when the generated one falls outside them. */
    fit: (value: string, bounds: LengthBounds) => string;
    /** Produce a conforming value, ignoring length. */
    generate: (input: unknown) => string;
    /** Shortest value {@link FormatSpec.fit} can build. A `maxLength` below it admits no conforming value at all. */
    minimum: number;
}

const FORMAT_SPECS: Readonly<Record<string, FormatSpec>> = {
    email: { fit: fitEmail, generate: (input) => copycat.email(input), minimum: FALLBACK_EMAIL_DOMAIN.length + 1 },
    uri: { fit: fitUrl, generate: (input) => copycat.url(input), minimum: URL_SCHEME.length + 1 },
};

/** Field-name heuristic generation for a column that declares no `format`. */
const generateHeuristicString = (fieldName: string, input: unknown): string => {
    const lower = fieldName.toLowerCase();
    const rule = STRING_HEURISTICS.find((entry) => entry.keywords.some((keyword) => lower.includes(keyword)));

    return rule === undefined ? copycat.word(input) : rule.generate(input);
};

/**
 * Generate a string column's value: a declared shape first, the field-name
 * heuristics otherwise, then the declared length bounds.
 *
 * The bounds are applied THROUGH the shape, never over it. A format-constrained
 * value has spans whose length carries meaning — an address's domain, a URL's
 * scheme — and cutting or repeating it blindly emits a value the column's own
 * validator rejects on the very next insert (`v.string().email().max(20)` seeded
 * `"preston.crist+0@yaho"`), reported as a validation failure on a row nobody
 * wrote by hand. A shapeless value has no such spans and is simply stretched.
 *
 * A `maxLength` too narrow for ANY conforming value is refused with the column
 * named, the same as the `.pattern()` and unknown-format cases and for the same
 * reason: it is a property of the schema, not of the value that happened to be
 * generated, so the refusal is deterministic rather than a coin flip per row.
 */
const generateString = (fieldName: string, input: unknown, constraints: Constraints): string => {
    const { format, maxLength, minLength, pattern } = constraints;

    if (pattern !== undefined) {
        return refuseColumn(
            fieldName,
            `is constrained to the pattern /${pattern}/, and the seeder cannot invent a value matching an arbitrary regular expression`,
        );
    }

    if (maxLength !== undefined && minLength !== undefined && minLength > maxLength) {
        throw new LunoraError(
            "INTERNAL",
            `Seed constraint error for field "${fieldName}": minLength (${String(minLength)}) > maxLength (${String(maxLength)}). Adjust the schema constraints.`,
        );
    }

    const bounds: LengthBounds = { max: maxLength ?? Number.POSITIVE_INFINITY, min: minLength ?? 0 };

    if (format === undefined) {
        return stretch(generateHeuristicString(fieldName, input), bounds);
    }

    const spec = FORMAT_SPECS[format];

    if (spec === undefined) {
        return refuseColumn(fieldName, `declares format "${format}", which the seeder has no generator for`);
    }

    if (bounds.max < spec.minimum) {
        return refuseColumn(
            fieldName,
            `declares format "${format}" with maxLength ${String(maxLength)}, and the shortest ${format} value the seeder can build is ${String(spec.minimum)} characters`,
        );
    }

    const value = spec.generate(input);

    return value.length >= bounds.min && value.length <= bounds.max ? value : spec.fit(value, bounds);
};

/** A quantity inside the column's declared (or default) range. */
const generateNumber = (input: unknown, constraints: Constraints, fieldName: string): number => {
    const { max, min } = resolveRange(constraints, NUMBER_RANGE, fieldName);

    // `v.number()` is a float column, so honour non-integer bounds with a
    // float (faker's integer generator rejects fractional min/max) — unless
    // the column is `.int()`, whose bounds `constraintsOf` already rounded inward.
    if (constraints.type === "integer" || (Number.isInteger(min) && Number.isInteger(max))) {
        return copycat.int(input, { max, min });
    }

    // `copycat.float` rounds to hundredths, and faker throws when no hundredth lies in the range.
    if (Math.ceil(min * 100) > Math.floor(max * 100)) {
        return min + (max - min) * copycat.float(input, { fractionDigits: 6, max: 1, min: 0 });
    }

    return copycat.float(input, { max, min });
};

/**
 * The shortest and longest array a column's `minItems` / `maxItems` admit, which the generator draws a
 * length from and the `.unique()` deal counts distinct arrays over. Shared so the two cannot disagree.
 */
const arrayLengths = (constraints: Constraints, fieldName: string): readonly [lowest: number, highest: number] => {
    // A length is a whole number, so a fractional limit admits only the integers inside it.
    const fewest = constraints.minItems === undefined ? undefined : Math.max(0, Math.ceil(constraints.minItems));
    // An infinite maximum is a limit the array never reaches, the same as none.
    const most = constraints.maxItems === undefined || constraints.maxItems === Number.POSITIVE_INFINITY ? undefined : Math.floor(constraints.maxItems);
    const lowest = fewest ?? Math.max(0, Math.min(1, most ?? 1));
    const highest = most ?? Math.max(3, lowest);

    if (highest < lowest) {
        return refuseColumn(
            fieldName,
            `declares minItems ${String(constraints.minItems)} and maxItems ${String(constraints.maxItems)}, which no whole array length satisfies`,
        );
    }

    return [lowest, highest];
};

/** The longest array the generator draws on its own, whatever a column's `maxItems` allows. */
const SEEDED_ARRAY_MAX_ITEMS = 3;

const generateValue = (validator: Validator, fieldName: string, input: unknown, now: number): unknown => {
    const inner = unwrapOptional(validator);
    const constraints = constraintsOf(inner);

    if (constraints.enum !== undefined && constraints.enum.length > 0) {
        return copycat.oneOf(input, constraints.enum);
    }

    switch (inner.kind) {
        case "any": {
            return copycat.word(input);
        }

        case "array": {
            const element = metaOf(inner).inner;

            if (element === undefined) {
                return [];
            }

            const [lowest, highest] = arrayLengths(constraints, fieldName);

            // `maxItems` is often a safety cap (`.max(100_000)`), not a size to fill: drawing across it would give each
            // row tens of thousands of items. A seeded array stays short, but never below the declared minimum.
            return copycat.times(input, [lowest, Math.max(lowest, Math.min(highest, SEEDED_ARRAY_MAX_ITEMS))], (itemInput) =>
                generateValue(element, fieldName, itemInput, now),
            );
        }

        case "bigint": {
            return BigInt(copycat.int(input, resolveRange(constraints, BIGINT_RANGE, fieldName)));
        }

        case "boolean": {
            return copycat.bool(input);
        }

        case "bytes": {
            return Uint8Array.from({ length: 8 }, (_, index) => copycat.int([input, index], { max: 255, min: 0 })).buffer;
        }

        case "date":
        case "timestamp": {
            // Lunora stores dates as epoch-ms numbers, anchored on the caller's
            // `now` like every other time-valued column — the `number` arm's
            // `isEpochColumn` branch below, and the `.unique()` twin's
            // `temporalDeal`. A generator-local window would put two spellings
            // of the same column (`v.timestamp()` and `v.timestamp().unique()`)
            // decades apart, and would ignore the one input `SeedOptions.now`
            // exists to pin.
            return generateTimestamp(input, now);
        }

        case "from": {
            // `v.from(externalSchema)` delegates to a Standard Schema library, and
            // there is nothing here to introspect — the seeder cannot know whether
            // it wants a UUID, an ISO date, or a 20-field object.
            return refuseColumn(
                fieldName,
                "is a v.from() validator, whose external Standard Schema the seeder cannot introspect to invent a conforming value (give the column a concrete v.* type instead)",
            );
        }

        case "geoPoint": {
            return {
                lat: copycat.float([input, "lat"], { fractionDigits: 6, max: 90, min: -90 }),
                lng: copycat.float([input, "lng"], { fractionDigits: 6, max: 180, min: -180 }),
            };
        }

        case "id": {
            // Reached only when the FK has no seeded parent — emit a placeholder id.
            return copycat.uuid(input);
        }

        case "literal": {
            return metaOf(inner).value;
        }

        case "null": {
            // eslint-disable-next-line unicorn/no-null -- null is the domain value of a v.null() column
            return null;
        }

        case "number": {
            // A time-named column with no explicit bounds is epoch-ms, not a
            // quantity. Declared bounds win — a schema that says `minimum: 0,
            // maximum: 5` means a rating, whatever the column is called.
            if (isEpochColumn(constraints, fieldName)) {
                return generateTimestamp(input, now);
            }

            return generateNumber(input, constraints, fieldName);
        }

        case "object": {
            const shape = metaOf(inner).shape ?? {};

            return Object.fromEntries(Object.entries(shape).map(([key, child]) => [key, generateValue(child, key, [input, key], now)]));
        }

        case "record": {
            const { keyValidator, valueValidator } = metaOf(inner);
            const entries = copycat.times(input, [1, 3], (itemInput) => {
                // `v.record(keyValidator, valueValidator)` re-parses every key
                // through `keyValidator`, so honour any key constraints (minLength,
                // format, …) rather than emitting a plain lorem word that the
                // writer's validation would reject. Keys must be strings.
                const key = keyValidator === undefined ? copycat.word(["k", itemInput]) : String(generateValue(keyValidator, fieldName, ["k", itemInput], now));
                const value = valueValidator === undefined ? copycat.word(["v", itemInput]) : generateValue(valueValidator, fieldName, ["v", itemInput], now);

                return [key, value] as const;
            });

            return Object.fromEntries(entries);
        }

        case "storage": {
            return `seed/${copycat.uuid(input)}`;
        }

        case "string": {
            return generateString(fieldName, input, constraints);
        }

        case "union": {
            const members = metaOf(inner).members ?? [];
            const chosen = copycat.oneOf(input, members);

            return chosen === undefined ? copycat.word(input) : generateValue(chosen, fieldName, [input, "u"], now);
        }

        default: {
            // A word is wrong for every kind without a case above, so a kind added to
            // `@lunora/values` is refused here until it has a generator.
            return refuseColumn(fieldName, `is a v.${inner.kind}() column, which the seeder has no generator for`);
        }
    }
};

export { arrayLengths, BIGINT_RANGE, constraintsOf, FALLBACK_EMAIL_DOMAIN, generateValue, isEpochColumn, NUMBER_RANGE, resolveRange };
export type { Constraints };
