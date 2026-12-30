import { compareCodeUnits } from "../../../../shared/compare-code-units";
import type { BespokeShardKey, CapabilityDescriptor, CapabilityKey, ShardBindingFacet, ShardEnvBinding } from "../capabilities";
import { CAPABILITIES } from "../capabilities";
import type { EnvIR } from "../ir";
import renderJsonData from "../json-data";

/**
 * Reverse cross-backend relations: a `.global()` (D1) parent loading a
 * shard-local child whose rows span every shard. The Query Coordinator fans
 * `__lunora_relation__:read`/`:count` out to each shard; the emitted override
 * builds the schema-aware ctx-db and delegates to the canonical `@lunora/do`
 * `serveRelationFanout` helper (which owns the guards + read/count dispatch and
 * returns a BARE value for the `concat`/`sum` merge). Both the `@lunora/do`
 * import fragment and the override are emitted only when the project has
 * `.global()` tables — a reverse relation needs a global parent; otherwise the
 * base hook's throw is unreachable. Extracted out of `emitShard` so its two
 * branches don't count against that (already large) function's complexity.
 */
const emitRelationFanout = (hasGlobalTables: boolean): { importFragment: string; override: string } => {
    if (!hasGlobalTables) {
        return { importFragment: "", override: "" };
    }

    return {
        importFragment: "serveRelationFanout, ",
        override: `
        protected override async runRelationFanoutRead(functionPath: string, args: Record<string, unknown>): Promise<unknown> {
            this.ensureServable();

            const { db } = this.buildCtx({ functionPath }) as { db: DatabaseWriterLike };

            return serveRelationFanout(schema as unknown as SchemaLike, db, functionPath, args);
        }
`,
    };
};

/**
 * Render a module-level throwing stub for the generated shard: a `const`
 * (`declaration` is its head, e.g. `"kvStub: Kv"`) whose every method throws an
 * `Error` carrying `message` — plain text, rendered with `JSON.stringify`, so
 * write it unescaped. Methods are `async` unless listed in `sync` (`true`: all
 * of them); `cast` appends an `as unknown as …` tail after the closing brace.
 */
const renderThrowingStub = (
    declaration: string,
    message: string,
    methods: ReadonlyArray<string>,
    { cast = "", getters = [], sync = [] }: { cast?: string; getters?: ReadonlyArray<string>; sync?: ReadonlyArray<string> | true } = {},
): string => {
    const missing = `throw new Error(${JSON.stringify(message)});`;
    // A property the real helper exposes as data (not a method) is a throwing getter, so reading it reports the missing
    // configuration rather than handing back `undefined` for the caller's next member access to crash on.
    const members = [
        ...methods.map(
            (method) => [method, `    ${method}: ${sync === true || sync.includes(method) ? "" : "async "}() => {\n        ${missing}\n    },`] as const,
        ),
        ...getters.map((getter) => [getter, `    get ${getter}(): never {\n        ${missing}\n    },`] as const),
    ]
        .toSorted(([a], [b]) => compareCodeUnits(a, b))
        .map(([, member]) => member)
        .join("\n");

    return `\nconst ${declaration} = {\n${members}\n}${cast};\n`;
};

/** What one capability row contributes to the generated ShardDO, before it is placed by tier. */
interface CapabilityShardFragments {
    /** Lines built inside `buildCtx` (resolve the binding, construct the helper, else fall to the stub). */
    build: string;
    /** Optional `ShardDOConfig` field declaration (the config thunk override). */
    configField: string;
    /** `import` lines added to the generated ShardDO module. */
    importLines: ReadonlyArray<string>;
    /** Module-level throwing stub the build falls back to when no binding/thunk resolves. */
    stub: string;
}

/** A declaration-gated helper's fragments: a capability's, plus the property it weaves into the `ctx` object literal itself (e.g. `\n                flags,`). */
type HelperFragments = CapabilityShardFragments & { contextField: string };

const EMPTY_HELPER_FRAGMENTS: HelperFragments = { build: "", configField: "", contextField: "", importLines: [], stub: "" };

/**
 * The shard registry wiring, for a schema with `.shardBy()` tables: the
 * `ShardDOConfig.shardRegistry` field, the `SHARDED_TABLES` constant and the
 * `shardRegistry()` override through which the shard reports each `.shardBy()`
 * table it writes. That is how the worker's cross-shard fan-outs learn which
 * shards exist. All empty without `.shardBy()` tables.
 */
