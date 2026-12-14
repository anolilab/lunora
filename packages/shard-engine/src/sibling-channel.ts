/**
 * The authenticated DO→DO control channel, shared by every internal tier that
 * addresses a sibling shard: the relay hub (`/_lunora/relay`) and the read
 * replicas (`/_lunora/replica`).
 *
 * All of it — the namespace duck-type, the HMAC over the raw body, the
 * constant-time verify — exists once here rather than per tier. A second copy
 * of a signing primitive is how two channels end up with two different
 * definitions of "authenticated", and the weaker one is the one that gets
 * exploited.
 *
 * The env var and header keep their original `RELAY` spelling: they are
 * operator-facing configuration on deployments that already provision them, and
 * one secret authenticates the whole internal channel regardless of which tier
 * sends the frame.
 */

/** Minimal Durable Object stub surface an internal tier needs to POST a control frame to a sibling. */
import type { PinJurisdiction } from "../../../shared/jurisdiction-pin";
import { pinToJurisdiction } from "../../../shared/jurisdiction-pin";

interface SiblingStub {
    fetch: (url: string, init?: RequestInit) => Promise<Response>;
}

/** Minimal Durable Object namespace surface for addressing siblings by name. */
interface SiblingNamespaceLike {
    get: (id: unknown) => SiblingStub;
    getByName?: (name: string) => SiblingStub;
    idFromName: (name: string) => unknown;

    /**
     * Jurisdiction-restricted subnamespace (`env.SHARD.jurisdiction("eu")`).
     * Optional: absent on an older `workers-types`, in workerd, and on the test
     * doubles — {@link siblingStub} treats absence as "cannot address a sibling
     * in that jurisdiction" rather than silently using the unrestricted binding.
     */
    jurisdiction?: (jurisdiction: string) => SiblingNamespaceLike;
}

/** Duck-type a value as a DO namespace, or `undefined` when it isn't one (single-DO mode / unbound). */
const asSiblingNamespace = (value: unknown): SiblingNamespaceLike | undefined => {
    if (value === null || typeof value !== "object") {
        return undefined;
    }

    const candidate = value as Partial<SiblingNamespaceLike>;

    return typeof candidate.idFromName === "function" && typeof candidate.get === "function" ? (candidate as SiblingNamespaceLike) : undefined;
};

/**
 * Resolve `name` off a DO namespace binding value, pinned to `jurisdiction` —
 * the {@link siblingStub} resolution for a namespace the caller already holds
 * (the shard registry's, rather than a sibling shard's). Fails closed the same
 * way: `undefined` when the value is not a namespace or cannot express the
 * jurisdiction.
 */
const stubByName = (value: unknown, name: string, jurisdiction?: string, env?: unknown): SiblingStub | undefined => {
    const bound = asSiblingNamespace(value);

    if (bound === undefined) {
        return undefined;
    }

    // A namespace with no `.jurisdiction()` cannot express the pin: `undefined`, never the unrestricted binding. One that has it
    // but whose runtime refuses (the local workerd) is pinned or skipped by the shared rule, see `shared/jurisdiction-pin.ts`.
    let namespace: SiblingNamespaceLike | undefined = bound;

    if (jurisdiction !== undefined) {
        namespace =
            typeof bound.jurisdiction === "function"
                ? asSiblingNamespace(pinToJurisdiction(bound, jurisdiction as PinJurisdiction, { env, label: "@lunora/shard-engine" }))
                : undefined;
    }

    if (namespace === undefined) {
        return undefined;
    }

    return typeof namespace.getByName === "function" ? namespace.getByName(name) : namespace.get(namespace.idFromName(name));
};

/**
 * Resolve a sibling stub by name off the shard namespace binding, or
 * `undefined` when the binding is unknown/unbound.
 *
 * `jurisdiction` is the residency this DO itself was created under, read off
 * its own `ctx.id.jurisdiction`. It MUST be applied here: a jurisdiction
 * subnamespace maps a name to a DIFFERENT `DurableObjectId` than the
 * unrestricted binding does (Cloudflare documents
 * `ns.idFromName(n) !== ns.jurisdiction("eu").idFromName(n)`), and the worker
 * pins every namespace it routes through while stamping the RAW env key as
 * `x-lunora-shard-binding`. Resolving off that raw binding therefore addressed
 * a *different DO than the owner* — an empty stranger outside the declared
 * jurisdiction. A replica bootstrapping against it saw no changelog and fell
 * back to owner reads forever; a relay frame was delivered nowhere. The DO's
 * own id is the one place the residency is knowable inside the DO, and it is
 * exactly the subnamespace its siblings live in.
 *
 * Fails closed when a jurisdiction is in force but the binding cannot express
 * one: `undefined` leaves the tier inert (reads fall back to the worker-routed
 * owner, which IS pinned) rather than opening a stub outside the compliance
 * boundary. In practice this cannot fire on a host that has no jurisdictions —
 * there `ctx.id.jurisdiction` is unset and nothing is applied.
 */
const siblingStub = (env: unknown, binding: string | undefined, name: string, jurisdiction?: string): SiblingStub | undefined =>
    binding === undefined ? undefined : stubByName((env as Record<string, unknown> | undefined)?.[binding], name, jurisdiction, env);

export type { SiblingStub };
export { siblingStub, stubByName };
export { RELAY_SIGNATURE_HEADER, siblingSecretOf, signSiblingBody, verifySiblingBody } from "../../../shared/relay-signature";
