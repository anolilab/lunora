import { describe, expect, it } from "vitest";

import type { CapabilityKey } from "../src/capabilities";
import { emitFunctions, emitShard } from "../src/emit";
import { emitApp } from "../src/emit-app";

/**
 * The emitted subclass's constructor is the only place `ShardDOOptions` is supplied, so without it
 * the per-shard reactive query cache cannot be switched on.
 */
describe("emitShard — reactive cache wiring", () => {
    it("declares the reactiveCache key on ShardDOConfig", () => {
        expect.assertions(1);

        expect(emitShard({ schema: { tables: [], vectorIndexes: [] } })).toContain("reactiveCache?: boolean | { maxBytes?: number; maxEntries?: number };");
    });

    it("declares the relation knobs that were unreachable in every deployment", () => {
        expect.assertions(2);

        const emitted = emitShard({ schema: { tables: [], vectorIndexes: [] } });

        expect(emitted).toContain("maxRelationKeys?: number;");
        expect(emitted).toContain('relationExistsPushDown?: "always" | "auto" | "never";');
    });

    it("always emits a constructor that forwards the config to super(state, env, options)", () => {
        expect.assertions(4);

        // Unconditional: a plain schema with no sourced tables or TTL sweeps needs it too.
        const emitted = emitShard({ schema: { tables: [], vectorIndexes: [] } });

        expect(emitted).toContain("public constructor(state: ShardDOState, env: unknown) {");
        expect(emitted).toContain("...(config.reactiveCache ? { reactiveCache: config.reactiveCache === true ? {} : config.reactiveCache } : {}),");
        expect(emitted).toContain("...(config.maxRelationKeys === undefined ? {} : { maxRelationKeys: config.maxRelationKeys }),");
        expect(emitted).toContain("...(config.relationExistsPushDown === undefined ? {} : { relationExistsPushDown: config.relationExistsPushDown }),");
    });

    it("keeps a procedure with a per-dispatch middleware out of the cache", () => {
        expect.assertions(2);

        // A `.use(rateLimit(...))` step runs as part of the registered function's
        // handler, so it runs inside the dispatch callback — and a cache HIT never
        // invokes that callback. The query was therefore charged once and served
        // from the memo to every request after, each of which still reached the
        // Durable Object. The builder hoists `perDispatch` onto such a function;
        // this is the half that acts on it.
        expect(emitFunctions({ functions: [] })).toContain("perDispatch?: boolean;");
        expect(emitShard({ schema: { tables: [], vectorIndexes: [] } })).toContain(
            'return registered?.kind === "query" && registered.visibility !== "internal" && registered.perDispatch !== true;',
        );
    });

    it("overrides isCacheableQuery against the generated registry, excluding internal functions", () => {
        expect.assertions(2);

        // The single point where the whole feature goes silently inert: the base
        // class has no function registry, so its `isCacheableQuery` answers `false`
        // and `runCachedQuery` returns early on every call — a wired cache that
        // memoizes nothing.
        const emitted = emitShard({ schema: { tables: [], vectorIndexes: [] } });

        expect(emitted).toContain("protected override isCacheableQuery(functionPath: string): boolean {");
        // And the half that is a security boundary, not a performance knob: a hit
        // skips `handleRpc` and with it the `internal` refusal, so an internal
        // function must never reach the cache in the first place.
        expect(emitted).toContain('registered?.kind === "query" && registered.visibility !== "internal"');
    });

    it("overrides isPaidFunction against the generated registry", () => {
        expect.assertions(1);

        // Same inert-by-default shape: the base `isPaidFunction` answers `false`,
        // so without this override a `.x402({ price })` query subscribed over the
        // WebSocket is seeded and poked free — the paywall only lives at the origin.
        expect(emitShard({ schema: { tables: [], vectorIndexes: [] } })).toContain(
            // eslint-disable-next-line no-secrets/no-secrets -- false positive: generated-code text asserted verbatim, not a credential
            "protected override isPaidFunction(functionPath: string): boolean {\n            return LUNORA_FUNCTIONS[functionPath]?.x402 !== undefined;",
        );
    });

    it("overrides isPerDispatchFunction against the generated registry", () => {
        expect.assertions(1);

        // The base answers `false`, so without this override a `.use(rateLimit(...))`
        // query subscribed over the WebSocket re-runs its chain on every refresh and
        // charges the subscriber for writes it did not make.
        expect(emitShard({ schema: { tables: [], vectorIndexes: [] } })).toContain(
            // eslint-disable-next-line no-secrets/no-secrets -- false positive: generated-code text asserted verbatim, not a credential
            "protected override isPerDispatchFunction(functionPath: string): boolean {\n            return LUNORA_FUNCTIONS[functionPath]?.perDispatch === true;",
        );
    });

    it("does not wrap handleRpc dispatch in runCachedQuery — the base /rpc path already does", () => {
        expect.assertions(1);

        // A second wrap would mint a second read scope, so every read would land
        // in the inner tracker and the outer entry would be stored with zero
        // deps, which is permanently stale.
        expect(emitShard({ schema: { tables: [], vectorIndexes: [] } })).not.toContain("this.runCachedQuery(");
    });

    it("threads the per-dispatch read scope from handleRpc into the ctx-db read hooks", () => {
        expect.assertions(5);

        // The scope is what makes the dep tracker per-dispatch instead of
        // per-instance. If `handleRpc` drops it, the hooks fall back to unbound
        // ones and every cached query is stored with an empty dep set — the
        // reads still happen, so nothing fails until a write does not invalidate.
        const emitted = emitShard({ schema: { tables: [], vectorIndexes: [] } });

        expect(emitted).toContain(
            "headroom?: TransactionHeadroomTracker, scope?: QueryReadScope, bookmarks?: DispatchBookmark, sensitive?: SensitiveScope): Promise<unknown>",
        );
        expect(emitted).toContain("onRead: options.onRead ?? this.getCtxDbReadHook(options.scope),");
        expect(emitted).toContain("...(options.onReadRange !== undefined");
        expect(emitted).toContain("? { onReadRange: options.onReadRange }");
        expect(emitted).toContain(": options.scope === undefined ? {} : { onReadRange: this.getCtxDbReadRangeHook(options.scope) }),");
    });

    it("spreads ctxDbTuning() first into the ctx-db options so writes invalidate at row + index-range precision", () => {
        expect.assertions(1);

        // Without it the cache only ever invalidates table-wide, and the two
        // relation knobs never reach `createShardCtxDb`.
        expect(emitShard({ schema: { tables: [], vectorIndexes: [] } })).toContain("createShardCtxDb({\n                ...this.ctxDbTuning(),");
    });
});

