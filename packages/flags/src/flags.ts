import { LunoraError } from "@lunora/errors";
// Repo-root inlined helper (see packages/wire/src/stable-key.ts) — the canonical
// code-point-stable, recursively-sorted cache-key encoder, so the flags memo
// keys match the client/react/do dedup semantics.
import { stableStringify } from "@lunora/wire";
import type { Client, EvaluationContext, EvaluationDetails, FlagValue, JsonValue, Logger, Provider } from "@openfeature/server-sdk";
import { ErrorCode, OpenFeature } from "@openfeature/server-sdk";

import type { FlagSchema } from "../../../shared/flag-schema";
import { checkFlagSchema, isFlagDefault } from "../../../shared/flag-schema";
import type { FlagObjectOptions, FlagsDefinition, LunoraFlags } from "./types";

/**
 * OpenFeature domain the FIRST bound (definition, env) pair gets — the only
 * case a real app hits, since a Worker isolate has one `lunora/flags.ts` and
 * one `env`. Keeping the name stable means an external
 * `OpenFeature.getClient("lunora")` reader still sees the app's provider.
 * Additional pairs (a second definition, or a second env in tests) get
 * `lunora-2`, `lunora-3`, … — see {@link bindClient}.
 *
 * Which pair wins the unsuffixed name is therefore ALLOCATION-ORDER dependent:
 * if a test seam or a second env binds first, the app's own definition lands on
 * `lunora-2` and an external reader of `"lunora"` reads the wrong provider.
 * Nothing in this repo reads the domain by name, and "first *definition* wins"
 * would be just as order-dependent, so the order-dependence is documented
 * rather than papered over. Code that must address a specific client should be
 * handed the client, not look it up by domain.
 */
const DEFAULT_DOMAIN = "lunora";

/**
 * One binding per (definition, env) pair: the OpenFeature domain it owns and
 * the in-flight/settled client promise for it.
 */
interface Binding {
    client?: Promise<Client>;
    readonly domain: string;
}

/**
 * Per-isolate memo of bound OpenFeature clients, keyed on the
 * {@link FlagsDefinition} identity (a module singleton — the `lunora/flags.ts`
 * default export) then the Worker `env`, both stable for the isolate's
 * lifetime. `WeakMap`s so a torn-down definition/env is collectable and tests
 * using fresh objects never leak state into each other (mirrors
 * `@lunora/notify`'s runtime cache).
 *
 * Each pair also owns its own OpenFeature DOMAIN. That is what makes the
 * isolation real: OpenFeature's provider registry is global per domain, so
 * binding two definitions under one shared domain would leave the first
 * definition's cached client silently evaluating against the second's
 * provider. Per-pair domains mean a client always resolves through the
 * provider, logger, and hooks it was bound with.
 */
let clientCache = new WeakMap<FlagsDefinition, WeakMap<object, Binding>>();

/** Bindings allocated so far — numbers the suffixed domains (see {@link DEFAULT_DOMAIN}). */
let boundCount = 0;

/**
 * Stand-in identity for an `env` carrying no bindings.
 *
 * Generated workers build their env as `this.env ?? {}`, so a nullish `env`
 * yields a FRESH object on every context build. Keyed on that, each request
 * would miss the cache and bind a new `lunora-N` domain — and OpenFeature's
 * registry holds a STRONG reference to every provider it is given, so the
 * WeakMap being weak would not release them. Two envs with no bindings are
 * indistinguishable to any provider factory anyway, so they share one key.
 */
const EMPTY_ENV: Record<string, never> = {};

/** The identity an env is memoized under (see {@link EMPTY_ENV}). */
const envKeyFor = (env: object): object => (Object.keys(env).length === 0 ? EMPTY_ENV : env);

/**
 * Whether a value is thenable, so a rejection can be attached to it.
 *
 * Used on the return of a `void`-declared callback an app may nonetheless have
 * written `async`: the value is `unknown` at this point, and reading `.then` off
 * `null` would throw inside the very reporter that exists not to.
 * @param value The returned value.
 * @returns `true` when the value can be caught.
 */
const isThenable = (value: unknown): value is Promise<unknown> => typeof (value as { then?: unknown } | null)?.then === "function";

