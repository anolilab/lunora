import type { ShardDirectory, ShardJurisdiction, ShardRequestInit } from "@lunora/platform";
import { LUNORA_ROLE_PREFIX, resolveShard as resolveShardStub } from "@lunora/platform";

import { pinToJurisdiction, resolveJurisdiction } from "../../../shared/jurisdiction-pin";
import type { RegionHint } from "../../../shared/region-hint";
import { LunoraError } from "./errors";

/**
 * The Cloudflare-binding members {@link toDirectory} reads.
 *
 * Only the optional two: a `ShardDirectory` returns early, so everything past
 * that point is a binding, where `get` and `idFromName` are required.
 */
type ShardNamespaceParts = {
    getByName?: (name: string, options?: ShardGetOptions) => { fetch: (request: Request) => Promise<Response> };
    jurisdiction?: (jurisdiction: DurableObjectJurisdiction) => ShardNamespaceLike;
};

// Memoized because `resolveShard` runs per request and bindings are long-lived; weak keys let a one-off jurisdiction view be collected.
const directoryCache = new WeakMap<object, ShardDirectory>();

/**
 * Wrap a region in the Cloudflare options bag, or `undefined` when there is
 * nothing to ask for.
 *
 * Returning `undefined` rather than `{}` for an absent hint is deliberate:
 * `get(id, {})` and `get(id)` behave identically today, but passing a bag the
 * caller did not ask for would make every resolution look like a placement
 * request in traces and under any future option Cloudflare gives a default.
 */
const toGetOptions = (locationHint?: RegionHint): ShardGetOptions | undefined => (locationHint === undefined ? undefined : { locationHint });

/**
 * `idFromName` is the one member only a Cloudflare binding has — the contract
 * spells it `idForName` — so it is what separates the two arms of the input
 * union. Narrowed on the *binding*, not the directory, because
 * `DirectShardDirectory` declares `idForName` optionally and an `in` check
 * cannot exclude it.
 */
const isCloudflareBinding = (input: ShardNamespaceInput): input is ShardNamespaceLike => typeof (input as ShardNamespaceLike).idFromName === "function";

/**
 * Adapt a Cloudflare-shaped {@link ShardNamespaceLike} to the provider-neutral
 * {@link ShardDirectory} contract.
 *
 * The two are near-identical — the only real skew is the method name
 * (`idFromName` vs the contract's `idForName`). Mapping here rather than
 * renaming the namespace keeps `ShardNamespaceLike` matching the runtime's
 * `DurableObjectNamespace` binding, while routing every resolution through the
 * one contract `@lunora/platform` defines. A namespace that exposes `getByName`
 * lands on the direct branch; one that doesn't lands on the two-step
 * `idForName` + `get` branch — the same preference the contract's own
 * `resolveShard` encodes.
 */
const toDirectory = (input: ShardNamespaceInput): ShardDirectory => {
    // A `ShardDirectory` is already the contract — adapting it would allocate a
    // fresh object and three closures to re-derive `idForName` from `idForName`.
    // Returning it also means everything below is a Cloudflare binding, where
    // `get` and `idFromName` are required.
    if (!isCloudflareBinding(input)) {
        return input;
    }

    const namespace = input;
    const cached = directoryCache.get(input);

    if (cached !== undefined) {
        return cached;
    }

    const jurisdiction =
        typeof namespace.jurisdiction === "function"
            ? (hint: ShardJurisdiction) =>
                  toDirectory((namespace.jurisdiction as NonNullable<ShardNamespaceParts["jurisdiction"]>)(hint as DurableObjectJurisdiction))
            : undefined;

    const directory: ShardDirectory =
        typeof namespace.getByName === "function"
            ? {
                  get: (id, locationHint) => namespace.get(id, toGetOptions(locationHint)),
                  // Wrapped, NOT passed by reference: `DurableObjectNamespace`'s
                  // methods are native and require their own receiver, so handing
                  // the bare function to the contract calls it with the directory
                  // as `this` and workerd rejects it with "Illegal invocation".
                  // Plain-object test doubles tolerate the detached reference,
                  // which is why only the workerd suites caught this.
                  getByName: (name, locationHint) => (namespace.getByName as NonNullable<ShardNamespaceParts["getByName"]>)(name, toGetOptions(locationHint)),
                  idForName: (name) => namespace.idFromName(name),
                  jurisdiction,
              }
            : {
                  get: (id, locationHint) => namespace.get(id, toGetOptions(locationHint)),
                  idForName: (name) => namespace.idFromName(name),
                  jurisdiction,
              };

    directoryCache.set(input, directory);

    return directory;
};

