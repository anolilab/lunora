/**
 * Read/write key-set algebra for range-precise reactive invalidation.
 *
 * A live query that reads through an index touches a contiguous slice of that
 * index, not the whole table. This module turns the reader's staged index
 * conditions into that slice ({@link buildIndexRange}) and turns a written row
 * into the index keys it occupies ({@link indexKeysForRow}), so the reactive
 * layer can ask the only question that matters: *did this write land inside
 * the slice that query read?*
 *
 * Ranges are normalized to **half-open `[lo, hi)`** over the order-preserving
 * encoding in `index-key-codec.ts`. Half-open is what makes exclusive bounds
 * correct on compound indexes: for an index on `(a, b)`, a row `(a=1, b=5)`
 * encodes to `enc(1)!enc(5)!…`, which sorts strictly ABOVE the bare bound
 * `enc(1)!enc(5)`. So `lt("b", 5)` is simply an exclusive upper bound at that
 * position, while `gt("b", 5)` raises the lower bound to `enc(1)!enc(5)￿` —
 * above every row with `b === 5`, whatever its trailing components.
 *
 * Ranges travel as OBJECTS, never encoded into the row-dependency string
 * space. A document id is arbitrary user data, so any scheme that packed a
 * range into the same strings could be forged by an id shaped like one, and
 * a forged range reads as "this table is narrowed" — which suppresses
 * invalidations rather than adding them.
 *
 * Safety rule, applied everywhere below: **narrowing is an optimization,
 * never a correctness input.** Any uncertainty — an unencodable value, an
 * unrecognised comparator, a condition on a field outside the index prefix —
 * yields `undefined`, and every consumer treats `undefined` as "assume
 * touched" and falls back to whole-table invalidation. Missing an
 * invalidation would serve stale data; an extra one only costs a re-run.
 */

import { compareStrings } from "./aggregate-tally";
import { encodeIndexKey, encodeIndexValue, KEY_HIGH, KEY_SEPARATOR } from "./index-key-codec";
import type { RowMatch } from "./row-match";
import { couldMatch } from "./row-match";

/** A half-open `[lo, hi)` slice of one index on one table. */
interface KeyRange {
    /** Exclusive upper bound (encoded). */
    hi: string;
    /** Index name the range is expressed over. */
    index: string;
    /** Inclusive lower bound (encoded). */
    lo: string;

    /**
     * What a row in the slice must hold besides, for the read to depend on it. {@link matchRange} sets it over the whole id
     * index, for a read that names values and no slice.
     */
    match?: RowMatch;

    /**
     * The read may have walked the whole table to find what it matches. Says nothing about what it depends on: it is for
     * the full-scan statistics, which a whole-table dependency would otherwise have fed.
     */
    scan?: true;
    /** Table the index belongs to. */
    table: string;

    /**
     * Every column the read looks at, when it answers with something made of them and not with the rows themselves. A write
     * that leaves all of them as they were in a row it found there changes no such answer.
     */
    uses?: ReadonlyArray<string>;
}

/** One index position a written row occupies. */
interface IndexKeyEntry {
    /** Index name the key is expressed over. */
    index: string;
    /** Encoded compound key of the row under that index. */
    key: string;
}

/** A staged index condition, as collected by the fluent reader's range builder. */
interface StagedCondition {
    comparator: string;
    field: string;
    value: unknown;
}

/**
 * Comparators the range builder understands. Anything else (`!=`, `LIKE`, a
 * relation marker) makes the range unprovable, so we bail to whole-table.
 */
const EQUALITY = "=";

/** `>` / `>=` constrain the slice from BELOW (they raise `lo`). */
const GREATER_THAN = new Set([">", ">="]);

/** `<` / `<=` constrain the slice from ABOVE (they lower `hi`). */
const LESS_THAN = new Set(["<", "<="]);

/**
 * The reader's conditions, reduced to the only shape a contiguous slice can
 * take: an equality prefix plus at most one bound on either side of the next
 * field.
 */