/**
 * Log a message through the definition's `logger`, falling back to `console.error`.
 *
 * `logger` is app-supplied, so `logger.error` can itself throw — and a call site
 * may be a `.catch()` on a floating promise, where a rethrow becomes an unhandled
 * rejection. Reporting must never change control flow, so a throwing logger is
 * contained here and falls through to the same `console.error` as no logger at
 * all, keeping the failure it was meant to report visible. `@lunora/client`'s
 * `reportPersistenceError` is the same shape for the same reason.
 */
const report = (logger: Logger | undefined, message: string): void => {
    if (logger) {
        try {
            // `Logger.error` is typed `void`, but nothing stops an implementation
            // being `async` — and an ignored rejected promise is an unhandled
            // rejection, which is the failure mode this whole function exists to
            // avoid. Swallow both halves: the synchronous throw via `catch`, and a
            // returned thenable via its own handler.
            // eslint-disable-next-line @typescript-eslint/no-confusing-void-expression -- `Logger` is `@openfeature/server-sdk`'s and declares `error` as `void`, which under-describes what an implementation may return; reading it is the whole defence
            const reported: unknown = logger.error(message);

            if (isThenable(reported)) {
                reported.catch(() => undefined);
            }

            return;
        } catch {
            /* fall through to the console error below */
        }
    }

    // eslint-disable-next-line no-console -- a misconfigured flag provider silently serving checked-in defaults fleet-wide is worth a Worker tail line
    console.error(message);
};

/**
 * Report a provider bind that failed — the ONE place this package is allowed to
 * be loud about the deployment rather than a single value.
 *
 * Every evaluation is contractually silent: `ctx.flags.*` never throws, and a
 * provider error resolves with the caller's `defaultValue`. That is right for an
 * evaluation and wrong for a bind, because a bind fails for exactly one reason —
 * the deployment is misconfigured (`flagshipProvider`'s missing `FLAGS` binding,
 * its `authToken` thunk resolving to nothing, a provider `initialize` that
 * throws) — and the resulting fleet-wide fallback to checked-in defaults is
 * invisible in every other signal. The error is reachable per-evaluation via
 * `ctx.flags.details.*().errorMessage`, but nothing reads that on the path a
 * kill-switch is written on.
 *
 * The definition's own `logger` is preferred (it is where the app already sends
 * OpenFeature diagnostics); `client.setLogger` cannot serve here — it runs only
 * after a bind SUCCEEDS.
 *
 * Fires once per failed bind attempt, and each request makes at most one bind
 * attempt (see {@link createFlags}), so a broken deployment logs on the order of
 * once per request rather than once per flag read.
 */
const reportBindFailure = (logger: Logger | undefined, error: unknown): void => {
    report(
        logger,
        `@lunora/flags: could not bind the OpenFeature provider — every flag read falls back to its caller-supplied default until this is fixed: ${
            error instanceof Error ? error.message : String(error)
        }`,
    );
};

/**
 * Structural, because the memo key serializes the default: a second call with an
 * equal but distinct default object gets the first call's resolution back.
 * Never throws — a value the comparison can't walk (a cycle) counts as "not the default".
 */
const isCallerDefault = (value: FlagValue, defaultValue: unknown): boolean => {
    try {
        return isFlagDefault(value, defaultValue);
    } catch {
        return false;
    }
};

/**
 * Check an object flag's provider value against the caller's schema.
 *
 * Runs per call, AFTER the memo lookup, so the memo holds only the raw provider
 * result and two calls on one key with different schemas never share a verdict.
 * Because it runs after the OpenFeature hooks, those hooks see the provider's
 * result — including a value this check then rejects.
 *
 * A resolution that hands back the caller's default passes through untouched:
 * the default is an OUTPUT value, so running it through a schema that
 * transforms would reject a perfectly good default. That is an error, or reason
 * `DEFAULT` with a value equal to the default (the env provider's answer for a
 * missing flag). Equal values under any other reason (`STATIC`,
 * `TARGETING_MATCH`, ...) are configured data and are checked: structural
 * equality alone would skip a transforming schema for a configured value that
 * happens to match the default. The residue is a provider's own `DEFAULT`
 * variant that equals the caller's default, which is indistinguishable here.
 * A mismatch fails closed with OpenFeature's TYPE_MISMATCH and is logged, since
 * a dashboard edit shipping the wrong shape is otherwise invisible.
 */
