import type { EvaluationContext, EvaluationDetails, Hook, JsonValue, Logger, Provider } from "@openfeature/server-sdk";
import type { StandardSchemaV1 } from "@standard-schema/spec";

/**
 * Options for the object readers' opt-in schema check. A distinct 4th argument
 * (rather than something sniffed out of `context`) because `EvaluationContext`
 * is an open record: any key a schema object could carry is also a legal
 * targeting attribute.
 */
export interface FlagObjectOptions<S extends StandardSchemaV1<unknown, JsonValue> = StandardSchemaV1<unknown, JsonValue>> {
    /**
     * Standard Schema (Zod, Valibot, ArkType, `@lunora/values`, …) the provider's
     * value must satisfy. On success the caller receives the schema's OUTPUT (so
     * defaults and transforms apply); on failure the caller's `defaultValue` is
     * returned. A default the provider hands back for a missing flag is never validated,
     * so it must already be an output. The check runs after OpenFeature hooks, so a hook
     * that records exposures still sees the provider's value, including a rejected one.
     */
    schema: S;
}

/** `ctx.flags.object` — plain, or checked against a schema when `options.schema` is given. */
export interface FlagObjectReader {
    <T extends JsonValue>(flagKey: string, defaultValue: T, context?: EvaluationContext): Promise<T>;
    <S extends StandardSchemaV1<unknown, JsonValue>>(
        flagKey: string,
        defaultValue: StandardSchemaV1.InferOutput<S>,
        context: EvaluationContext | undefined,
        options: FlagObjectOptions<S>,
    ): Promise<StandardSchemaV1.InferOutput<S>>;
}

/** `ctx.flags.details.object` — see {@link FlagObjectReader}. */
export interface FlagObjectDetailsReader {
    <T extends JsonValue>(flagKey: string, defaultValue: T, context?: EvaluationContext): Promise<EvaluationDetails<T>>;
    <S extends StandardSchemaV1<unknown, JsonValue>>(
        flagKey: string,
        defaultValue: StandardSchemaV1.InferOutput<S>,
        context: EvaluationContext | undefined,
        options: FlagObjectOptions<S>,
    ): Promise<EvaluationDetails<StandardSchemaV1.InferOutput<S>>>;
}

/**
 * The flag-evaluation surface spliced onto every Lunora `ctx` as `ctx.flags`
 * (query / mutation / action) by codegen when an app wires `@lunora/flags`.
 *
 * Every method resolves through the configured OpenFeature provider and **never
 * throws** — on a missing flag, type mismatch, provider error, or
 * misconfiguration it resolves with the supplied `defaultValue`. Use the
 * `details.*` variants when you need the full {@link EvaluationDetails} (reason,
 * variant, `errorCode`, `errorMessage`) alongside the value.
 *
 * The optional per-call `context` is merged on top of the default targeting
 * context (the `targetingKey` derived from `defineFlags({ identify })`), so a
 * call can add or override targeting attributes for that single evaluation.
 */
export interface LunoraFlags {
    /** Resolve a boolean flag (feature on/off). */
    boolean: (flagKey: string, defaultValue: boolean, context?: EvaluationContext) => Promise<boolean>;
    /** Full {@link EvaluationDetails} variants — value plus reason / variant / error metadata. */
    details: {
        boolean: (flagKey: string, defaultValue: boolean, context?: EvaluationContext) => Promise<EvaluationDetails<boolean>>;
        number: (flagKey: string, defaultValue: number, context?: EvaluationContext) => Promise<EvaluationDetails<number>>;
        object: FlagObjectDetailsReader;
        string: (flagKey: string, defaultValue: string, context?: EvaluationContext) => Promise<EvaluationDetails<string>>;
    };
    /** Resolve a number flag (rate limits, thresholds, percentages). */
    number: (flagKey: string, defaultValue: number, context?: EvaluationContext) => Promise<number>;

    /**
     * Resolve an object/JSON flag (complex configuration). Pass `{ schema }` as the
     * 4th argument to validate what the provider returned; a value that fails
     * resolves with `defaultValue` (and is logged) instead of reaching the caller
     * mis-shaped.
     */
    object: FlagObjectReader;
    /** Resolve a string flag (A/B variants, copy experiments). */
    string: (flagKey: string, defaultValue: string, context?: EvaluationContext) => Promise<string>;
}

/**
 * The resolved request auth handed to {@link FlagsConfig.identify} so an app can
 * derive the default OpenFeature `targetingKey` (usually the authenticated user
 * id). This mirrors the `auth` shape the runtime already threads into other ctx
 * helpers, so `identify` never needs the full ctx.
 */
export interface FlagsAuth {
    /** The verified identity claims for the request, or `null` when anonymous. */
    identity: Record<string, unknown> | null;
    /** The authenticated user id for the request, or `null` when anonymous. */
    userId: string | null;
}

/**
 * Builds the OpenFeature {@link Provider} for the request from the Worker `env`.
 *
 * Receiving `env` (rather than a constructed provider) is what lets the Flagship
 * binding provider read `env.FLAGS` at request time — matching the existing
 * `config.ai?.(env)` thunk pattern. Construction is memoized per DO isolate, so
 * this factory is invoked once per isolate, not once per request.
 */
export type FlagsProviderFactory = (env: Record<string, unknown>) => Provider;

/** Options accepted by `defineFlags`. */
export interface FlagsConfig {
    /**
     * The flag keys the client adapters (`useFlag`, `createFlag`, `flag`, …) may
     * read over the reactive `__lunora_flags__:` channel. That channel is public:
     * any socket, signed in or not, can subscribe to any key listed here and
     * receive its value under the socket's own identity. A key not listed is
     * never served there, however the server reads it, so leave server-only and
     * unreleased flags out. Absent or empty, no flag reaches a client.
     */
    clientKeys?: ReadonlyArray<string>;

    /**
     * OpenFeature hooks run on every evaluation (logging, telemetry, …). Applied
     * to the Lunora flags client when the provider is bound.
     */
    hooks?: Hook[];

    /**
     * Derives the default OpenFeature `targetingKey` from the request auth. Most
     * apps return the user id: `identify: (auth) => auth.userId ?? undefined`.
     * A per-call `context.targetingKey` still overrides this.
     */
    identify?: (auth: FlagsAuth) => string | undefined;
    /** Logger for the OpenFeature client (provider + SDK diagnostics). */
    logger?: Logger;

    /**
     * The OpenFeature provider factory. Use `flagshipProvider(...)` from
     * `@lunora/flags/providers/flagship`, or return any OpenFeature provider:
     * `provider: (env) => new LaunchDarklyProvider(env.LD_KEY)`.
     */
    provider: FlagsProviderFactory;
}

/**
 * A branded {@link FlagsConfig} produced by `defineFlags`. This is the
 * default export of `lunora/flags.ts`; codegen imports it into the generated
 * worker and wires `ctx.flags` from its `provider` / `identify`.
 */
export interface FlagsDefinition extends FlagsConfig {
    /** Runtime brand used by `isFlagsDefinition` and codegen discovery. */
    readonly isLunoraFlags: true;
}