const emitShardRegistryFragments = (shardedTableNames: ReadonlySet<string>): { configField: string; constant: string; override: string } => {
    if (shardedTableNames.size === 0) {
        return { configField: "", constant: "", override: "" };
    }

    return {
        configField: `
    /** The \`ShardRegistryDO\` namespace (typically \`env.SHARD_REGISTRY\`). This shard registers its key for each \`.shardBy()\` table it writes, so cross-shard export, sync and migrations reach it. */
    shardRegistry?: (env: Record<string, unknown>) => unknown;`,
        constant: `
/** The \`.shardBy()\` tables this shard registers with the shard registry when it writes them. */
const SHARDED_TABLES: ReadonlySet<string> = new Set([${[...shardedTableNames].map((name) => JSON.stringify(name)).join(", ")}]);
`,
        override: `
        protected override shardRegistry(): undefined | { namespace: unknown; shardedTables: ReadonlySet<string> } {
            const namespace = config.shardRegistry?.((this.env ?? {}) as Record<string, unknown>);

            return namespace === undefined ? undefined : { namespace, shardedTables: SHARDED_TABLES };
        }
`,
    };
};

/**
 * `ctx.flags` (OpenFeature feature flags) fragments. A flag read is an external
 * lookup like `ctx.kv` — sanctioned in deterministic read paths and memoized per
 * request — so this rides EVERY ctx. Unlike the `env`-binding helpers, the
 * provider comes from the project's own `lunora/flags.ts` (`defineFlags(...)`),
 * imported as `flagsConfig`; a `config.flags` thunk override (tests) wins over
 * it. The default `targetingKey` is derived from `flagsConfig.identify(auth)`
 * over the request's verified identity. `createFlags` never throws, so there is
 * no stub fallback — provider/init errors resolve as the supplied default value.
 *
 * **`flags` is deliberately NOT stamped unvouchable**, unlike the other external
 * reads on this ctx (`ctx.kv`, `ctx.storage`, `ctx.vectors`, `ctx.db.system`).
 * Flags are an input the invalidation system does not model at all: a flip
 * appends nothing to `__cdc_log`, so it re-runs no live subscription either.
 * Refusing the resume would converge the ONE moment a client reconnects while
 * leaving it stale for the whole time it stays connected — a permanent cost for
 * half the property, and an inconsistency between the two states harder to
 * explain than either extreme.
 *
 * The reactive path already exists and is correct: a `useFlag` subscription is
 * served through `FLAGS_FUNCTION_PREFIX`, tagged `ADMIN_WILDCARD`, and
 * re-evaluated on every write-flush. Branching on a flag INSIDE a cached query
 * is a point-in-time evaluation, and the `flag_read_in_subscription` advisory
 * says so — the same answer the repo gives for `Date.now()` in a query, which is
 * the identical class of unmodellable input. The reactive cache is different: it
 * would keep the answer with no such bound, so a result that read a flag is not
 * kept there.
 */
const emitFlagsFragments = (hasFlags: boolean, flagsSpecifier: string): HelperFragments => {
    if (!hasFlags) {
        return EMPTY_HELPER_FRAGMENTS;
    }
    return {
        build: `
            const flags: import("${flagsSpecifier}").LunoraFlags = createFlags(flagsConfig, env, {
                provider: () => config.flags?.(env),
                // Asked for on the first flag this ctx reads. A flag flips without this shard hearing of it, so a cached
                // dispatch does not keep a result that read one.
                targetingKey: () => {
                    options.scope?.markUntracked();

                    return flagsConfig.identify?.({ identity: readIdentity() ?? null, userId: readUserId() ?? null });
                },
            });
`,
        configField: `\n    flags?: (env: Record<string, unknown>) => import("${flagsSpecifier}").Provider;`,
        contextField: `\n                flags,`,
        importLines: [`import { createFlags } from "${flagsSpecifier}";`, `import flagsConfig from "../flags.js";`],
        stub: "",
    };
};