interface ParsedConditions {
    /** Serialized equality values, one per leading index field. */
    equalities: unknown[];
    /** Serialized lower bound, when one was staged. */
    lower?: unknown;
    /** `true` for `>` (exclusive), `false` for `>=`. */
    lowerExclusive: boolean;
    /** Serialized upper bound, when one was staged. */
    upper?: unknown;
    /** `true` for `<` (exclusive), `false` for `<=`. */
    upperExclusive: boolean;
}

/**
 * Can `condition` extend a contiguous slice, given how many equalities have
 * been consumed so far and which field (if any) already carries a bound?
 *
 * Rejects a field outside the index, a comparator we do not model, a condition
 * that skips or revisits a position in the index order, an equality arriving
 * after a bound, and a bound on a second field — each of which would make the
 * slice non-contiguous, hence unprovable.
 */
const isContiguous = (fields: ReadonlyArray<string>, condition: StagedCondition, consumed: number, boundField: string | undefined): boolean => {
    const isEquality = condition.comparator === EQUALITY;
    const isBound = GREATER_THAN.has(condition.comparator) || LESS_THAN.has(condition.comparator);

    if (!isEquality && !isBound) {
        return false;
    }

    if (fields.indexOf(condition.field) !== consumed) {
        return false;
    }

    if (boundField === undefined) {
        return true;
    }

    // A bound is already staged: only further bounds on that same field can
    // still describe one contiguous slice.
    return !isEquality && boundField === condition.field;
};

/**
 * Reduce staged conditions to a {@link ParsedConditions}, or `undefined` when
 * they cannot describe one contiguous slice — a condition off the index, an
 * equality interrupting the prefix or following a bound, a comparator we do
 * not model, or two bounds on the same side (which would need intersection).
 */
const parseConditions = (
    fields: ReadonlyArray<string>,
    conditions: ReadonlyArray<StagedCondition>,
    serialize: (value: unknown) => unknown,
): ParsedConditions | undefined => {
    const parsed: ParsedConditions = { equalities: [], lowerExclusive: false, upperExclusive: false };
    let boundField: string | undefined;

    for (const condition of conditions) {
        const isEquality = condition.comparator === EQUALITY;
        const raisesLo = GREATER_THAN.has(condition.comparator);

        if (!isContiguous(fields, condition, parsed.equalities.length, boundField)) {
            return undefined;
        }

        if (isEquality) {
            parsed.equalities.push(serialize(condition.value));

            continue;
        }

        boundField = condition.field;

        if (raisesLo) {
            if (parsed.lower !== undefined) {
                return undefined;
            }

            parsed.lower = serialize(condition.value);
            parsed.lowerExclusive = condition.comparator === ">";
        } else {
            if (parsed.upper !== undefined) {
                return undefined;
            }

            parsed.upper = serialize(condition.value);
            parsed.upperExclusive = condition.comparator === "<";
        }
    }

    return parsed;
};

/** Position a bound value within the equality prefix, or `undefined` if unencodable. */
const boundAt = (prefix: string, value: unknown): string | undefined => {
    const encoded = encodeIndexValue(value);

    if (encoded === undefined) {
        return undefined;
    }

    return prefix === "" ? encoded : prefix + KEY_SEPARATOR + encoded;
};

/**
 * Build the index slice a reader touched.
 *
 * Accepts the shape `withIndex` can actually produce: an equality prefix over
 * the leading index fields, optionally followed by range bounds on the next
 * field. Returns `undefined` when the conditions do not form a provable
 * contiguous slice — the caller then records a whole-table dependency.
 * @param table the table being read
 * @param index the index name the reader staged
 * @param fields the index's fields, in index order
 * @param conditions the reader's staged conditions (already serialized values)
 * @param serialize canonicaliser applied to each bound before encoding, so the
 * range is expressed in the same form the row keys will be
 */