const validateObject = async (
    details: EvaluationDetails<FlagValue>,
    defaultValue: JsonValue,
    schema: FlagSchema<JsonValue>,
    logger: Logger | undefined,
): Promise<EvaluationDetails<JsonValue>> => {
    if (details.errorCode !== undefined || details.reason === "ERROR" || (details.reason === "DEFAULT" && isCallerDefault(details.value, defaultValue))) {
        return { ...details, value: defaultValue };
    }

    const verdict = await checkFlagSchema(schema, details.value);

    if (verdict.ok) {
        return { ...details, value: verdict.value };
    }

    report(logger, `@lunora/flags: flag "${details.flagKey}" does not match its schema, using the default: ${verdict.message}`);

    // The provider's variant and metadata describe the rejected value, not the default served, so
    // they are dropped, as on any other failure (see `failClosed` in `createFlags`).
    return {
        errorCode: ErrorCode.TYPE_MISMATCH,
        errorMessage: verdict.message,
        flagKey: details.flagKey,
        flagMetadata: {},
        reason: "ERROR",
        value: defaultValue,
    };
};

/**
 * Bind (or reuse) the OpenFeature client for one (definition, env) pair.
 * `provider` resolves the provider to bind — the definition's own factory,
 * unless a caller overrode it.
 *
 * The domain is allocated once per pair and SURVIVES a failed bind, so a
 * provider whose `initialize` throws retries on the same domain instead of
 * renaming it (which would strand an external reader on a dead domain). Only
 * the client promise is dropped on rejection, so the next request re-attempts.
 *
 * A rejected bind is REPORTED (see {@link reportBindFailure}). Evaluations
 * still fail closed to the caller's default — that is the OpenFeature contract
 * `ctx.flags` documents — but they must not do it silently: a deployment missing
 * its `flagship` binding, or whose `FLAGSHIP_TOKEN` is unset, otherwise boots
 * clean and serves every kill-switch and rollout at its checked-in default
 * across the whole fleet with nothing to notice.
 */
const bindClient = (definition: FlagsDefinition, rawEnv: object, provider: () => Provider): Promise<Client> => {
    const env = envKeyFor(rawEnv);

    let byEnv = clientCache.get(definition);

    if (byEnv === undefined) {
        byEnv = new WeakMap<object, Binding>();
        clientCache.set(definition, byEnv);
    }

    let binding = byEnv.get(env);

    if (binding === undefined) {
        boundCount += 1;
        binding = { domain: boundCount === 1 ? DEFAULT_DOMAIN : `${DEFAULT_DOMAIN}-${String(boundCount)}` };
        byEnv.set(env, binding);
    }

    if (binding.client !== undefined) {
        return binding.client;
    }

    const entry = binding;
    const { domain } = entry;
    const { hooks, logger } = definition;

    const pending = (async (): Promise<Client> => {
        await OpenFeature.setProviderAndWait(domain, provider());

        const client = OpenFeature.getClient(domain);

        if (logger) {
            client.setLogger(logger);
        }

        if (hooks && hooks.length > 0) {
            client.addHooks(...hooks);
        }

        return client;
    })();

    entry.client = pending;

    // Don't memoize a failed bind — let the next request re-attempt. Guarded on
    // identity so a reset-then-rebind is never clobbered by a stale rejection.
    // The chain is terminated: {@link reportBindFailure} is non-throwing, and
    // this `.catch` keeps even a hostile `error` (one whose `toString` throws)
    // from turning the report into an unhandled rejection.
    pending
        .catch((error: unknown) => {
            if (entry.client === pending) {
                entry.client = undefined;
            }

            reportBindFailure(logger, error);
        })
        .catch(() => undefined);

    return pending;
};

/**
 * Drops every memoized client binding and clears OpenFeature's provider
 * registry. Test-only — production code never needs to unbind (a definition and
 * env live as long as their isolate).
 */
const resetFlags = async (): Promise<void> => {
    clientCache = new WeakMap();
    boundCount = 0;

    await OpenFeature.clearProviders();
};

/**
 * Per-request extras for `createFlags`. Everything static — the provider
 * factory, `hooks`, `logger` — is read from the {@link FlagsDefinition} itself,
 * so this carries only what the definition cannot know: the test/config
 * provider override and the request's targeting key.
 */