/**
 * `ctx.notify` / `ctx.push` (`@lunora/notify`) fragments. Mirrors
 * `emitFlagsFragments`: the definition comes from the project's own
 * `lunora/notify.ts` (`defineNotify(...)`), imported as `notifyConfig`, and
 * `createNotify(notifyConfig, env)` builds both facades from the request `env`.
 * `ctx.push` is the very same object exposed as `ctx.notify.push`, spliced onto
 * ctx as its own property (the `ctx.push` alias). Wired onto EVERY ctx — like
 * `ctx.flags` — with the `notify_send_outside_action` lint (not the type) keeping
 * non-deterministic sends out of query/mutation handlers. `@lunora/notify` is an
 * add-on install, so — unlike `ctx.flags` — its specifier is never umbrella-
 * remapped. `createNotify` does not throw while building (a missing `store`
 * refuses on first store use instead), so there is no stub fallback.
 */
const emitNotifyFragments = (hasNotify: boolean): HelperFragments => {
    if (!hasNotify) {
        return EMPTY_HELPER_FRAGMENTS;
    }

    return {
        // Threads the request's `ctx.log` / `ctx.metrics` into the facade so a send
        // emits the `notify.send` / `notify.skipped` observability signals. Because
        // `log`/`metrics` are built LATER in the context builder, this fragment is
        // injected after them (see `notifyBuild` below), NOT inside `everyContextBuild`.
        build: `
            const { notify, push } = createNotify(notifyConfig, env, { log, metrics });
`,
        configField: "",
        contextField: `\n                notify,\n                push,`,
        importLines: [`import { createNotify } from "@lunora/notify";`, `import notifyConfig from "../notify.js";`],
        stub: "",
    };
};

/**
 * The alert-rules alarm tier. The project's `lunora/alerts.ts` default export (`defineAlerts(...)`) is
 * imported as `alertsConfig` and handed to the base `alertsDefinition()` hook, which stays dormant
 * (no SQL, no alarm) without it. Deliveries go through the same `lunora/notify.ts` as `ctx.notify`,
 * built from the worker `env` outside a request and kept for the instance so its destination circuit
 * breakers persist between ticks; without notify the hook is not overridden and a firing is retried then
 * parked. No `ctx` surface rides on it, so there is no platform-capability gate.
 *
 * The `createNotify` and `notifyConfig` the facade uses are imported by {@link emitNotifyFragments}, behind
 * the same `hasNotify` gate; this fragment adds no import line for them, so the two must be emitted together.
 */
const emitAlertsFragments = (hasAlerts: boolean, hasNotify: boolean): { importLines: string[]; overrides: string } => {
    if (!hasAlerts) {
        return { importLines: [], overrides: "" };
    }

    return {
        importLines: [`import alertsConfig from "../alerts.js";`],
        overrides: `
        protected override alertsDefinition() {
            return alertsConfig;
        }
${
    hasNotify
        ? `
        private alertNotifyFacade: import("@lunora/notify").LunoraNotify | undefined;

        protected override alertNotify(): import("@lunora/notify").LunoraNotify | undefined {
            this.alertNotifyFacade ??= createNotify(notifyConfig, (this.env ?? {}) as Record<string, unknown>).notify;

            return this.alertNotifyFacade;
        }
`
        : ""
}`,
    };
};

/**
 * `ctx.env` (validated environment) fragments. Rides EVERY ctx (a deterministic
 * read of parsed config, like `ctx.secrets`). The project's `defineEnv(...)`
 * accessor (namespace-imported from `../env.js`) is applied to the worker `env`
 * at ctx-build time; `defineEnv` returns a lazy per-key-validated proxy, so the
 * build is cheap (no eager validation) and there is no stub fallback. Gated on
 * the project declaring `lunora/env.ts` — empty otherwise (byte-identical).
 */
const emitEnvFragments = (env: EnvIR | undefined): HelperFragments => {
    if (!env) {
        return EMPTY_HELPER_FRAGMENTS;
    }

    return {
        build: `
            const envConfig = lunoraEnvContract.${env.exportName}(env);
`,
        configField: "",
        contextField: `\n                env: envConfig,`,
        importLines: [`import * as lunoraEnvContract from "../env.js";`],
        stub: "",
    };
};