/** Minimal `EmitAppOptions` with every capability off. */
const appOptions = {
    capabilities: new Set<CapabilityKey>(),
    hasAccess: false,
    hasAuth: false,
    hasFramework: false,
    hasGlobal: false,
    hasHyperdriveGlobal: false,
    hasKvIntrospector: false,
    hasNotify: false,
    hasQueue: false,
    hasScheduler: false,
    hasSourcedTables: false,
    hasStorage: false,
    hasVectors: false,
    hasWorkflow: false,
    tables: [],
    useUmbrella: false,
    wantsArchitecture: false,
    wantsOpenApi: false,
    wantsOpenRpc: false,
};

describe("emitApp — reactive cache wiring", () => {
    it("exposes a `.reactiveCache()` builder method that reaches createShardDO", () => {
        expect.assertions(2);

        // `defineApp()` is what every template uses, and nothing else on the
        // builder reaches `ShardDOConfig` — without both halves the option would
        // be settable and still never read.
        const output = emitApp(appOptions);

        expect(output).toContain("public reactiveCache(config: boolean | { maxBytes?: number; maxEntries?: number } = true): this {");
        expect(output).toContain("reactiveCache: this.reactiveCacheConfig,");
    });
});

/**
 * `ip` must be a marking getter: `@lunora/do` widens a cached query's key with the caller's IP only for
 * paths it has seen read `ctx.ip`. As a plain field, two anonymous callers share one entry.
 */
describe("emitShard — ctx.ip marks the reactive-cache read scope", () => {
    it("emits `ip` as a getter that marks the dispatch's read scope", () => {
        expect.assertions(3);

        const emitted = emitShard({ schema: { tables: [], vectorIndexes: [] } });

        expect(emitted).toContain("get ip() {\n                    return readIp();");
        expect(emitted).toContain(
            "const readIp = (): string | undefined => {\n                noteCallerRead();\n                options.scope?.markIpRead();",
        );
        // A plain field would hand handlers an unmarked route to the same value.
        expect(emitted).not.toContain("\n                ip,\n");
    });
});

