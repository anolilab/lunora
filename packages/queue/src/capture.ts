/**
 * The dev queue catcher's capture wiring: decide whether to record consumed
 * messages (`shouldCaptureQueue`) and build the sink that persists them
 * (`createQueueCaptureSink`). The sink POSTs each processed batch to the root
 * shard's reserved `__lunora_admin__:recordQueueMessage` admin RPC — the same
 * worker→root-shard path `@lunora/mail`'s capture transport and the runtime's
 * auth-event recorder use — so the studio's Queues panel shows one unified
 * consumed-message log.
 *
 * Runtime-agnostic and Node-safe: `env` is a plain record, the `SHARD` Durable
 * Object namespace is projected structurally, and the only I/O is `fetch` on the
 * shard stub. No `cloudflare:workers` import, so it stays unit-testable.
 */
import { LunoraError } from "@lunora/errors";

import { isDevelopmentEnvironment } from "../../../shared/dev-environment";
import type { PinJurisdiction } from "../../../shared/jurisdiction-pin";
import { pinToJurisdiction, resolveJurisdiction } from "../../../shared/jurisdiction-pin";
import type { CapturedQueueMessage, QueueCaptureSink } from "./dispatch";

/** A Worker `env` projected as a plain record (vars, secrets, and bindings are `unknown`-valued). */
type QueueEnv = Record<string, unknown>;

/** Reserved admin RPC the capture sink records a batch of consumed messages through. */
const RECORD_QUEUE_MESSAGE_OP = "__lunora_admin__:recordQueueMessage";
/** Default shard the studio's Queues panel reads the consumed-message log from (the runtime's default shard). */
const DEFAULT_ROOT_SHARD = "__root__";

/**
 * Cap on the capture-sink POST to the root shard. The sink is best-effort but
 * `dispatchQueueBatch` awaits it inline, so an unresponsive root shard would stall
 * the whole `queue()` invocation (risking the consumer's execution limit) without
 * this abort. On timeout the fetch rejects and the dispatcher swallows it.
 */
const CAPTURE_FETCH_TIMEOUT_MS = 5000;

/** Minimal structural projection of a Durable Object stub (`namespace.get(id)`) — only `fetch`. */
interface DurableObjectStubLike {
    fetch: (url: string, init?: RequestInit) => Promise<Response>;
}

/**
 * Minimal structural projection of the `SHARD` Durable Object namespace. Declared
 * structurally so `@lunora/queue` stays free of a Cloudflare / Durable Object
 * dependency. `jurisdiction` is optional so a data-residency-pinned deployment
 * records into the same jurisdictional DO the studio reads from.
 */
interface DurableObjectNamespaceLike {
    get: (id: unknown) => DurableObjectStubLike;
    idFromName: (name: string) => unknown;
    jurisdiction?: (jurisdiction: string) => DurableObjectNamespaceLike;
}

/** Options for {@link createQueueCaptureSink}. */
interface QueueCaptureOptions {
    /**
     * Pin the consumed-message log to a Cloudflare data-residency jurisdiction (match the worker's `jurisdiction`).
     * Omit it to follow the jurisdiction the app declared on its schema; `false` keeps the un-pinned namespace.
     */
    jurisdiction?: string | false;
    /** Shard the consumed-message log lives on; override if the worker sets a custom `defaultShardKey`. */
    rootShard?: string;
}

/**
 * Whether consumed queue messages should be captured into the studio's log.
 * Explicit `LUNORA_QUEUE_CAPTURE` (`"1"`/`"true"` vs `"0"`/`"false"`) always wins;
 * unset, capture is on only in a development environment. Mirrors
 * `@lunora/mail`'s `shouldCaptureMail` so mail and queue dev capture toggle the
 * same way.
 */
const shouldCaptureQueue = (env: QueueEnv): boolean => {
    const flag = env["LUNORA_QUEUE_CAPTURE"];

    if (typeof flag === "string") {
        const normalized = flag.toLowerCase();

        if (normalized === "1" || normalized === "true") {
            return true;
        }

        if (normalized === "0" || normalized === "false") {
            return false;
        }

        // Any other value (e.g. "yes", "on", a typo, or the EMPTY STRING that
        // wrangler supplies for a declared-but-unset var) is NOT an explicit
        // override — fall through to environment detection rather than silently
        // forcing capture off. This branch is the whole difference the docblock
        // above claimed and did not have: mail warns and falls back, while queue
        // returned false, so dev capture went quietly dark and the studio's
        // Queues panel showed nothing consumed with no reason given.
        // eslint-disable-next-line no-console -- surface a likely-misconfigured flag rather than swallowing it
        console.warn(
            `@lunora/queue: unrecognized LUNORA_QUEUE_CAPTURE value "${flag}" — expected "1"/"true" or "0"/"false"; falling back to environment detection.`,
        );
    }

    // Every set environment var must name development, as for mail: a production deploy that also carries a
    // leftover `NODE_ENV=development` would otherwise capture its real messages into the studio log.
    return isDevelopmentEnvironment(env);
};