/**
 * The studio + reactive feature-flag fragments woven into the generated ShardDO,
 * or empty strings when the project wires no flags:
 * - `constant`: `LUNORA_FLAG_KEYS`, the statically-discovered `ctx.flags.<type>` reads (key + value type) the studio override iterates, and `lunoraClientFlagKeys`, the declared client keys both overrides read.
 * - `evaluateOverride`: the `evaluateFlags()` override backing `__lunora_admin__:listFlags` — evaluates every discovered key under the studio's editable targeting context and returns full `EvaluationDetails`.
 * - `subscriptionOverride`: the reactive override backing the client adapters' `useFlag`/`useFlags` over the reserved `__lunora_flags__:` channel — evaluates one flag under the socket's own verified identity, and only for a key in `defineFlags({ clientKeys })`. It is checked at runtime against the imported definition rather than collected statically, so a spread or an imported key list cannot be missed.
 *
 * Both build the flags client exactly like `emitFlagsFragments.build` (provider
 * resolved via the `config.flags` test thunk, else the project's `flagsConfig`).
 * A per-type `if`/`else` chain (not a union index) keeps the typed `details.*`
 * calls sound. Flag values are JSON, so the `context` cast at the trust boundary
 * is safe.
 */
const emitFlagsOverrides = (
    flagKeys: ReadonlyArray<{ key: string; type: "boolean" | "number" | "object" | "string" }>,
    hasFlags: boolean,
    flagsSpecifier: string,
): { constant: string; evaluateOverride: string; subscriptionOverride: string } => {
    if (!hasFlags) {
        return { constant: "", evaluateOverride: "", subscriptionOverride: "" };
    }

    const clientBuild = (targetingKey: string): string => `
            const env = (this.env ?? {}) as Record<string, unknown>;
            const flags: import("${flagsSpecifier}").LunoraFlags = createFlags(flagsConfig, env, {
                provider: () => config.flags?.(env),
                targetingKey: ${targetingKey},
            });`;

    const constant = `
/** Statically-discovered feature flags (\`ctx.flags.<type>("key")\` reads) listed by \`__lunora_admin__:listFlags\`. The public \`__lunora_flags__:\` channel serves \`defineFlags({ clientKeys })\` instead. */
const LUNORA_FLAG_KEYS = ${renderJsonData(flagKeys, `ReadonlyArray<{ key: string; type: "boolean" | "number" | "object" | "string" }>`)};
/** The keys \`defineFlags({ clientKeys })\` makes public: the reactive channel serves only these, and the studio lists them. Read on call, not at module load, so a \`lunora/flags.ts\` in an import cycle with this module cannot fail the Worker at startup. \`Array.isArray\` keeps a stray string from turning \`includes\` into a substring match. */
const lunoraClientFlagKeys = (): string[] => (Array.isArray(flagsConfig.clientKeys) ? flagsConfig.clientKeys.filter((key: unknown): key is string => typeof key === "string") : []);
`;

    const evaluateOverride = `
        protected override async evaluateFlags(context?: Record<string, unknown>): Promise<FlagsResult> {${clientBuild("undefined")}
            const evalContext = context as import("${flagsSpecifier}").EvaluationContext | undefined;
            // Concurrent, not sequential: against a remote provider every read is a round
            // trip, and the request-scoped bind in createFlags is shared by all of them.
            const evaluations: FlagsResult["flags"] = await Promise.all(
                LUNORA_FLAG_KEYS.map(async (entry) => {
                    const details =
                        entry.type === "boolean"
                            ? await flags.details.boolean(entry.key, false, evalContext)
                            : entry.type === "number"
                              ? await flags.details.number(entry.key, 0, evalContext)
                              : entry.type === "string"
                                ? await flags.details.string(entry.key, "", evalContext)
                                : await flags.details.object(entry.key, {}, evalContext);

                    return { errorCode: details.errorCode, key: entry.key, reason: details.reason, type: entry.type, value: details.value, variant: details.variant };
                }),
            );

            return { clientKeys: lunoraClientFlagKeys(), configured: true, flags: evaluations };
        }
`;

    const subscriptionOverride = `
        protected override runFlagSubscriptionRead(_functionPath: string, args: Record<string, unknown>, identity?: SubscriptionIdentity): Promise<unknown> {${clientBuild("() => flagsConfig.identify?.({ identity: identity?.identity ?? null, userId: identity?.userId ?? null })")}
            const key = typeof args.key === "string" ? args.key : "";

            // SECURITY: the reactive channel is public (any socket, no auth), so it
            // serves ONLY the keys the app declared in \`defineFlags({ clientKeys })\`.
            // A key the server merely reads is not enough: those include internal and
            // unreleased flags no client should see.
            // eslint-disable-next-line unicorn/no-null -- the base hook's "nothing to deliver" sentinel
            if (key.length === 0 || !lunoraClientFlagKeys().includes(key)) {
                return Promise.resolve(null);
            }

            // SECURITY: evaluate under the socket's server-verified identity ONLY
            // (the targetingKey resolved above). Client-supplied targeting context is
            // NOT honored on this public channel — otherwise a subscriber could spoof
            // targeting attributes (e.g. plan/role) to unlock a flag gated on them.
            const context = undefined;

            if (args.type === "number") {
                return flags.number(key, typeof args.default === "number" ? args.default : 0, context);
            }

            if (args.type === "string") {
                return flags.string(key, typeof args.default === "string" ? args.default : "", context);
            }

            if (args.type === "object") {
                return flags.object(key, (args.default ?? {}) as import("${flagsSpecifier}").JsonValue, context);
            }

            return flags.boolean(key, typeof args.default === "boolean" ? args.default : false, context);
        }
`;

    return { constant, evaluateOverride, subscriptionOverride };
};

