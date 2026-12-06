/**
 * The one schema check for object flags, shared by `ctx.flags.object`
 * (`@lunora/flags`) and the client adapters' single-flag readers, via
 * `shared/flag-subscription.ts`. Two copies would drift on what counts as "the
 * caller's default" or on how a throwing schema is reported, and the server and
 * the client must agree on both.
 *
 * Bundler-inlined, so it stays zero-dependency: the Standard Schema v1 shape is
 * mirrored structurally rather than imported from `@standard-schema/spec`.
 */

/** The value kinds a flag resolves to — OpenFeature's boolean / number / string / structured (JSON) flags. */
type FlagValue = boolean | number | string | { [key: string]: unknown } | unknown[] | null;

/** The result half of a Standard Schema v1 `validate`. */
type FlagSchemaResult<Output> = { readonly issues: ReadonlyArray<{ readonly message: string }> } | { readonly issues?: undefined; readonly value: Output };

/** Structural mirror of a Standard Schema v1, the shape Zod, Valibot, ArkType and `@lunora/values` implement. */
interface FlagSchema<Output = unknown> {
    readonly "~standard": {
        readonly types?: { readonly input: unknown; readonly output: Output } | undefined;
        readonly validate: (value: unknown) => FlagSchemaResult<Output> | PromiseLike<FlagSchemaResult<Output>>;
    };
}

type FlagSchemaVerdict<Output> = { message: string; ok: false } | { ok: true; value: Output };

const toVerdict = <Output extends FlagValue>(result: FlagSchemaResult<Output>): FlagSchemaVerdict<Output> => {
    // `validate` is third-party code, so what it resolves to is not trusted to have the declared
    // shape: an async one in particular is only checked by the compiler, never at runtime.
    // A flag never resolves to `undefined`, so a `{ value: undefined }` result is malformed too: passed on, it would
    // reach the caller in place of their default.
    if (typeof result !== "object" || result === null || (result.issues === undefined && result.value === undefined)) {
        return { message: "the schema returned something that is not a Standard Schema result", ok: false };
    }

    return result.issues === undefined ? { ok: true, value: result.value } : { message: result.issues.map((issue) => issue.message).join("; "), ok: false };
};

const toFailure = (error: unknown): FlagSchemaVerdict<never> => {
    // A schema can throw anything, including a null-prototype object that `String()` throws on.
    try {
        return { message: error instanceof Error ? error.message : String(error), ok: false };
    } catch {
        return { message: "the schema threw a value that cannot be described", ok: false };
    }
};

// `toVerdict` can still throw on a malformed result (`issues` that is not an array, say).
const toSafeVerdict = <Output extends FlagValue>(result: FlagSchemaResult<Output>): FlagSchemaVerdict<Output> => {
    try {
        return toVerdict(result);
    } catch (error) {
        return toFailure(error);
    }
};

/**
 * Run `schema` over `value`. A schema that throws or rejects is a failed verdict,
 * never an exception: a flag read has no error channel.
 *
 * The verdict is returned synchronously when the schema's `validate` is
 * synchronous, so a client reader can write a valid value back in the same tick
 * it arrived; callers that can wait simply `await` it.
 */
const checkFlagSchema = <Output extends FlagValue>(
    schema: FlagSchema<Output>,
    value: unknown,
): FlagSchemaVerdict<Output> | PromiseLike<FlagSchemaVerdict<Output>> => {
    try {
        const result = schema["~standard"].validate(value);

        return "then" in result ? result.then(toSafeVerdict, toFailure) : toSafeVerdict(result);
    } catch (error) {
        return toFailure(error);
    }
};

const isRecord = (value: unknown): value is Record<string, unknown> => {
    if (typeof value !== "object" || value === null) {
        return false;
    }

    const proto = Object.getPrototypeOf(value) as object | null;

    return proto === null || proto === Object.prototype;
};

/**
 * Whether `value` is the caller's `fallback`, by JSON structure: a pushed or
 * provider value is decoded and is never the default object by identity. An
 * object field set to `undefined` counts as absent, as it does once serialized.
 * Anything that is not a plain object or an array (a `Date`, a `Map`) is equal
 * only by identity, so two different ones never pass for the same default.
 */
const isFlagDefault = (value: unknown, fallback: unknown): boolean => {
    if (Object.is(value, fallback)) {
        return true;
    }

    if (Array.isArray(value) && Array.isArray(fallback)) {
        return value.length === fallback.length && value.every((item, index) => isFlagDefault(item, fallback[index]));
    }

    if (!isRecord(value) || !isRecord(fallback)) {
        return false;
    }

    const keys = new Set([...Object.keys(value), ...Object.keys(fallback)]);

    // Own fields only: a decoded `{}` inherits `toString`, which JSON never carries.
    const own = (record: Record<string, unknown>, key: string): unknown => (Object.hasOwn(record, key) ? record[key] : undefined);

    return [...keys].every((key) => isFlagDefault(own(value, key), own(fallback, key)));
};

export type { FlagSchema, FlagSchemaResult, FlagSchemaVerdict, FlagValue };
export { checkFlagSchema, isFlagDefault };
