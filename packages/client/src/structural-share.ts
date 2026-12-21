import { ID_FIELD } from "../../../shared/page-result";

const isPlainRecord = (value: unknown): value is Record<string, unknown> => {
    if (typeof value !== "object" || value === null) {
        return false;
    }

    const prototype = Object.getPrototypeOf(value) as unknown;

    return prototype === Object.prototype || prototype === null;
};

const idOf = (value: unknown): string | undefined => {
    if (!isPlainRecord(value)) {
        return undefined;
    }

    const id = value[ID_FIELD];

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

/** A plain assignment of `__proto__` would replace the prototype; `decodeWire` makes it an own field, and so must the copy. */
const setField = (target: Record<string, unknown>, key: string, value: unknown): void => {
    if (key === "__proto__") {
        Object.defineProperty(target, key, { configurable: true, enumerable: true, value, writable: true });
    } else {
        // eslint-disable-next-line no-param-reassign -- fills the copy the caller just allocated
        target[key] = value;
    }
};

/** A new record holding `source`'s value for each of `keys` up to, not including, `stop`. */
const copyFields = (source: Record<string, unknown>, keys: ReadonlyArray<string>, stop?: string): Record<string, unknown> => {
    const copy: Record<string, unknown> = {};

    for (const key of keys) {
        if (key === stop) {
            break;
        }

        setField(copy, key, source[key]);
    }

    return copy;
};

const shareArray = (previous: ReadonlyArray<unknown>, next: ReadonlyArray<unknown>): ReadonlyArray<unknown> => {
    let identical = previous.length === next.length;
    // Built on the first row that is not where it was, so an in-place update never pays for it.
    let previousById: Map<string, unknown> | undefined;

    const result = next.map((candidate, index) => {
        let counterpart = previous[index];
        const candidateId = idOf(candidate);

        if (candidateId !== undefined && idOf(counterpart) !== candidateId) {
            previousById ??= indexById(previous);
            counterpart = previousById.get(candidateId);
        }

        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion with shareStructure
        const shared = counterpart === undefined ? candidate : shareStructure(counterpart, candidate);

        if (shared !== previous[index]) {
            identical = false;
        }

        return shared;
    });

    return identical ? previous : result;
};

const shareRecord = (previous: Record<string, unknown>, next: Record<string, unknown>): Record<string, unknown> => {
    const keys = Object.keys(next);
    // Allocated at the first field that differs, so an unchanged row costs one pass and no copy.
    let result: Record<string, unknown> | undefined;

    for (const key of keys) {
        // `in` would also find `constructor` or `__proto__` on the prototype and share against it.
        const known = Object.hasOwn(previous, key);
        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion with shareStructure
        const shared = known ? shareStructure(previous[key], next[key]) : next[key];

        if (result === undefined && (!known || shared !== previous[key])) {
            result = copyFields(previous, keys, key);
        }

        if (result !== undefined) {
            setField(result, key, shared);
        }
    }

    if (result !== undefined) {
        return result;
    }

    // Every field of `next` is `previous`'s own; equal counts mean `next` dropped none of them.
    return keys.length === Object.keys(previous).length ? previous : copyFields(previous, keys);
};

/**
 * Return `next` with every subtree that is deeply equal to the same place in `previous`
 * replaced by the `previous` reference, so a snapshot that moved one row keeps the identity
 * of the rest. Only plain objects and arrays are compared; anything else is taken as it is.
 * Id-bearing rows are matched by `_id`, so a row that changed position still keeps its identity.
 */
const shareStructure = (previous: unknown, next: unknown): unknown => {
    if (previous === next) {
        return previous;
    }

    if (Array.isArray(previous) && Array.isArray(next)) {
        return shareArray(previous, next);
    }

    if (isPlainRecord(previous) && isPlainRecord(next)) {
        return shareRecord(previous, next);
    }

    return next;
};

export default shareStructure;