/**
 * `ctx.ai` (Workers AI). Bespoke because the build threads the dispatch's
 * function path, trace id and telemetry into `createAi`. createAi is
 * provider-agnostic — a Workers AI id, a `"<provider>/<model>"` slug routed
 * through AI Gateway (or the `LUNORA_AI_PROXY_URL` proxy on a host without the
 * binding), or any AI SDK model object — and with no binding it returns a facade
 * whose calls throw a directed error, so there is no stub here.
 */
const emitAiFragments = (): CapabilityShardFragments => {
    return {
        build: `
            const aiBinding = config.ai?.(env) ?? (env as Record<string, unknown>).AI;
            // Correlate AI-Gateway-routed calls with the Lunora trace: thread the
            // function path + trace id into createAi, which folds them into the
            // gateway's \`metadata\`. Mirror the tracer's anchor guard — a deferred
            // subscription re-run must not borrow a concurrent dispatch's trace, so
            // read \`getCurrentTrace()\` only on the synchronous (non-threaded-identity) path.
            const aiTrace = options.identity ? undefined : this.getCurrentTrace();
            // \`telemetry\` gives every model call an \`ai.generate\` / \`ai.stream\` span
            // and \`gen_ai.usage.*\` token + cost counters attributed to this function.
            const ai: LunoraAi = createAi({
                binding: aiBinding as AiBindingLike | undefined,
                env: env as Record<string, unknown>,
                metadata: { functionPath: options.functionPath, traceId: aiTrace?.traceId },
                telemetry: { metrics, trace },
            });
`,
        // Optional override for the Workers AI binding. When omitted, ctx.ai is
        // built from `env.AI` (the conventional binding the config layer
        // auto-reconciles); the thunk lets a caller point it elsewhere or inject
        // a double in tests.
        configField: `\n    ai?: (env: Record<string, unknown>) => AiBindingLike;`,
        importLines: [`import type { AiBindingLike, LunoraAi } from "@lunora/ai/create";`, `import { createAi } from "@lunora/ai/create";`],
        stub: "",
    };
};

/**
 * `ctx.access` (verified Cloudflare Access identity). Bespoke because the facade
 * reads the caller through `buildCtx`'s `readIdentity()` / `readUserId()`
 * (the same source `ctx.auth` uses) via the package's `lazyAccessFacade`: no
 * I/O and no JWT re-verification (that happened once at the edge in
 * `resolveIdentity`). The readers mark the path through `noteIdentityRead`, so
 * the facade must stay lazy: built eagerly it would mark every ctx, and no live
 * query of an app using `ctx.access` could share a run across subscribers.
 */
const emitAccessFragments = (): CapabilityShardFragments => {
    return {
        build: `
            const access = lazyAccessFacade(readIdentity, readUserId);
`,
        configField: "",
        importLines: [`import { lazyAccessFacade } from "@lunora/cloudflare-access/context";`],
        stub: "",
    };
};