const buildIndexRange = (
    table: string,
    index: string,
    fields: ReadonlyArray<string>,
    conditions: ReadonlyArray<StagedCondition>,
    serialize: (value: unknown) => unknown,
): KeyRange | undefined => {
    if (fields.length === 0) {
        return undefined;
    }

    const parsed = parseConditions(fields, conditions, serialize);

    if (!parsed) {
        return undefined;
    }

    const prefix = encodeIndexKey(parsed.equalities);

    if (prefix === undefined) {
        return undefined;
    }

    // `lo` starts inclusive at the prefix and `hi` exclusive just past it; the
    // bounds below tighten one or both within that prefix.
    let lo = prefix;
    let hi = prefix + KEY_HIGH;

    if (parsed.lower !== undefined) {
        const at = boundAt(prefix, parsed.lower);

        if (at === undefined) {
            return undefined;
        }

        // `>` must clear rows whose bound component EQUALS the value while
        // still admitting rows whose value merely EXTENDS it as a prefix (a
        // string index: `gt("name", "Al")` must still match `"Alice"`). A raw
        // `at + KEY_HIGH` sorts above every such extension too — `"6" <
        // KEY_HIGH` — which silently drops them from the range and leaves the
        // written row's subscriber permanently stale. Separator-then-high
        // instead sorts BELOW every char an extension can start with (the
        // separator is the lowest emitted char) and ABOVE the bare bound
        // itself, so it excludes exactly the equal-and-shorter keys while
        // admitting every prefix extension.
        lo = parsed.lowerExclusive ? at + KEY_SEPARATOR + KEY_HIGH : at;
    }

    if (parsed.upper !== undefined) {
        const at = boundAt(prefix, parsed.upper);

        if (at === undefined) {
            return undefined;
        }

        // `<` is already exclusive at the bare position (rows with trailing
        // components sort above it); `<=` must additionally admit them.
        hi = parsed.upperExclusive ? at : at + KEY_HIGH;
    }

    // An empty or inverted slice matches nothing; treat it as unprovable
    // rather than emitting a range no write can ever fall into.
    if (lo >= hi) {
        return undefined;
    }

    return { hi, index, lo, table };
};

const isStructured = (value: unknown): boolean =>
    value !== null && typeof value === "object" && !(value instanceof Date) && !(value instanceof ArrayBuffer) && !ArrayBuffer.isView(value);

/**
 * Encode the index positions a row occupies, one entry per index whose key is
 * fully encodable. Indexes with an unencodable component are omitted — the
 * caller must therefore treat a missing index as "unknown", not "no match".
 * @param indexes the table's index definitions, in schema order
 * @param row the row's field values (post-write for an insert/patch, pre-write
 * for the outgoing position of a moved row)
 * @param serialize canonicaliser matching the one used to build ranges
 */
const indexKeysForRow = (
    indexes: ReadonlyArray<{ fields: ReadonlyArray<string>; name: string }>,
    row: Record<string, unknown>,
    serialize: (value: unknown) => unknown,
): IndexKeyEntry[] => {
    const entries: IndexKeyEntry[] = [];

    for (const index of indexes) {
        // An object is stored as tagged JSON, which orders otherwise than the JSON it serializes to here.
        const key = index.fields.some((field) => isStructured(row[field])) ? undefined : encodeIndexKey(index.fields.map((field) => serialize(row[field])));

        if (key !== undefined) {
            entries.push({ index: index.name, key });
        }
    }

    return entries;
};

/** Does `entry` fall inside the half-open slice `range`? */
const rangeContains = (range: KeyRange, entry: IndexKeyEntry): boolean => range.index === entry.index && entry.key >= range.lo && entry.key < range.hi;

/**
 * The index name for a row's own id. Every table has it implicitly, whether or
 * not it declares indexes, so a by-id read can be narrowed to the one row it
 * named. A user index that took the same name would only add touches, never
 * hide one: every written row carries its id key, and a row lacking its key on
 * a declared index carries {@link UNKNOWN_KEY} for it instead.
 */
const ID_INDEX = "!id";

/**
 * Marks a row whose position on an index is unknown (an unencodable or missing
 * field). Unlike leaving the index out, it survives the batch gate folding rows
 * together, so another row's key on that index cannot stand in for it. No real
 * key equals it: the codec never emits `KEY_HIGH`.
 */
const UNKNOWN_KEY = KEY_HIGH;

/** `keys` plus an {@link UNKNOWN_KEY} entry for each of `indexes` it has no key on. */
const withUnknownIndexKeys = (indexes: ReadonlyArray<{ name: string }>, keys: IndexKeyEntry[]): IndexKeyEntry[] => {
    if (keys.length === indexes.length) {
        return keys;
    }

    const keyed = new Set(keys.map((entry) => entry.index));

    return [
        ...keys,
        ...indexes
            .filter((index) => !keyed.has(index.name))
            .map((index) => {
                return { index: index.name, key: UNKNOWN_KEY };
            }),
    ];
};