interface CreateFlagsOptions {
    /**
     * Overrides the definition's provider (codegen's `config.flags` test seam).
     * Returning `undefined` falls back to `definition.provider(env)`.
     */
    provider?: () => Provider | undefined;

    /**
     * Default `targetingKey` for every evaluation (from `defineFlags({ identify })`).
     * May be a thunk — codegen passes one wrapping the user's `identify` — so a
     * throwing `identify` fails open to no `targetingKey` rather than escaping
     * ctx construction and taking down the whole request.
     */
    targetingKey?: (() => string | undefined) | string;
}

type FlagType = "boolean" | "number" | "object" | "string";

/**
 * Stable memo key over the evaluation's type, key, default, and context.
 *
 * The context portion is encoded with the repo's canonical `stableStringify`
 * (packages/wire/src/stable-key.ts) so object keys are sorted at *every* depth: two
 * logically identical contexts that differ only in (possibly nested) key order
 * — `{ org: { id, plan } }` vs `{ org: { plan, id } }` — collapse to one key, so
 * repeated reads of the same flag hit the provider once and stay internally
 * consistent. The common empty-context case short-circuits to a constant `{}`
 * suffix (equal to `stableStringify({})`) instead of recursing.
 *
 * `stableStringify` throws on a value it can't faithfully encode (a `bigint`, a
 * circular reference, or a non-plain object such as a `Date` — all of which
 * `EvaluationContext` structurally permits). Callers wrap this in try/catch and
 * fall back to an unmemoized evaluation, keeping the never-throws contract.
 */
const memoKey = (type: FlagType, flagKey: string, defaultValue: FlagValue, context: EvaluationContext): string => {
    const prefix = stableStringify([type, flagKey, defaultValue]);

    if (Object.keys(context).length === 0) {
        return `${prefix}:{}`;
    }

    return `${prefix}:${stableStringify(context)}`;
};

/** Dispatch one evaluation to the matching typed OpenFeature client method. */
const resolveDetails = (
    client: Client,
    type: FlagType,
    flagKey: string,
    defaultValue: FlagValue,
    context: EvaluationContext,
): Promise<EvaluationDetails<FlagValue>> => {
    switch (type) {
        case "boolean": {
            return client.getBooleanDetails(flagKey, defaultValue as boolean, context);
        }
        case "number": {
            return client.getNumberDetails(flagKey, defaultValue as number, context);
        }
        case "object": {
            return client.getObjectDetails(flagKey, defaultValue, context);
        }
        case "string": {
            return client.getStringDetails(flagKey, defaultValue as string, context);
        }
        default: {
            throw new LunoraError("INTERNAL", `createFlags: unknown flag type "${type as string}"`);
        }
    }
};

/**
 * Builds the `ctx.flags` facade for a single request. The provider, `hooks`,
 * and `logger` come from `definition`; the client bind is memoized per
 * (`definition`, `env`) pair — both stable object identities for the isolate's
 * lifetime — and each pair owns its own OpenFeature domain, so a pair always
 * evaluates against the provider it was configured with instead of whichever
 * bind happened first. The bind is additionally attempted at most ONCE per
 * request, so a broken deployment costs one `initialize` and one log line
 * rather than one per flag read. Evaluations resolve through the
 * OpenFeature client (the SDK applies hooks and never throws — provider errors
 * surface as the default value with an `errorCode`). The default `targetingKey`
 * is merged under any per-call context, and identical evaluations within the
 * request are memoized so repeated reads of the same flag are internally
 * consistent and hit the provider once.
 */