/**
 * Cloudflare Durable Object jurisdictions restrict where a DO runs and persists
 * data, for data-residency / compliance regimes (GDPR, FedRAMP, US data
 * residency). The set is open — Cloudflare adds values over time — so this is a
 * widening union rather than a closed enum.
 * @see https://developers.cloudflare.com/durable-objects/reference/data-location/
 */
export type DurableObjectJurisdiction = "eu" | "fedramp" | "us";

/**
 * The options bag Cloudflare's `DurableObjectNamespace.get` / `getByName`
 * accept. Only `locationHint` is modelled: it is the one member the runtime
 * sets, and it is honoured **only by the call that creates the object** — every
 * later resolution of the same name reaches the object where it already lives.
 */
export interface ShardGetOptions {
    locationHint?: RegionHint;
}

/**
 * Structural projection of the bits of `DurableObjectNamespace` the runtime
 * needs. Real workers-types defines a much wider surface; this lets us pass
 * unit-test doubles without coupling to `@cloudflare/workers-types`.
 */
export interface ShardNamespaceLike {
    /**
     * Build the request for a shard in this very process, cheaper than a
     * `Request` whose only reader is on the other side of a function call. An
     * in-process host sets it; a real `DurableObjectNamespace` has none, and
     * {@link shardRpcRequest} builds a `Request` there.
     */
    createRequest?: (url: string, init: ShardRequestInit) => Request;

    /** Materialize a stub from an opaque id, optionally hinting where to create it. */
    get: (id: unknown, options?: ShardGetOptions) => { fetch: (request: Request) => Promise<Response> };

    /**
     * `getByName` is the friendlier API but isn't on every workers-types
     * release yet. We prefer it when available and fall back to
     * `idFromName` + `get` for compatibility.
     */
    getByName?: (name: string, options?: ShardGetOptions) => { fetch: (request: Request) => Promise<Response> };

    /** Cloudflare's `DurableObjectNamespace` spelling of `idForName`. */
    idFromName: (name: string) => unknown;

    /**
     * Derive a jurisdiction-restricted subnamespace. Every ID and stub created
     * from the returned namespace is pinned to `jurisdiction`. Optional because
     * older workers-types releases (and unit-test doubles) may not expose it;
     * {@link applyJurisdiction} fails closed when a jurisdiction is requested
     * but this method is absent.
     */
    jurisdiction?: (jurisdiction: DurableObjectJurisdiction) => ShardNamespaceLike;
}

/**
 * What a fan-out entry point accepts: a Cloudflare binding **or** a
 * `@lunora/platform` `ShardDirectory`.
 *
 * The two shapes differ by one method name — the contract spells `idFromName`
 * as `idForName` — and that one letter made every entry point
 * (`QueryCoordinator.fanOut`, the `orchestrate*` family) reject a fully
 * conforming directory. A porting blocker, found by construction the first time
 * `@lunora/platform-node` fanned out.
 *
 * It is a **union, not a loosened `ShardNamespaceLike`**. Making `get` and
 * `idFromName` optional on that interface fixed fan-out and broke everything
 * else: it is the projection of a real `DurableObjectNamespace`, so ~74 call
 * sites and every app's `env.SHARD` inherited two members that were suddenly
 * `possibly undefined`. Widening the input is what was wanted; widening the
 * binding type was collateral.
 */
export type ShardNamespaceInput = ShardDirectory | ShardNamespaceLike;

