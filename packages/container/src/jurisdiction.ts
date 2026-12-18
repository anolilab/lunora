import { pinToJurisdiction, resolveJurisdiction } from "../../../shared/jurisdiction-pin";

/**
 * Cloudflare Durable Object data-residency jurisdiction. Widening union —
 * Cloudflare adds values over time.
 * @see https://developers.cloudflare.com/durable-objects/reference/data-location/
 */
type DurableObjectJurisdiction = "eu" | "fedramp" | "us";

/**
 * Return a jurisdiction-restricted view of `namespace`, or `namespace`
 * unchanged when no jurisdiction applies: the explicit one, else the one the app
 * declared on its schema; `false` opts out of the declared one. Fail-closed when the binding
 * lacks `.jurisdiction()` so a residency constraint is never silently dropped.
 *
 * Generic over the namespace shape so both the `ctx.containers` client
 * (`ContainerNamespaceLike`) and the lifecycle reporter (`ShardNamespaceLike`)
 * share one implementation — the only requirement is an optional
 * `.jurisdiction()` that returns the same namespace type.
 */
const applyJurisdiction = <N extends { jurisdiction?: (jurisdiction: DurableObjectJurisdiction) => N }>(
    namespace: N,
    jurisdiction?: DurableObjectJurisdiction | false,
    env?: unknown,
): N =>
    // The local runtime cannot pin and throws "not implemented"; development skips the pin, a deployed worker rethrows.
    // See `shared/jurisdiction-pin.ts`.
    pinToJurisdiction(namespace, resolveJurisdiction(jurisdiction), { env, label: "@lunora/container" });

export type { DurableObjectJurisdiction };
export { applyJurisdiction };
