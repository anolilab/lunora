import { describe, test } from "vitest";

import { batched } from "../../../tools/bench-batch";
import { v } from "../src/v";

/*
 * Old-vs-new contrast for the parse hot-path optimizations:
 *
 * 1. v.object hoists Object.keys(shape) + toInternal() to construction time.
 * 2. object/array/record thread a single mutable path stack (push/pop) instead
 *    of spreading `[...context.path, segment]` per child.
 * 3. v.array builds its result with `push`. Both arms of the array pair push, so
 *    they differ only in iteration/path strategy; the "regression guard" arm is
 *    what benches the `Array.from({ length })` shape.
 *
 * Each `*-baseline` bench re-implements the pre-optimization parser inline over
 * the same fixtures so the relative win is demonstrable in one run. The
 * baselines call the real per-element validators (`v.string()` etc.) so only
 * the iteration/allocation strategy differs.
 *
 * READ THE OBJECT NUMBERS WITH CARE. `objectBaseline` reads each field with a
 * bare `input[key]`, while the real parser reads it through `Object.hasOwn` so a
 * declared field colliding with an `Object.prototype` member (`toString`,
 * `constructor`, …) reads as absent instead of inheriting the prototype's
 * function. That guard is a correctness fix, not overhead to remove, so the
 * object baseline is expected to stay marginally ahead — it is doing strictly
 * less work. Only a LARGE object-side gap indicates a real regression.
 *
 * Every bench runs its call {@link CALLS} times per sample (`tools/bench-batch.ts` says why).
 */

const CALLS = 1000;

type ParseContext = { path: (number | string)[] };

interface Internal {
    _parse: (value: unknown, context: ParseContext) => unknown;
    kind: string;
}

const asInternal = (validator: unknown): Internal => validator as Internal;

// ---- Fixtures (mirror validators.bench.ts) -------------------------------

const userShape = {
    active: v.boolean(),
    age: v.number(),
    email: v.string(),
    id: v.id("users"),
    name: v.string(),
};
const userObject = v.object(userShape);
const sampleUser = { active: true, age: 30, email: "a@b.c", id: "users:1", name: "alice" };

const stringElement = v.string();
const stringArray = v.array(stringElement);
const sampleStringArray = Array.from({ length: 32 }, (_, index) => `item-${String(index)}`);

const keyValidator = v.string();
const valueValidator = v.string();
const stringRecord = v.record(keyValidator, valueValidator);
const sampleRecord = Object.fromEntries(Array.from({ length: 16 }, (_, index) => [`key-${String(index)}`, `value-${String(index)}`]));

// ---- Baselines (pre-optimization shapes) ---------------------------------

const objectBaseline = (input: Record<string, unknown>): Record<string, unknown> => {
    const out: Record<string, unknown> = {};

    for (const key of Object.keys(userShape)) {
        const child = asInternal((userShape as Record<string, unknown>)[key]);
        const fieldValue = input[key];

        if (fieldValue === undefined && child.kind === "optional") {
            continue;
        }

        out[key] = child._parse(fieldValue, { path: [key] });
    }

    return out;
};

const arrayBaseline = (input: unknown[]): unknown[] => {
    const inner = asInternal(stringElement);
    const out: unknown[] = [];

    for (const [index, element] of input.entries()) {
        out.push(inner._parse(element, { path: [index] }));
    }

    return out;
};

/**
 * The REGRESSION this file exists to catch: preallocate with
 * `Array.from({ length })` and assign by index, the shape `v.array` used to have.
 *
 * `Array.from` over a bare length-only object has no V8 fast path — it walks the
 * array-like through the generic iteration protocol. Keeping it benched means a
 * future edit that reintroduces it shows up as a large, obvious gap instead of
 * quietly making every array parse several times slower again.
 *
 * Deliberately identical to the shipped parser in EVERY other respect — one
 * reused context with a push/pop path stack, `length` hoisted, indexed loop — so
 * the only variable against the `optimized` arm is how the result array is
 * built. Allocating a fresh `{ path: [index] }` per element here instead would
 * fold per-element path allocation into the reading and stop it isolating
 * `Array.from` at all.
 */
const arrayFromPreallocationRegression = (input: unknown[]): unknown[] => {
    const inner = asInternal(stringElement);
    const { length } = input;
    const out: unknown[] = Array.from({ length });
    const context: ParseContext = { path: [] };
    const { path } = context;

    for (let index = 0; index < length; index += 1) {
        path.push(index);
        out[index] = inner._parse(input[index], context);
        path.pop();
    }

    return out;
};

const recordBaseline = (input: Record<string, unknown>): Record<string, unknown> => {
    const keyInternal = asInternal(keyValidator);
    const valueInternal = asInternal(valueValidator);
    const out = Object.create(null) as Record<string, unknown>;

    for (const key of Object.keys(input)) {
        if (key === "__proto__" || key === "constructor" || key === "prototype") {
            continue;
        }

        const parsedKey = keyInternal._parse(key, { path: [key] });

        out[parsedKey as string] = valueInternal._parse(input[key], { path: [key] });
    }

    return out;
};

describe("v.object — 5 fields", () => {
    test(`baseline (Object.keys + toInternal + path spread per field) ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `baseline (Object.keys + toInternal + path spread per field) ×${String(CALLS)}`,
            batched(CALLS, () => {
                objectBaseline(sampleUser);
            }),
        ).run();
    });

    test(`optimized (hoisted entries + mutable path) ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `optimized (hoisted entries + mutable path) ×${String(CALLS)}`,
            batched(CALLS, () => {
                userObject.parse(sampleUser);
            }),
        ).run();
    });
});

describe("v.array(v.string()) — 32 items", () => {
    test(`baseline (entries() + push + path spread) ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `baseline (entries() + push + path spread) ×${String(CALLS)}`,
            batched(CALLS, () => {
                arrayBaseline(sampleStringArray);
            }),
        ).run();
    });

    test(`optimized (push onto empty literal + mutable path) ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `optimized (push onto empty literal + mutable path) ×${String(CALLS)}`,
            batched(CALLS, () => {
                stringArray.parse(sampleStringArray);
            }),
        ).run();
    });

    test(`regression guard (Array.from({ length }) preallocation) ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `regression guard (Array.from({ length }) preallocation) ×${String(CALLS)}`,
            batched(CALLS, () => {
                arrayFromPreallocationRegression(sampleStringArray);
            }),
        ).run();
    });
});

describe("v.record(v.string(), v.string()) — 16 entries", () => {
    test(`baseline (proto-key skip + double path spread) ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `baseline (proto-key skip + double path spread) ×${String(CALLS)}`,
            batched(CALLS, () => {
                recordBaseline(sampleRecord);
            }),
        ).run();
    });

    test(`optimized (single push/pop per entry) ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `optimized (single push/pop per entry) ×${String(CALLS)}`,
            batched(CALLS, () => {
                stringRecord.parse(sampleRecord);
            }),
        ).run();
    });
});