describe("emitShard — a read the shard cannot watch marks the reactive-cache read scope", () => {
    const emitted = emitShard({ hasFlags: true, schema: { tables: [], vectorIndexes: [] } });

    it("reports external reads to the scope of a cached dispatch as well as to a live query's footprint", () => {
        expect.assertions(3);

        expect(emitted).toContain("const onUntrackedRead = options.onRead ?? options.scope?.markUntracked;");
        expect(emitted).toMatch(/markUnvouchableReads\([^;]*, onUntrackedRead, \[/u);
        // Handed the footprint alone, a facade would report nothing for a cached dispatch.
        expect(emitted).not.toMatch(/markUnvouchableReads\([^;]*, options\.onRead, \[/u);
    });

    it("marks it for the time, a random draw, a new id, a secret and a flag", () => {
        expect.assertions(6);

        expect(emitted).toContain("get now() {\n                    options.scope?.markUntracked();");
        expect(emitted).not.toContain("\n                now,\n");
        expect(emitted).toContain('newId: contextKind === "query" ? perCall(');
        expect(emitted).toContain(': perCall(createStableRandomFactory(undefined, ""))');
        expect(emitted).toContain('markUnvouchableReads(createSecrets(env), options.scope?.markUntracked, ["get"])');
        expect(emitted).toMatch(/targetingKey: \(\) => \{\n\s+options\.scope\?\.markUntracked\(\);/u);
    });
});

describe("emitShard — a query with a guard", () => {
    it("runs its two halves apart, each on the reads the base class captures", () => {
        expect.assertions(4);

        const emitted = emitShard({ schema: { tables: [], vectorIndexes: [] } });

        expect(emitted).toContain('return registered?.kind === "query" && registered.visibility !== "internal" && registered.guarded !== undefined;');
        expect(emitted).toContain("identity, onRead, onReadRange, readBookmark, scope });");
        expect(emitted).toContain("return grant === undefined ? await guarded.guard(ctx, args) : await guarded.body(ctx, args, grant);");
        expect(emitted).not.toMatch(/__(GUARDED_RUN|LOADED_FUNCTION)__/u);
    });

    it("asks the loaded function in lazy mode, whose stub cannot say whether it has one", () => {
        expect.assertions(2);

        const emitted = emitShard({ lazyFunctions: true, schema: { tables: [], vectorIndexes: [] } });

        expect(emitted).toContain("const guarded = getLoadedFunction(functionPath)?.guarded;");
        expect(emitted).not.toMatch(/LUNORA_FUNCTIONS\[functionPath\]\?\.guarded/u);
    });
});

describe("emitShard — every writer reaches the cache", () => {
    // `ctxDbCacheWired: true` turns off the coarse invalidation backstop, so it is safe only if every
    // writer spreads the tuning: one that skips it leaves queries answering from the pre-write snapshot.
    //
    // Counting rather than matching a fixed list, so a writer added later is caught.
    it("spreads ctxDbTuning() into every emitted createShardCtxDb call", () => {
        expect.assertions(2);

        const emitted = emitShard({ schema: { tables: [], vectorIndexes: [] } });

        const writers = emitted.match(/createShardCtxDb\(\{/gu)?.length ?? 0;
        const tunings = emitted.match(/\.\.\.this\.ctxDbTuning\(\),/gu)?.length ?? 0;

        expect(writers).toBeGreaterThan(0);
        expect(tunings).toBe(writers);
    });
    it("seeds the address-keyed set from the statically found readers, and only when there are some", () => {
        expect.assertions(4);

        const withReaders = emitShard({ hasIpReaders: true, schema: { tables: [], vectorIndexes: [] } });
        const without = emitShard({ schema: { tables: [], vectorIndexes: [] } });

        // Before any dispatch has taught the base class, so a first resubscribe is not resumed warm.
        expect(withReaders).toContain("LUNORA_IP_READER_PATHS");
        expect(withReaders).toContain("this.ipKeyedFunctionPaths.add(path);");
        expect(without).not.toContain("LUNORA_IP_READER_PATHS");
        expect(without).not.toContain("ipKeyedFunctionPaths");
    });
});