/** The POST a shard's `/rpc` route expects, built the cheapest way `namespace` offers. */
export const shardRpcRequest = (namespace: ShardNamespaceLike, headers: Record<string, string>, body: string, signal?: AbortSignal): Request => {
    const url = "https://shard.internal/rpc";
    const init: ShardRequestInit = { body, headers, method: "POST", ...(signal === undefined ? {} : { signal }) };

    return namespace.createRequest === undefined ? new Request(url, init) : namespace.createRequest(url, init);
};

export interface ResolvedShard {
    fetch: (request: Request) => Promise<Response>;
}

/**
 * The pin behind `applyJurisdiction`, for the runtime's own call sites. They know the Worker's `env`, which tells a
 * development runtime from a deployed one, and what the namespace is, which names it in the one warning. Not part of
 * the public API: a caller without an `env` gets the isolate's recorded one.
 */
export const pinNamespace = (
    namespace: ShardNamespaceLike,
    jurisdiction: DurableObjectJurisdiction | false | undefined,
    env?: unknown,
    name?: string,
    onSkip?: () => void,
): ShardNamespaceLike =>
    pinToJurisdiction(namespace, resolveJurisdiction(jurisdiction), {
        env,
        label: name === undefined ? "@lunora/runtime" : `@lunora/runtime (${name})`,
        onSkip,
    });

/**
 * Return a jurisdiction-restricted view of `namespace`, or `namespace`
 * unchanged when no jurisdiction applies.
 *
 * The jurisdiction is the explicit argument, else the one the app declared on
 * its schema (`declareAppJurisdiction`, which the generated worker calls). `false`
 * is the explicit opt-out: the un-pinned namespace even when the app declared a
 * jurisdiction.
 *
 * Fail-closed: if a jurisdiction is requested but the binding does not expose
 * `.jurisdiction()` (an older workers-types, or a misconfigured test double),
 * this throws rather than silently routing to the un-pinned global namespace —
 * silently dropping a residency constraint would let data land outside the
 * compliance boundary the caller asked for.
 *
 * One exception, development only: the local runtime (workerd) throws "not
 * implemented" from `.jurisdiction()`. When that exact error comes up and `env`
 * (or the isolate's recorded environment) names a development environment, the
 * un-pinned namespace is returned and one line is logged per isolate. See
 * `shared/jurisdiction-pin.ts` for the rule and the `LUNORA_JURISDICTION_STRICT`
 * opt-out.
 */
export const applyJurisdiction = (namespace: ShardNamespaceLike, jurisdiction?: DurableObjectJurisdiction | false): ShardNamespaceLike =>
    pinNamespace(namespace, jurisdiction);

/**
 * Look up a shard stub by name through the `@lunora/platform` `ShardDirectory`
 * contract. Preserves the historical preference — `getByName` when present,
 * else `idFromName` + `get` — but the preference now lives in one place (the
 * contract's `resolveShard`) rather than being restated per resolution path.
 *
 * `locationHint` asks the platform to create the object in that region. It is
 * advisory and only the *creating* resolution can honour it, so it is safe to
 * pass on every call and never safe to depend on: callers must behave
 * identically when the shard turns out to live somewhere else entirely.
 *
 * A key carrying {@link LUNORA_ROLE_PREFIX} is refused with a 400 (the platform
 * contract refuses it too): in an app that merges its Durable Object classes,
 * those names belong to the scheduler and the shard registry. Every caller's key
 * is checked — the framework's own role names reach here unprefixed.
 */
export const resolveShard = (namespace: ShardNamespaceInput, shardKey: string, locationHint?: RegionHint): ResolvedShard => {
    if (shardKey.startsWith(LUNORA_ROLE_PREFIX)) {
        throw new LunoraError(`shard key "${shardKey}" uses the reserved "${LUNORA_ROLE_PREFIX}" prefix`, { code: "BAD_REQUEST", status: 400 });
    }

    return resolveShardStub(toDirectory(namespace), shardKey, locationHint);
};
