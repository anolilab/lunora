import { isPlainObject } from "../../../shared/is-plain-object";
import { ID_FIELD } from "../../../shared/page-result";

/** Reads `_id` off any value: a primitive, an array or a decoded `Date`/`Map` has none, so the plain-object test is not needed here. */
const idOf = (value: unknown): string | undefined => {
    const id = (value as Record<string, unknown> | null | undefined)?.[ID_FIELD];

    return typeof id === "string" ? id : undefined;
};

const indexById = (rows: ReadonlyArray<unknown>): Map<string, unknown> => {
    const byId = new Map<string, unknown>();

    for (const row of rows) {
        const id = idOf(row);

        if (id !== undefined) {
            byId.set(id, row);
        }
    }

    return byId;
};

const shareArray = (previous: ReadonlyArray<unknown>, next: unknown[]): ReadonlyArray<unknown> => {
    let identical = previous.length === next.length;
    // Built on the first row that is not where it was, so an in-place update never pays for it.
    let previousById: Map<string, unknown> | undefined;

    for (let index = 0; index < next.length; index += 1) {
        const candidate = next[index];
        let counterpart = previous[index];
        const candidateId = idOf(candidate);

        if (candidateId !== undefined && idOf(counterpart) !== candidateId) {
            previousById ??= indexById(previous);
            counterpart = previousById.get(candidateId);
        }

        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion with shareStructure
        const shared = counterpart === undefined ? candidate : shareStructure(counterpart, candidate);

        // eslint-disable-next-line no-param-reassign -- `next` is the caller's freshly decoded tree, see shareStructure
        next[index] = shared;
        identical &&= shared === previous[index];
    }

    return identical ? previous : next;
};

const shareRecord = (previous: Record<string, unknown>, next: Record<string, unknown>): Record<string, unknown> => {
    const keys = Object.keys(next);
    const previousKeys = Object.keys(previous);
    let identical = keys.length === previousKeys.length;
    let position = 0;

    for (const key of keys) {
        // A key that moved counts as a change: the order of a record's keys can carry meaning.
        const inPlace = previousKeys[position] === key;

        // `in` would also find `constructor` or `__proto__` on the prototype and share against it.
        if (inPlace || Object.hasOwn(previous, key)) {
            // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion with shareStructure
            const shared = shareStructure(previous[key], next[key]);

            // `key` is an own data property of `next`, so even `__proto__` is written as a field, never as the prototype.
            // eslint-disable-next-line no-param-reassign -- `next` is the caller's freshly decoded tree, see shareStructure
            next[key] = shared;
            identical &&= inPlace && shared === previous[key];
        } else {
            identical = false;
        }

        position += 1;
    }

    return identical ? previous : next;
};

/**
 * Return `next` with every subtree that is deeply equal to the same place in `previous`
 * replaced by the `previous` reference, so a snapshot that moved one row keeps the identity
 * of the rest. Only plain objects and arrays are compared; anything else is taken as it is.
 * Id-bearing rows are matched by `_id`, so a row that changed position still keeps its identity.
 *
 * `next` is rewritten in place, so it must be a tree the caller owns outright, as a fresh
 * `decodeWire` result is; nothing is copied, even for a record that changed.
 */
const shareStructure = (previous: unknown, next: unknown): unknown => {
    if (previous === next) {
        return previous;
    }

    if (Array.isArray(previous) && Array.isArray(next)) {
        return shareArray(previous, next);
    }

    if (isPlainObject(previous) && isPlainObject(next)) {
        return shareRecord(previous, next);
    }

    return next;
};

export default shareStructure;