/**
 * `ctx.r2sql` (R2 SQL — serverless queries over Apache Iceberg). Bespoke because
 * R2 SQL has no Workers binding (every query is an HTTPS round-trip): the client
 * needs an account id + API token + bucket, so the build resolves them from a
 * `config.r2sql` thunk first, else the conventional `env.R2_SQL_TOKEN` +
 * `env.R2_SQL_ACCOUNT_ID`/`env.CLOUDFLARE_ACCOUNT_ID` + `env.R2_SQL_BUCKET`;
 * absent both, every method throws via `r2sqlStub`.
 */
const emitR2sqlFragments = (): CapabilityShardFragments => {
    const r2sqlMissing =
        "ctx.r2sql: no R2 SQL credentials found. Set `R2_SQL_TOKEN`, `R2_SQL_ACCOUNT_ID` (or `CLOUDFLARE_ACCOUNT_ID`), and `R2_SQL_BUCKET` in your env/.dev.vars, or pass an `r2sql` config thunk to createShardDO().";

    return {
        build: `
            const r2sqlEnv = env as Record<string, unknown>;
            const r2sqlAccountId = (r2sqlEnv.R2_SQL_ACCOUNT_ID ?? r2sqlEnv.CLOUDFLARE_ACCOUNT_ID) as string | undefined;
            const r2sqlToken = r2sqlEnv.R2_SQL_TOKEN as string | undefined;
            const r2sqlBucket = r2sqlEnv.R2_SQL_BUCKET as string | undefined;
            const r2sql: R2SqlClient = config.r2sql
                ? config.r2sql(env)
                : r2sqlAccountId && r2sqlToken && r2sqlBucket
                  ? createR2Sql({ accountId: r2sqlAccountId, apiToken: r2sqlToken, bucket: r2sqlBucket })
                  : r2sqlStub;
`,
        configField: `\n    r2sql?: (env: Record<string, unknown>) => R2SqlClient;`,
        importLines: [`import type { R2SqlClient } from "@lunora/bindings/r2sql";`, `import { createR2Sql } from "@lunora/bindings/r2sql";`],
        // The stub is typed `R2SqlClient`, so TS flags a missing method at build
        // time — but it must stay structurally in sync with that interface
        // (`@lunora/bindings/r2sql` client.ts) when a method is added there.
        stub: renderThrowingStub("r2sqlStub: R2SqlClient", r2sqlMissing, ["describe", "explain", "from", "query", "showDatabases", "showTables"], {
            sync: ["from"],
        }),
    };
};

/**
 * `ctx.x402` (the x402 agent-wallet pay rail). Bespoke because `lazyX402Pay`
 * keeps `buildCtx` synchronous: it returns immediately and builds the real
 * (async, secret-reading, signer-importing) rail on the first `fetch`, memoising
 * it so one spend-policy state is shared for the ctx's lifetime. The wallet
 * secret is read through `ctx.secrets` (a Secrets Store binding), which is why
 * `getSecret` closes over the in-scope `secrets` facade. Falls back to
 * `x402Stub` — a rail whose `fetch` throws — when no `x402` config is passed.
 */
const emitX402Fragments = (): CapabilityShardFragments => {
    return {
        build: `
            const x402: X402Pay = config.x402
                ? lazyX402Pay(config.x402(env), { getSecret: (name: string) => secrets.get(name) })
                : x402Stub;
`,
        configField: `\n    x402?: (env: Record<string, unknown>) => X402PayConfig;`,
        importLines: [`import type { X402Pay, X402PayConfig } from "@lunora/x402/pay";`, `import { lazyX402Pay } from "@lunora/x402/pay";`],
        stub: renderThrowingStub("x402Stub: X402Pay", "ctx.x402: no pay rail configured. Pass `x402` to createShardDO().", ["fetch"], {
            cast: " as unknown as X402Pay",
            sync: ["fetch"],
        }),
    };
};

/** The bespoke ShardDO emitters, one per `shardBinding: "bespoke"` row — exhaustive over {@link BespokeShardKey}. */
const BESPOKE_SHARD_FRAGMENTS: Readonly<Record<BespokeShardKey, () => CapabilityShardFragments>> = {
    access: emitAccessFragments,
    ai: emitAiFragments,
    r2sql: emitR2sqlFragments,
    x402: emitX402Fragments,
};

