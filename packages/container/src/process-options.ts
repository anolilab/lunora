/**
 * The option shape `exec` and `spawn` share (`args`, `cwd`, `env`, `timeoutMs`),
 * checked once so a call is judged the same wherever it is made: in the Worker
 * before anything is sent, and in the container before a process is started.
 * Node-safe, like `spawn.ts`, which imports it.
 */
import { isPlainObject } from "../../../shared/is-plain-object";

/**
 * Largest delay `setTimeout` honours. A bigger value is clamped to about 1ms, so
 * a "long" deadline would abort the call at once instead of never.
 */
const MAX_TIMEOUT_MS = 2_147_483_647;

/**
 * Whether `value` is an array holding only strings. By index, as `JSON.stringify`
 * reads it: `value.every` skips the holes of a sparse array (sent as `null`), and
 * iterating would follow a custom iterator instead of the entries that are sent.
 */
const isStringArray = (value: unknown): value is string[] =>
    Array.isArray(value) && Array.from({ length: value.length }, (_, index) => typeof value[index] === "string").every(Boolean);

/**
 * Whether `value` is a plain object of string values. `isPlainObject`, not an
 * `typeof === "object"` test: a `Map` or `Date` passes that one and
 * `JSON.stringify` sends it as `{}`.
 */
const isStringRecord = (value: unknown): value is Record<string, string> =>
    isPlainObject(value) && Object.values(value).every((item) => typeof item === "string");

/**
 * A value as an error message quotes it. `String` for numbers, so `NaN` and
 * `Infinity` read as themselves (`JSON.stringify` renders them as `null` and
 * throws on a bigint); an object is named by type rather than stringified.
 */
const describeValue = (value: unknown): string => {
    if (typeof value === "number" || typeof value === "bigint" || typeof value === "boolean") {
        return String(value);
    }

    return typeof value === "string" ? JSON.stringify(value) : typeof value;
};

/**
 * The process options read once each, with `args` copied by index and `env` by
 * own entry. Validate and send the copy: a getter or a `toJSON` on the caller's
 * value could otherwise hand the serializer something other than what was checked.
 */
const readProcessOptions = (options: {
    args?: unknown;
    cwd?: unknown;
    env?: unknown;
    timeoutMs?: unknown;
}): { args: unknown; cwd: unknown; env: unknown; timeoutMs: unknown } => {
    const { args, cwd, env, timeoutMs } = options;

    return {
        args: Array.isArray(args) ? Array.from({ length: args.length }, (_, index): unknown => args[index]) : args,
        cwd,
        env: isPlainObject(env) ? Object.fromEntries(Object.entries(env)) : env,
        timeoutMs,
    };
};

/**
 * The first rule the process options break, as a message naming the field, or
 * `undefined` when they are well formed. Takes `unknown` fields: the container
 * feeds it parsed JSON, and an unchecked `args: "ls"` would spread into
 * characters, an `env` number would reach the runtime as one, and a `NaN`
 * deadline fires immediately or never.
 */
const processOptionProblem = (options: { args?: unknown; cwd?: unknown; env?: unknown; timeoutMs?: unknown }): string | undefined => {
    const { args, cwd, env, timeoutMs } = options;

    if (args !== undefined && !isStringArray(args)) {
        return "`args` must be an array of strings";
    }

    if (cwd !== undefined && typeof cwd !== "string") {
        return "`cwd` must be a string";
    }

    if (env !== undefined && !isStringRecord(env)) {
        return "`env` must be an object of string values";
    }

    if (timeoutMs !== undefined && (typeof timeoutMs !== "number" || !Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > MAX_TIMEOUT_MS)) {
        return `\`timeoutMs\` must be a finite positive number of milliseconds no greater than ${String(MAX_TIMEOUT_MS)}, got ${describeValue(timeoutMs)}`;
    }

    return undefined;
};

export { describeValue, isStringArray, isStringRecord, processOptionProblem, readProcessOptions };