const createFlags = (definition: FlagsDefinition, env: Record<string, unknown>, options: CreateFlagsOptions = {}): LunoraFlags => {
    const { provider: providerOverride, targetingKey } = options;
    const provider = (): Provider => providerOverride?.() ?? definition.provider(env);

    // Resolve the default targetingKey once, on the first evaluation rather than
    // here: the thunk may read the caller, and building `ctx.flags` for a handler
    // that never reads a flag must not count as reading it. A user-supplied
    // `identify` thunk that throws must not propagate — fail open to no
    // targetingKey so a buggy `identify` degrades the flag read instead of
    // failing the whole request.
    let resolvedTargetingKey: string | undefined;
    let targetingKeyResolved = false;

    const resolveTargetingKey = (): string | undefined => {
        if (!targetingKeyResolved) {
            targetingKeyResolved = true;

            try {
                resolvedTargetingKey = typeof targetingKey === "function" ? targetingKey() : targetingKey;
            } catch {
                resolvedTargetingKey = undefined;
            }
        }

        return resolvedTargetingKey;
    };

    const memo = new Map<string, Promise<EvaluationDetails<FlagValue>>>();

    /**
     * The bind this request uses, attempted at most ONCE.
     *
     * {@link bindClient}'s own memo drops the client promise on rejection so the
     * next request re-attempts — which is right across requests and wrong within
     * one. When a handler reads flags one after another (`await` per key), the
     * first read's rejection clears that entry before the second read asks for
     * it, so with only that memo every distinct flag in the request
     * starts its own bind, hits the same broken config, and logs again. A
     * hundred-flag app turns one misconfiguration into a hundred provider
     * `initialize` attempts and a hundred log lines per request.
     *
     * Holding the (possibly rejected) promise for the life of the request
     * collapses that back to one attempt and one report, which is what
     * `reportBindFailure` documents. Retry scope is unchanged: `createFlags`
     * runs per request, so the next one binds afresh.
     */
    let requestBind: Promise<Client> | undefined;

    const bind = (): Promise<Client> => {
        requestBind ??= bindClient(definition, env, provider);

        return requestBind;
    };

    const evaluate = <T extends FlagValue>(type: FlagType, flagKey: string, defaultValue: T, context?: EvaluationContext): Promise<EvaluationDetails<T>> => {
        const defaultTargetingKey = resolveTargetingKey();
        const merged: EvaluationContext = defaultTargetingKey === undefined ? { ...context } : { targetingKey: defaultTargetingKey, ...context };

        // Fail closed to the default value. The OpenFeature client itself never
        // throws, but binding the provider can (a failed `initialize`).
        const failClosed = (error: unknown): EvaluationDetails<FlagValue> => {
            return {
                errorCode: ErrorCode.GENERAL,
                errorMessage: error instanceof Error ? error.message : String(error),
                flagKey,
                flagMetadata: {},
                reason: "ERROR",
                value: defaultValue,
            };
        };

        const run = (): Promise<EvaluationDetails<FlagValue>> =>
            bind()
                .then((client) => resolveDetails(client, type, flagKey, defaultValue, merged))
                .catch(failClosed);

        // Computing the memo key serializes the merged context. A context value
        // that can't be encoded — a circular reference, a `bigint`, a non-plain
        // object like a `Date` — makes `memoKey` throw *synchronously*, before any
        // async boundary. Contain it and evaluate without memoization so
        // `ctx.flags.*` upholds its documented never-throws contract.
        let key: string;

        try {
            key = memoKey(type, flagKey, defaultValue, merged);
        } catch {
            return run() as Promise<EvaluationDetails<T>>;
        }

        const cached = memo.get(key);

        if (cached) {
            return cached as Promise<EvaluationDetails<T>>;
        }

        const pending = run();

        memo.set(key, pending);

        return pending as Promise<EvaluationDetails<T>>;
    };

    const objectDetails = async (flagKey: string, defaultValue: FlagValue, context?: EvaluationContext, objectOptions?: FlagObjectOptions) => {
        const details = await evaluate("object", flagKey, defaultValue, context);

        return objectOptions ? validateObject(details, defaultValue, objectOptions.schema, definition.logger) : details;
    };

    return {
        boolean: (flagKey, defaultValue, context) => evaluate("boolean", flagKey, defaultValue, context).then((details) => details.value),
        details: {
            boolean: (flagKey, defaultValue, context) => evaluate("boolean", flagKey, defaultValue, context),
            number: (flagKey, defaultValue, context) => evaluate("number", flagKey, defaultValue, context),
            object: objectDetails,
            string: (flagKey, defaultValue, context) => evaluate("string", flagKey, defaultValue, context),
        },
        number: (flagKey, defaultValue, context) => evaluate("number", flagKey, defaultValue, context).then((details) => details.value),
        object: (flagKey: string, defaultValue: FlagValue, context?: EvaluationContext, objectOptions?: FlagObjectOptions) =>
            objectDetails(flagKey, defaultValue, context, objectOptions).then((details) => details.value),
        string: (flagKey, defaultValue, context) => evaluate("string", flagKey, defaultValue, context).then((details) => details.value),
    };
};

export { createFlags, resetFlags };
export type { CreateFlagsOptions };
