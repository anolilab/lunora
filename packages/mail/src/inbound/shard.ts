/**
 * Structural projections of the `SHARD` Durable Object namespace + one shard
 * stub, shared by the inbound dispatcher. Mirrors the shapes the outbound dev
 * capture sink uses (`packages/mail/src/from-env.ts`) so inbound dispatch routes
 * a parsed message into a Lunora function over the exact same admin-RPC-over-shard
 * path — without importing any Cloudflare types into `@lunora/mail`.
 */
import { LunoraError } from "@lunora/errors";
import { encodeWire } from "@lunora/wire";

import { getAppJurisdiction } from "../../../../shared/app-jurisdiction";
import { pinToJurisdiction } from "../../../../shared/jurisdiction-pin";

/** Default shard the runtime routes admin RPC (captured mail, inbound dispatch) through. */
const DEFAULT_ROOT_SHARD = "__root__";

/** Structural projection of one shard stub — only `fetch` returning a Fetch-`Response`-like object. */
interface ShardStubLike {
    fetch: (
        input: string,
        init?: { body?: string; headers?: Record<string, string>; method?: string },
    ) => Promise<{ json: () => Promise<unknown>; ok?: boolean; status?: number }>;
}

/**
 * Cloudflare Durable Object data-residency jurisdiction. Widening union —
 * Cloudflare adds values over time.
 * @see https://developers.cloudflare.com/durable-objects/reference/data-location/
 */
type DurableObjectJurisdiction = "eu" | "fedramp" | "us";

/** Structural projection of the `SHARD` Durable Object namespace. */
interface ShardNamespaceLike {
    get: (id: unknown) => ShardStubLike;
    idFromName: (name: string) => unknown;

    /**
     * Derive a jurisdiction-restricted subnamespace. Optional because older
     * workers-types releases (and test doubles) may not expose it.
     */
    jurisdiction?: (jurisdiction: DurableObjectJurisdiction) => ShardNamespaceLike;
}

/**
 * Return a jurisdiction-restricted view of `namespace`, or `namespace`
 * unchanged when no jurisdiction applies. The jurisdiction is the explicit
 * `jurisdiction` argument, else the one the app declared on its schema (the
 * generated worker records it, see `shared/app-jurisdiction.ts`), so mail lands
 * in the same pinned shards as the rest of the app without being told.
 *
 * Fail-closed: an explicit jurisdiction that contradicts the app's throws, and so
 * does a binding without `.jurisdiction()`, so a residency constraint is never
 * silently dropped.
 */
const applyJurisdiction = (namespace: ShardNamespaceLike, jurisdiction?: DurableObjectJurisdiction, env?: unknown): ShardNamespaceLike => {
    const appJurisdiction = getAppJurisdiction();

    if (jurisdiction !== undefined && appJurisdiction !== undefined && jurisdiction !== appJurisdiction) {
        throw new TypeError(
            `@lunora/mail: jurisdiction "${jurisdiction}" contradicts the app's declared jurisdiction "${appJurisdiction}" — drop the option; mail follows the schema's \`.jurisdiction()\``,
        );
    }

    const effective = jurisdiction ?? appJurisdiction;

    if (effective === undefined) {
        return namespace;
    }

    // The local runtime cannot pin and throws "not implemented"; development skips the pin, a deployed worker rethrows.
    // See `shared/jurisdiction-pin.ts`.
    return pinToJurisdiction(namespace, effective, { env, label: "@lunora/mail" });
};

/** Options for {@link postShardRpc}. */
interface PostShardRpcOptions {
    /** Admin bearer authorizing the shard RPC. */
    adminToken: string;
    /** The RPC envelope; `args` is wire-encoded on the way out, the rest is sent as plain JSON. */
    envelope: { args: unknown; functionPath: string; shardKey?: string };
    /** Diagnostic prefix for failure errors (e.g. the caller + target function). */
    label: string;
    /** Shard the RPC targets. */
    shardKey: string;
}

/**
 * POST an RPC envelope to a shard stub over the shared admin-RPC-over-shard path
 * — the single owner of the `https://shard.internal/rpc` URL, the admin bearer
 * headers, the `response.ok` check, and the `{ error }` envelope check. Both the
 * inbound dispatcher (`handler.ts`) and the outbound dev capture sink
 * (`from-env.ts`) call through here so the two paths cannot drift.
 *
 * `namespace` is already scoped by {@link applyJurisdiction}: the callers resolve
 * the jurisdiction themselves, so a residency misconfiguration is a separate
 * failure from a shard RPC that did not go through.
 *
 * Throws a {@link LunoraError} on a non-2xx response or an error envelope
 * (labelled with `options.label`); returns the parsed JSON body otherwise.
 */
const postShardRpc = async (namespace: ShardNamespaceLike, options: PostShardRpcOptions): Promise<unknown> => {
    const stub = namespace.get(namespace.idFromName(options.shardKey));
    const response = await stub.fetch("https://shard.internal/rpc", {
        // The shard wire-decodes `args`, and they carry attacker-controlled mail
        // content: unencoded, an array shaped like a wire tag (say a `to` list)
        // would reach the target function as a bigint, Date or bytes. Encoding
        // escapes such arrays, so the function receives exactly what was sent.
        // Absent args stay absent: the shard reads a missing `args` as `{}`, but an encoded `undefined` as no object.
        body: JSON.stringify({ ...options.envelope, args: options.envelope.args === undefined ? undefined : encodeWire(options.envelope.args) }),
        headers: {
            authorization: `Bearer ${options.adminToken}`,
            "content-type": "application/json",
            // Marks the dispatch trusted server-initiated, exactly as the runtime's
            // scheduler/cron path does. The shard's `/rpc` never inspects the bearer
            // for a user function, so without this header the call is shaped like an
            // anonymous browser RPC: an `internalAction`/`internalMutation` target
            // answers FUNCTION_NOT_FOUND. Both callers here run inside the Worker's
            // trust boundary and already hold the admin token; the header is never
            // copied off an inbound request (the runtime strips a client-sent copy).
            "x-lunora-system": "1",
        },
        method: "POST",
    });

    // A shard stub returns a Fetch `Response`; treat a non-2xx as a failure.
    if (response.ok === false) {
        throw new LunoraError("INTERNAL", `${options.label} failed (HTTP ${String(response.status ?? "?")}).`);
    }

    const body: unknown = await response.json();

    // …and an `{ error }` envelope in a 2xx body as a failure too.
    if (typeof body === "object" && body !== null && "error" in body) {
        const { error } = body as { error?: unknown };

        if (error !== undefined && error !== null) {
            throw new LunoraError("INTERNAL", `${options.label} returned an error: ${JSON.stringify(error)}`);
        }
    }

    return body;
};

export { applyJurisdiction, DEFAULT_ROOT_SHARD, postShardRpc };
export type { DurableObjectJurisdiction, ShardNamespaceLike, ShardStubLike };