/**
 * Whether the "capture has nowhere to record" warning has already been emitted in this isolate, so a
 * consumer that runs constantly says it once rather than once per batch.
 */
let warnedNoCaptureTarget = false;

/**
 * Build the {@link QueueCaptureSink} that records a processed batch into the
 * studio's root-shard consumed-message log via the reserved `recordQueueMessage`
 * admin RPC. Best-effort by contract: without the `SHARD` binding or
 * `LUNORA_ADMIN_TOKEN` it no-ops, and `dispatchQueueBatch` swallows a
 * rejection, so capture never changes delivery semantics.
 */
const createQueueCaptureSink = (env: QueueEnv, options: QueueCaptureOptions = {}): QueueCaptureSink => {
    const rootShard = options.rootShard ?? DEFAULT_ROOT_SHARD;

    return async (messages: CapturedQueueMessage[]): Promise<void> => {
        if (messages.length === 0) {
            return;
        }

        const binding = env["SHARD"] as DurableObjectNamespaceLike | undefined;
        // An empty token (a blank `.dev.vars` line) can authenticate nothing, so it counts as missing.
        const adminToken = typeof env["LUNORA_ADMIN_TOKEN"] === "string" && env["LUNORA_ADMIN_TOKEN"] !== "" ? env["LUNORA_ADMIN_TOKEN"] : undefined;

        if (binding === undefined || adminToken === undefined) {
            if (!warnedNoCaptureTarget) {
                warnedNoCaptureTarget = true;
                // eslint-disable-next-line no-console -- one-time misconfiguration warning, as mail gives for the same case
                console.warn(
                    "@lunora/queue: capturing consumed messages but there is nowhere to record them — the `SHARD` binding and/or `LUNORA_ADMIN_TOKEN` is missing, so the studio Queues panel stays empty. Set both, or set LUNORA_QUEUE_CAPTURE=0 to stop capturing.",
                );
            }

            return;
        }

        // Fail closed on a configured-but-unsupported jurisdiction (mirrors
        // `@lunora/mail`'s `applyJurisdiction` and the runtime shard resolver): never
        // silently record message bodies outside a requested residency boundary, and
        // never split the write from the jurisdiction-scoped namespace the studio
        // reads through. `dispatchQueueBatch` swallows this throw, so capture no-ops.
        //
        // The exception is development: the local runtime cannot pin and throws "not
        // implemented", so the message is recorded un-pinned (see `shared/jurisdiction-pin.ts`).
        const namespace = pinToJurisdiction(binding, resolveJurisdiction(options.jurisdiction as PinJurisdiction | false | undefined), {
            env,
            label: "@lunora/queue",
        });

        const stub = namespace.get(namespace.idFromName(rootShard));

        // Bound the inline capture write so a slow/unresponsive root shard can't hold
        // the consumer open indefinitely (see CAPTURE_FETCH_TIMEOUT_MS).
        const controller = new AbortController();
        const timeout = setTimeout(() => {
            controller.abort();
        }, CAPTURE_FETCH_TIMEOUT_MS);

        try {
            const response = await stub.fetch("https://shard.internal/rpc", {
                body: JSON.stringify({ args: { messages }, functionPath: RECORD_QUEUE_MESSAGE_OP }),
                headers: { authorization: `Bearer ${adminToken}`, "content-type": "application/json" },
                method: "POST",
                signal: controller.signal,
            });

            if (!response.ok) {
                // Surface the failure (the dispatcher logs it): a silent 401 from a
                // stale/rotated LUNORA_ADMIN_TOKEN or a shard-side 500 is otherwise
                // indistinguishable from success, leaving the studio Queues panel
                // mysteriously empty. Read the body first so it's consumed (an
                // unconsumed response body triggers a workerd runtime warning) and
                // feeds a diagnostic; `dispatchQueueBatch` swallows the throw, so
                // delivery semantics stay unchanged.
                const detail = await response.text().catch(() => "");

                throw new LunoraError(
                    "INTERNAL",
                    `@lunora/queue: capture write to the root shard failed (${String(response.status)} ${response.statusText})${detail === "" ? "" : `: ${detail}`}`,
                );
            }

            // Consume the success body too — an unread response body is a workerd
            // anti-pattern (it warns at runtime); the admin RPC result is unused.
            await response.body?.cancel();
        } finally {
            clearTimeout(timeout);
        }
    };
};

export { createQueueCaptureSink, shouldCaptureQueue };
export type { QueueCaptureOptions, QueueEnv };