/**
 * What stands in for the positions of a row that a write left exactly as it was. Not an empty list, which means that
 * nothing is known. A consumer that does not know the name finds no key on its own index, and assumes too much.
 */
const UNCHANGED_KEYS: ReadonlyArray<IndexKeyEntry> = [{ index: "!unchanged", key: "" }];

/** Whether `keys`, of everything a batch wrote to a table, name only rows it left exactly as they were. */
const areUnchanged = (keys: ReadonlyArray<IndexKeyEntry> | undefined): boolean =>
    keys !== undefined && keys.length > 0 && keys.every(({ index }) => index === UNCHANGED_KEYS[0]?.index);

/**
 * The written row behind an id key: its values before and after the write. Held beside the entry, not on it, because
 * entries travel to relay shards as JSON; one that arrives there has no row, and so counts as touching every match.
 */
const writtenRows = new WeakMap<IndexKeyEntry, ReadonlyArray<Record<string, unknown>>>();

/** The position a row with `id` occupies on {@link ID_INDEX}, with the `images` of it a write leaves behind and takes away. */
const idIndexKey = (id: string, images?: ReadonlyArray<Record<string, unknown>>): IndexKeyEntry => {
    const entry: IndexKeyEntry = { index: ID_INDEX, key: id };

    if (images !== undefined) {
        // Copied: an `after` trigger is handed the same object, and may change it before the batch is judged.
        writtenRows.set(
            entry,
            images.map((image) => {
                return { ...image };
            }),
        );
    }

    return entry;
};

/**
 * The dependency of a read on every row of `table` that satisfies `match`, whether it exists yet or not. The bounds take in
 * every id, so a consumer that knows nothing of `match` assumes too much rather than too little.
 */
const matchRange = (table: string, match: RowMatch, { scan = false, uses }: { scan?: boolean; uses?: ReadonlyArray<string> } = {}): KeyRange => {
    return { hi: KEY_HIGH, index: ID_INDEX, lo: "", match, ...(scan ? { scan } : {}), table, ...(uses === undefined ? {} : { uses }) };
};

/** Whether a column that went from `before` to `after` reads the same to SQL, which takes a missing value for `null`. */
const isSameValue = (before: unknown, after: unknown): boolean => Object.is(before ?? undefined, after ?? undefined);

/**
 * Whether a row written at `keys` may satisfy `match`, before the write or after it, and differs in what the read uses of
 * it. A row nothing is known of may, and does.
 */
const keysTouchMatch = (match: RowMatch, uses: ReadonlyArray<string> | undefined, keys: ReadonlyArray<IndexKeyEntry>): boolean => {
    const rows = keys.filter((entry) => entry.index === ID_INDEX);

    return (
        rows.length === 0 ||
        rows.some((entry) => {
            const images = writtenRows.get(entry);

            if (images === undefined) {
                return true;
            }

            const [before, after] = images;

            // One image is a row that came or went.
            if (uses !== undefined && before !== undefined && after !== undefined && uses.every((field) => isSameValue(before[field], after[field]))) {
                return false;
            }

            return images.some((image) => couldMatch(image, match));
        })
    );
};

/**
 * Every slice {@link idRange} minted. Tracked by identity rather than by index
 * name, because nothing stops a schema declaring an index called `!id`, and its
 * ranges must never be mistaken for point reads.
 */
const pointRanges = new WeakSet<KeyRange>();

/**
 * The slice holding exactly the row `id`. Half-open over raw strings: `id + "\0"`
 * is the immediate successor of `id`, so nothing else falls inside.
 */
const idRange = (table: string, id: string): KeyRange => {
    const range: KeyRange = { hi: `${id}\u0000`, index: ID_INDEX, lo: id, table };

    pointRanges.add(range);

    return range;
};

/** Was `range` minted by {@link idRange} for a point read? */
const isPointRange = (range: KeyRange): boolean => pointRanges.has(range);