/** A used row whose ShardDO build is a bespoke emitter — `BespokeShardKey` is derived from exactly these rows. */
type BespokeShardRow = CapabilityDescriptor & { readonly key: BespokeShardKey; readonly shardBinding: "bespoke" };

/** A used row whose ShardDO build is the uniform {@link ShardBindingFacet} shape. */
type UniformShardRow = CapabilityDescriptor & { readonly key: CapabilityKey; readonly shardBinding: ShardBindingFacet };

const isBespokeShardRow = (capability: CapabilityDescriptor & { readonly key: CapabilityKey }): capability is BespokeShardRow =>
    capability.shardBinding === "bespoke";

const isUniformShardRow = (capability: CapabilityDescriptor & { readonly key: CapabilityKey }): capability is UniformShardRow =>
    typeof capability.shardBinding === "object";

/** Indentation of a statement inside the emitted `buildCtx` body. */
const BUILD_INDENT = "            ";

/**
 * The value a {@link ShardEnvBinding} build assigns: the factory call over the
 * resolved binding (or the binding itself when it IS the client), else the stub.
 */
const renderBindingValue = (property: string, clientType: string, binding: ShardEnvBinding): string => {
    const local = `${property}Binding`;
    const { factory } = binding;
    let construct = `(${local} as ${clientType})`;

    if (factory !== undefined) {
        const argument = `${local} as ${binding.bindingType ?? clientType}`;

        construct = factory.option === undefined ? `${factory.name}(${argument})` : `${factory.name}({ ${factory.option}: ${argument} })`;
    }

    return `${local} ? ${construct} : ${property}Stub`;
};

/**
 * The `buildCtx` lines for a binding-resolving helper: resolve `config.<prop>`
 * else `env.<NAME>`, build the client, else fall to the stub — wrapped in
 * `markUnvouchableReads` when the facet lists read methods.
 */
const renderBindingBuild = (property: string, clientType: string, binding: ShardEnvBinding): string => {
    const value = renderBindingValue(property, clientType, binding);
    const resolve = `${BUILD_INDENT}const ${property}Binding = config.${property}?.(env) ?? (env as Record<string, unknown>).${binding.envName};\n`;
    const reads = binding.unvouchableReads ?? [];

    if (reads.length === 0) {
        return `\n${resolve}${BUILD_INDENT}const ${property}: ${clientType} = ${value};\n`;
    }

    return `\n${resolve}${BUILD_INDENT}// ${binding.envName} is not this shard's SQLite, so nothing appends a \`__cdc_log\` entry
${BUILD_INDENT}// when a value changes — a subscription that read one can never be proven
${BUILD_INDENT}// current on reconnect and must re-snapshot. Reads only; writes stay unstamped.
${BUILD_INDENT}const ${property}: ${clientType} = markUnvouchableReads(${value}, onUntrackedRead, [
${reads.map((method) => `${BUILD_INDENT}    ${JSON.stringify(method)},`).join("\n")}
${BUILD_INDENT}]);
`;
};

/**
 * The generic ShardDO wiring for a {@link ShardBindingFacet} row — the shape
 * shared by `ctx.kv` / `ctx.analytics` / `ctx.images` / `ctx.pipelines`
 * (resolve `config.<prop>?.(env) ?? env.<NAME>`, build via the factory, else the
 * throwing stub) and the thunk-only `ctx.sql` / `ctx.browser` (no `binding`: the
 * `config.<prop>` thunk returns the client, else the stub). The stub is annotated
 * with the client type, never cast, so a method missing from `stubMethods` fails
 * the generated file's type check.
 */
