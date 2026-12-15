import { pinToJurisdiction } from "../../../shared/jurisdiction-pin";
import type { DurableObjectJurisdiction, DurableObjectNamespaceLike } from "./types";

/**
 * Return a jurisdiction-restricted view of `namespace`, or `namespace`
 * unchanged when no jurisdiction is configured.
 *
 * Fail-closed: if a jurisdiction is requested but the binding does not expose
 * `.jurisdiction()`, throw rather than silently routing to the un-pinned global
 * namespace — dropping a residency constraint would let durable timer state
 * land outside the compliance boundary the caller asked for.
 *
 * The one exception is the local development runtime, which cannot pin at all
 * and throws "not implemented" instead; see `shared/jurisdiction-pin.ts`.
 */
const applyJurisdiction = (namespace: DurableObjectNamespaceLike, jurisdiction?: DurableObjectJurisdiction, env?: unknown): DurableObjectNamespaceLike =>
    pinToJurisdiction(namespace, jurisdiction, { env, label: "@lunora/scheduler" });

export default applyJurisdiction;
