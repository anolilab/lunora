import { afterEach, describe, expect, it, vi } from "vitest";

import type { FlagSchema } from "../../../shared/flag-subscription";
import { subscribeFlag } from "../../../shared/flag-subscription";

type Layout = { columns: number; wide: boolean };
type Validate = FlagSchema<Layout>["~standard"]["validate"];
type SchemaResult = Exclude<ReturnType<Validate>, PromiseLike<unknown>>;

const schemaOf = (validate: Validate): FlagSchema<Layout> => {
    return { "~standard": { validate } };
};

/** Accepts `{ columns: number }` and derives `wide`, so a passing value is visibly the schema's output. */
const layoutSchema = schemaOf((value) => {
    const { columns } = value as { columns?: unknown };

    return typeof columns === "number" ? { value: { columns, wide: columns > 2 } } : { issues: [{ message: "columns must be a number" }] };
});

const deferred = (): { promise: Promise<SchemaResult>; resolve: (result: SchemaResult) => void } => {
    let resolve!: (result: SchemaResult) => void;
    const promise = new Promise<SchemaResult>((_resolve) => {
        resolve = _resolve;
    });

    return { promise, resolve };
};

type FlagClient = Parameters<typeof subscribeFlag>[0];
type FlagValue = Parameters<Parameters<FlagClient["subscribe"]>[2]>[0];

const createClient = () => {
    const unsubscribe = vi.fn<() => void>();
    const subscribe = vi.fn<FlagClient["subscribe"]>(() => unsubscribe);

    return {
        client: { subscribe },
        emit: (value: FlagValue) => subscribe.mock.calls[0]?.[2](value),
        error: () => subscribe.mock.calls[0]?.[3].onError?.(),
        subscribe,
        unsubscribe,
    };
};

const fallback: Layout = { columns: 1, wide: false };

