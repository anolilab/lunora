import { parseValidatorMap, sensitiveArgumentNames } from "@lunora/values";

import type { ArgsValidator, InferArgs } from "./types";

/** Pins the `args` label on the shared field parser; throws `ValidationError` naming the offending field. */
const validateArgs = <A extends ArgsValidator>(validators: A, args: Record<string, unknown>): InferArgs<A> =>
    parseValidatorMap(validators, args, "args") as InferArgs<A>;

/**
 * The ctx key a shard hands its dispatch's sensitive scope under. A validator may
 * transform a marked value (trim, decode, parse), and the scope the shard opens
 * from the raw args never sees the result, so the parsed value is handed back
 * through this key. A symbol keeps it off the handler's typed ctx. The codegen
 * emitter writes the same `Symbol.for` key literally into the generated ctx.
 */
const ADMIT_SENSITIVE_ARGS = Symbol.for("lunora.admitSensitiveArgs");

/**
 * Admit the parsed values of a function's marked arguments into the dispatch that
 * runs it. Called right after {@link validateArgs}, before middleware or the handler
 * can log anything. A no-op when no argument is marked or the ctx is not a shard's.
 */
const admitSensitiveArgs = (context: unknown, validators: Readonly<Record<string, unknown>>, parsed: Record<string, unknown>): void => {
    const names = sensitiveArgumentNames(validators);

    if (names.size === 0 || typeof context !== "object" || context === null) {
        return;
    }

    const admit = (context as Record<symbol, unknown>)[ADMIT_SENSITIVE_ARGS];

    if (typeof admit === "function") {
        (admit as (args: Record<string, unknown>, names: ReadonlySet<string>) => void)(parsed, names);
    }
};

export { admitSensitiveArgs, validateArgs };
