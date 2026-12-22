import { decodeWire, WIRE_TAG as WIRE_TAG_BINDING } from "@lunora/wire";

import { isPlainObject as isPlainObjectBinding } from "../../../shared/is-plain-object";
import { ID_FIELD as ID_FIELD_BINDING } from "../../../shared/page-result";

// Local copies, read once. A bundle reads these bindings directly, but Vite's module runner, which the
// benchmarks run on, turns every read of an imported binding into a getter call, and these are read per row.
const isPlainObject = isPlainObjectBinding;
const ID_FIELD = ID_FIELD_BINDING;
const WIRE_TAG = WIRE_TAG_BINDING;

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

const decodeArray = (previous: ReadonlyArray<unknown>, wire: unknown[], depth: number): ReadonlyArray<unknown> => {
    let identical = previous.length === wire.length;
    // Built on the first row that is not where it was, so an in-place update never pays for it.
    let previousById: Map<string, unknown> | undefined;

    for (let index = 0; index < wire.length; index += 1) {
        const candidate = wire[index];

        // A wire leaf is already its value, so it costs one compare and no call.
        if (typeof candidate !== "object" || candidate === null) {
            identical &&= candidate === previous[index];
            continue;
        }

        let counterpart = previous[index];
        const candidateId = idOf(candidate);

        if (candidateId !== undefined && idOf(counterpart) !== candidateId) {
            previousById ??= indexById(previous);
            counterpart = previousById.get(candidateId);
        }

        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion with decodeShared
        const shared = decodeShared(counterpart, candidate, depth + 1);

        if (shared !== candidate) {
            // eslint-disable-next-line no-param-reassign -- `wire` is the caller's freshly parsed tree, see decodeShared
            wire[index] = shared;
        }

        identical &&= shared === previous[index];
    }

    return identical ? previous : wire;
};

const decodeRecord = (previous: Record<string, unknown>, wire: Record<string, unknown>, depth: number): Record<string, unknown> => {
    const keys = Object.keys(wire);
    const previousKeys = Object.keys(previous);
    let identical = keys.length === previousKeys.length;

    // Bumped first, so every `continue` below still counts the key.
    let position = -1;

    for (const key of keys) {
        position += 1;

        const value = wire[key];
        let before: unknown;

        if (previousKeys[position] === key) {
            before = previous[key];
        } else {
            // A key that moved counts as a change: the order of a record's keys can carry meaning.
            identical = false;
            // `in` would also find `constructor` or `__proto__` on the prototype and share against it.
            before = Object.hasOwn(previous, key) ? previous[key] : undefined;
        }

        if (typeof value !== "object" || value === null) {
            identical &&= value === before;
            continue;
        }

        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion with decodeShared
        const shared = decodeShared(before, value, depth + 1);

        if (shared !== value) {
            // `key` is an own data property of `wire`, so even `__proto__` is written as a field, never as the prototype.
            // eslint-disable-next-line no-param-reassign -- `wire` is the caller's freshly parsed tree, see decodeShared
            wire[key] = shared;
        }

        identical &&= shared === before;
    }

    return identical ? previous : wire;
};

/**
 * `decodeWire(wire)`, with every subtree that decodes deeply equal to the same place in `previous`
 * replaced by the `previous` reference, so a snapshot that moved one row keeps the identity of the
 * rest, and a snapshot equal to `previous` returns `previous` itself. Only plain objects and arrays
 * are compared; a tagged leaf (a `Date`, a `Map`, bytes) always comes back newly decoded, and so
 * does an array whose first element is the wire tag. Id-bearing rows are matched by `_id`, so a row
 * that changed position still keeps its identity.
 *
 * The walk reads `wire` and `previous` side by side and decodes only what differs, so an unchanged
 * row is compared once and never copied. It descends only where `previous` has the same shape, so it
 * is never deeper than a tree the client already holds; everything past that goes through
 * `decodeWire` at its depth, so a malformed tag throws what `decodeWire` throws, and so does a tree
 * nested past the cap below where it stops matching. A leaf at the same place as one `previous`
 * already holds is compared, not decoded, so it is held to the depth `previous` reached.
 *
 * `wire` is rewritten in place, so it must be a tree the caller owns outright, as a frame fresh out
 * of `JSON.parse` or `encodeWire` is.
 */
const decodeShared = (previous: unknown, wire: unknown, depth = 0): unknown => {
    if (typeof wire !== "object" || wire === null) {
        return decodeWire(wire, depth);
    }

    if (Array.isArray(wire)) {
        return wire[0] === WIRE_TAG || !Array.isArray(previous) ? decodeWire(wire, depth) : decodeArray(previous, wire, depth);
    }

    return isPlainObject(previous) ? decodeRecord(previous, wire as Record<string, unknown>, depth) : decodeWire(wire, depth);
};

export default decodeShared;