describe(subscribeFlag, () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("keeps the schema off the wire", () => {
        expect.hasAssertions();

        const fake = createClient();

        subscribeFlag(fake.client, { default: fallback, key: "layout", schema: layoutSchema }, () => {});

        expect(fake.subscribe.mock.calls[0]?.[1]).toStrictEqual({ default: fallback, key: "layout", type: "object" });
    });

    it("hands the caller the schema's output for a value that passes", () => {
        expect.hasAssertions();

        const fake = createClient();
        const set = vi.fn<(value: Layout) => void>();

        subscribeFlag(fake.client, { default: fallback, key: "layout", schema: layoutSchema }, set);
        fake.emit({ columns: 3 });

        expect(set).toHaveBeenLastCalledWith({ columns: 3, wide: true });
    });

    it("resolves the default and logs when a pushed value fails the schema", () => {
        expect.hasAssertions();

        const log = vi.spyOn(console, "error").mockImplementation(() => {});
        const fake = createClient();
        const set = vi.fn<(value: Layout) => void>();

        subscribeFlag(fake.client, { default: fallback, key: "layout", schema: layoutSchema }, set);
        fake.emit({ columns: 3 });
        fake.emit({ columns: "three" });

        expect(set).toHaveBeenLastCalledWith(fallback);
        expect(log).toHaveBeenCalledWith(expect.stringContaining('flag "layout" does not match its schema, using the default: columns must be a number'));
    });

    it("resolves the default when the schema throws", () => {
        expect.hasAssertions();

        vi.spyOn(console, "error").mockImplementation(() => {});

        const fake = createClient();
        const set = vi.fn<(value: Layout) => void>();
        const throwing = schemaOf(() => {
            throw new Error("schema exploded");
        });

        subscribeFlag(fake.client, { default: fallback, key: "layout", schema: throwing }, set);
        fake.emit({ columns: 3 });

        expect(set).toHaveBeenLastCalledWith(fallback);
    });

    it("resolves the default when the schema throws a value that cannot be turned into a string", () => {
        expect.hasAssertions();

        vi.spyOn(console, "error").mockImplementation(() => {});

        const fake = createClient();
        const set = vi.fn<(value: Layout) => void>();
        const throwing = schemaOf(() => {
            // `String()` of a null-prototype object throws, so describing it must not.
            throw Object.create(null) as Error;
        });

        subscribeFlag(fake.client, { default: fallback, key: "layout", schema: throwing }, set);

        expect(() => fake.emit({ columns: 3 })).not.toThrow();
        expect(set).toHaveBeenLastCalledWith(fallback);
    });

    it("runs the schema on a value equal to the default, so a transform still applies", () => {
        expect.hasAssertions();

        const fake = createClient();
        const set = vi.fn<(value: Layout) => void>();

        subscribeFlag(fake.client, { default: { columns: 3, wide: false }, key: "layout", schema: layoutSchema }, set);
        fake.emit({ columns: 3, wide: false });

        expect(set).toHaveBeenLastCalledWith({ columns: 3, wide: true });
    });

    it("resolves the default without a log line when the schema rejects a value equal to it", () => {
        expect.hasAssertions();

        // The wire cannot tell a configured value from a missing flag's default, and the default is an output.
        const log = vi.spyOn(console, "error").mockImplementation(() => {});
        const fake = createClient();
        const set = vi.fn<(value: Layout) => void>();
        const rejecting = schemaOf(() => {
            return { issues: [{ message: "the default is an output, not an input" }] };
        });

        subscribeFlag(fake.client, { default: fallback, key: "layout", schema: rejecting }, set);
        fake.emit({ columns: 1, wide: false });

        expect(set).toHaveBeenLastCalledWith(fallback);
        expect(log).not.toHaveBeenCalled();
    });

    it("treats a default with an undefined field as equal to its decoded form", () => {
        expect.hasAssertions();

        // JSON drops `undefined` fields, so the wire never carries one; `ctx.flags.object` already agrees.
        const log = vi.spyOn(console, "error").mockImplementation(() => {});
        const fake = createClient();
        const set = vi.fn<(value: Layout) => void>();
        const rejecting = schemaOf(() => {
            return { issues: [{ message: "the default is an output, not an input" }] };
        });
        const withHole = { columns: 1, note: undefined, wide: false } as Layout;

        subscribeFlag(fake.client, { default: withHole, key: "layout", schema: rejecting }, set);
        fake.emit({ columns: 1, wide: false });

        expect(set).toHaveBeenLastCalledWith(withHole);
        expect(log).not.toHaveBeenCalled();
    });

    it("compares only a default's own fields, not ones a decoded value inherits", () => {
        expect.hasAssertions();

        const log = vi.spyOn(console, "error").mockImplementation(() => {});
        const fake = createClient();
        const set = vi.fn<(value: Layout) => void>();
        const rejecting = schemaOf(() => {
            return { issues: [{ message: "the default is an output, not an input" }] };
        });
        // Decoded `{}` inherits `toString`; the default's own `toString` is absent once serialized.
        const shadowing = { toString: undefined } as unknown as Layout;

        subscribeFlag(fake.client, { default: shadowing, key: "layout", schema: rejecting }, set);
        fake.emit({});

        expect(set).toHaveBeenLastCalledWith(shadowing);
        expect(log).not.toHaveBeenCalled();
    });

    it.each([
        ["undefined", undefined],
        ["null", null],
        ["a string", "ok"],
        ["an object with neither issues nor value", {}],
    ])("resolves the default, never throws, when an async schema resolves %s", async (_label, result) => {
        expect.hasAssertions();

        vi.spyOn(console, "error").mockImplementation(() => {});

        const fake = createClient();
        const set = vi.fn<(value: Layout) => void>();
        const pending = Promise.resolve(result as never);

        subscribeFlag(fake.client, { default: fallback, key: "layout", schema: schemaOf(() => pending) }, set);
        fake.emit({ columns: 3 });

        await pending;
        await Promise.resolve();

        expect(set).toHaveBeenLastCalledWith(fallback);
    });

    it("does not take a different non-plain object for the default", () => {
        expect.hasAssertions();

        const validate = vi.fn<(value: unknown) => SchemaResult>(() => {
            return { issues: [{ message: "rejected" }] };
        });
        const fake = createClient();
        const set = vi.fn<(value: Layout) => void>();
        const dated = { at: new Date(0) } as unknown as Layout;

        vi.spyOn(console, "error").mockImplementation(() => {});
        subscribeFlag(fake.client, { default: dated, key: "layout", schema: schemaOf(validate) }, set);
        fake.emit({ at: new Date(5) });

        expect(validate).toHaveBeenCalledTimes(1);
    });

    it("drops an async verdict that a newer push overtook", async () => {
        expect.hasAssertions();

        const pending = [deferred(), deferred()];
        const queue = [...pending];
        const fake = createClient();
        const set = vi.fn<(value: Layout) => void>();

        subscribeFlag(fake.client, { default: fallback, key: "layout", schema: schemaOf(() => queue.shift()!.promise) }, set);
        fake.emit({ columns: 2 });
        fake.emit({ columns: 4 });

        pending[1]!.resolve({ value: { columns: 4, wide: true } });
        await pending[1]!.promise;
        pending[0]!.resolve({ value: { columns: 2, wide: false } });
        await pending[0]!.promise;

        expect(set.mock.calls).toStrictEqual([[{ columns: 4, wide: true }]]);
    });

    it("resolves the default when an async schema rejects", async () => {
        expect.hasAssertions();

        vi.spyOn(console, "error").mockImplementation(() => {});

        const fake = createClient();
        const set = vi.fn<(value: Layout) => void>();
        const rejection = Promise.reject(new Error("schema offline"));

        subscribeFlag(fake.client, { default: fallback, key: "layout", schema: schemaOf(() => rejection) }, set);
        fake.emit({ columns: 3 });

        await rejection.catch(() => {});

        expect(set).toHaveBeenLastCalledWith(fallback);
    });

    it("resolves the default when an async schema rejects with a value that cannot be turned into a string", async () => {
        expect.hasAssertions();

        vi.spyOn(console, "error").mockImplementation(() => {});

        const fake = createClient();
        const set = vi.fn<(value: Layout) => void>();
        const rejection = Promise.reject(Object.create(null) as Error);

        subscribeFlag(fake.client, { default: fallback, key: "layout", schema: schemaOf(() => rejection) }, set);
        fake.emit({ columns: 3 });

        await rejection.catch(() => {});
        await Promise.resolve();

        expect(set).toHaveBeenLastCalledWith(fallback);
    });

    it("writes nothing once unsubscribed, nor after a provider error, when an async verdict lands late", async () => {
        expect.hasAssertions();

        const afterUnsubscribe = deferred();
        const afterError = deferred();
        const first = createClient();
        const second = createClient();
        const setFirst = vi.fn<(value: Layout) => void>();
        const setSecond = vi.fn<(value: Layout) => void>();

        const unsubscribe = subscribeFlag(first.client, { default: fallback, key: "layout", schema: schemaOf(() => afterUnsubscribe.promise) }, setFirst);

        first.emit({ columns: 3 });
        unsubscribe();
        afterUnsubscribe.resolve({ value: { columns: 3, wide: true } });
        await afterUnsubscribe.promise;

        subscribeFlag(second.client, { default: fallback, key: "layout", schema: schemaOf(() => afterError.promise) }, setSecond);
        second.emit({ columns: 3 });
        second.error();
        afterError.resolve({ value: { columns: 3, wide: true } });
        await afterError.promise;

        expect(first.unsubscribe).toHaveBeenCalledTimes(1);
        expect(setFirst).not.toHaveBeenCalled();
        expect(setSecond.mock.calls).toStrictEqual([[fallback]]);
    });
});