/** `ranges` sorted by `lo` with overlapping or adjacent slices merged, so a key needs one binary search. */
const mergeSorted = (ranges: ReadonlyArray<KeyRange>): KeyRange[] => {
    const sorted = ranges.toSorted((a, b) => compareStrings(a.lo, b.lo));
    const merged: KeyRange[] = [];

    for (const range of sorted) {
        const last = merged.at(-1);

        if (last && range.lo <= last.hi) {
            if (range.hi > last.hi) {
                merged[merged.length - 1] = { ...last, hi: range.hi };
            }
        } else {
            merged.push(range);
        }
    }

    return merged;
};

/** Does `key` fall inside one of `merged` (sorted, disjoint)? */
const mergedContains = (merged: ReadonlyArray<KeyRange>, key: string): boolean => {
    let low = 0;
    let high = merged.length - 1;

    while (low <= high) {
        const middle = Math.floor((low + high) / 2);
        const range = merged[middle] as KeyRange;

        if (key < range.lo) {
            high = middle - 1;
        } else if (key >= range.hi) {
            low = middle + 1;
        } else {
            return true;
        }
    }

    return false;
};

const groupByIndex = <T extends { index: string }, V>(items: ReadonlyArray<T>, value: (item: T) => V): Map<string, V[]> => {
    const groups = new Map<string, V[]>();

    for (const item of items) {
        const group = groups.get(item.index);

        if (group) {
            group.push(value(item));
        } else {
            groups.set(item.index, [value(item)]);
        }
    }

    return groups;
};

/** One-range form of {@link keysTouchRanges}, under the same rule: no key on its index counts as touched. */
const keysTouchRange = (range: KeyRange, keys: ReadonlyArray<IndexKeyEntry>): boolean => {
    if (range.match !== undefined && !keysTouchMatch(range.match, range.uses, keys)) {
        return false;
    }

    let keyed = false;

    for (const entry of keys) {
        if (entry.index === range.index) {
            if (entry.key === UNKNOWN_KEY || (entry.key >= range.lo && entry.key < range.hi)) {
                return true;
            }

            keyed = true;
        }
    }

    return !keyed;
};

/**
 * Did any of `keys` land inside any of `ranges`?
 *
 * Returns `true` (assume touched) whenever either side is unknown, so callers
 * can pass through partial information without special-casing it.
 *
 * A query doing many `get`s carries one range per id, so ranges are merged per
 * index and each key binary-searched: a bulk write against a wide footprint
 * costs `(R + K) log R`, not `R * K`. Reads by value are compared one by one.
 */
const keysTouchRanges = (ranges: ReadonlyArray<KeyRange> | undefined, keys: ReadonlyArray<IndexKeyEntry> | undefined): boolean => {
    if (!ranges || ranges.length === 0 || !keys || keys.length === 0) {
        return true;
    }

    // The reactive cache tests one range at a time on every write; skip the
    // grouping allocations for it.
    if (ranges.length === 1) {
        return keysTouchRange(ranges[0] as KeyRange, keys);
    }

    if (ranges.some((range) => range.match !== undefined && keysTouchRange(range, keys))) {
        return true;
    }

    const slices = ranges.filter(({ match }) => match === undefined);
    const keysByIndex = groupByIndex(keys, (entry) => entry.key);

    // A range over an index the write produced no key for (unencodable
    // component) is unprovable, so it counts as touched.
    if (slices.some((range) => !keysByIndex.has(range.index))) {
        return true;
    }

    const rangesByIndex = groupByIndex(slices, (range) => range);

    for (const [index, indexRanges] of rangesByIndex) {
        const merged = indexRanges.length === 1 ? indexRanges : mergeSorted(indexRanges);

        if ((keysByIndex.get(index) as string[]).some((key) => key === UNKNOWN_KEY || mergedContains(merged, key))) {
            return true;
        }
    }

    return false;
};

export {
    areUnchanged,
    buildIndexRange,
    idIndexKey,
    idRange,
    indexKeysForRow,
    isPointRange,
    keysTouchRanges,
    matchRange,
    rangeContains,
    UNCHANGED_KEYS,
    withUnknownIndexKeys,
};
export type { IndexKeyEntry, KeyRange, StagedCondition };