const emitBindingClientFragments = (property: string, moduleSpecifier: string, facet: ShardBindingFacet): CapabilityShardFragments => {
    const { binding, clientType } = facet;
    const stub = renderThrowingStub(`${property}Stub: ${clientType}`, facet.missingMessage, facet.stubMethods, { sync: facet.syncStubMethods });

    if (binding === undefined) {
        const configured =
            facet.instrument === undefined
                ? `config.${property}(env)`
                : `this.${facet.instrument}(config.${property}(env), logFunctionPath, traceAnchor, observability)`;

        return {
            build: `\n${BUILD_INDENT}const ${property}: ${clientType} = config.${property} ? ${configured} : ${property}Stub;\n`,
            configField: `\n    ${property}?: (env: Record<string, unknown>) => ${clientType};`,
            importLines: [`import type { ${clientType} } from "${moduleSpecifier}";`],
            stub,
        };
    }

    const bindingType = binding.bindingType ?? clientType;
    const typeNames = [...new Set([bindingType, clientType])].toSorted(compareCodeUnits);

    return {
        build: renderBindingBuild(property, clientType, binding),
        configField: `\n    ${property}?: (env: Record<string, unknown>) => ${bindingType};`,
        importLines: [
            `import type { ${typeNames.join(", ")} } from "${moduleSpecifier}";`,
            ...(binding.factory === undefined ? [] : [`import { ${binding.factory.name} } from "${moduleSpecifier}";`]),
        ],
        stub,
    };
};

/**
 * Everything the used capabilities contribute to the generated ShardDO, already
 * concatenated in table order and split by the tier each row declares.
 */
interface CapabilityShardWiring {
    /** ActionCtx-only builds, run inside the `isAction` block. */
    actionBuild: string;
    /** ActionCtx-only ctx properties (each named after its local), attached in the `isAction` block. */
    actionFields: ReadonlyArray<string>;
    /** `ShardDOConfig` override-thunk fields. */
    configFields: string;
    /** Every-ctx builds, run before the ctx object literal. */
    everyBuild: string;
    /** Every-ctx properties spliced into the ctx object literal. */
    everyFields: string;
    /** `import` lines for the generated ShardDO module. */
    importLines: ReadonlyArray<string>;
    /** Module-level throwing stubs. */
    stubs: string;
}

/**
 * Wire every used capability that declares a `shardBinding` into the generated
 * ShardDO, walking {@link CAPABILITIES} in table order. The row's `tier` decides
 * where the helper lands: `"every"` rides the ctx object literal of every
 * function kind; `"action"` is built and attached only when the executing
 * function is an action, so a query/mutation ctx never carries the property at
 * runtime (matching its absence from `QueryCtx`/`MutationCtx`).
 */
const emitCapabilityShardWiring = (capabilities: ReadonlySet<CapabilityKey>): CapabilityShardWiring => {
    const actionFields: string[] = [];
    const importLines: string[] = [];
    let actionBuild = "";
    let configFields = "";
    let everyBuild = "";
    let everyFields = "";
    let stubs = "";

    for (const capability of CAPABILITIES.filter(({ key }) => capabilities.has(key))) {
        let fragments: CapabilityShardFragments;

        if (isBespokeShardRow(capability)) {
            fragments = BESPOKE_SHARD_FRAGMENTS[capability.key]();
        } else if (isUniformShardRow(capability)) {
            fragments = emitBindingClientFragments(capability.contextProperty, capability.moduleSpecifier, capability.shardBinding);
        } else {
            // No `shardBinding`: the row's ShardDO build, if any, is hand-wired (`payments`).
            continue;
        }

        const property = capability.contextProperty;

        importLines.push(...fragments.importLines);
        configFields += fragments.configField;
        stubs += fragments.stub;

        if (capability.tier === "every") {
            everyBuild += fragments.build;
            everyFields += `\n                ${property},`;
        } else {
            actionBuild += fragments.build;
            actionFields.push(property);
        }
    }

    return { actionBuild, actionFields, configFields, everyBuild, everyFields, importLines, stubs };
};

/**
 * The scheduler for a write made outside a dispatch (a Studio edit, an import, a TTL sweep, source ingest), whose
 * triggers have no mutation ctx to take one from. What they schedule belongs to this shard, as it does from a mutation.
 * No deferral window is ever opened on it, so a job goes out at once.
 */
const TRIGGER_SCHEDULER_SOURCE =
    "withDeferredSchedules((config.scheduler?.(env, this.schedulerShardKey()) ?? schedulerStub) as SchedulerLike, undefined, undefined, this.currentShardKey())";

export {
    emitAlertsFragments,
    emitCapabilityShardWiring,
    emitEnvFragments,
    emitFlagsFragments,
    emitFlagsOverrides,
    emitNotifyFragments,
    emitRelationFanout,
    emitShardRegistryFragments,
    renderThrowingStub,
    TRIGGER_SCHEDULER_SOURCE,
};
