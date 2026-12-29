import type { Signal } from "@angular/core";
import { DestroyRef, inject, signal } from "@angular/core";
import type { ArgsOf, FunctionReference, LunoraClient, ReturnOf } from "@lunora/client";

import { consumeStream } from "../../../shared/consume-stream";
import { resolveLunoraClient } from "./client";
import { shouldOpenSubscription } from "./platform";

/**
 * The lifecycle of a stream the primitive is observing.
 * @experimental
 */
export type StreamStatus = "complete" | "error" | "idle" | "streaming";

/**
 * `StreamOptions` is part of the experimental `@lunora/angular` API and may change without a major version bump.
 * @experimental
 */
export interface StreamOptions {
    /** Client to bind to. Defaults to the injected `LUNORA_CLIENT`. */
    client?: LunoraClient;

    /**
     * `DestroyRef` whose `onDestroy` cancels the stream. Defaults to
     * `inject(DestroyRef)` — the calling component/service.
     */
    destroyRef?: DestroyRef;

    /**
     * Opt into resume-on-reconnect for a stream the server declared `durable`.
     * The chunks already received are kept and the socket re-attaches to the same
     * run, so a dropped connection mid-generation continues instead of surfacing
     * `STREAM_DISCONNECTED`. Has no effect on an ephemeral stream.
     */
    durable?: boolean;

    /** Forwarded to `client.stream()` — caps the in-flight chunk buffer. */
    maxBuffer?: number;

    /** Route to a specific shard when the target function is `.shardBy(...)`-partitioned. */
    shardKey?: string;
}

/**
 * `StreamResult` is part of the experimental `@lunora/angular` API and may change without a major version bump.
 * @experimental
 */
export interface StreamResult<T> {
    /** Force-cancel the stream and resolve the iterator. Safe to call multiple times. */
    cancel: () => void;

    /** Chunks the server has pushed so far, in arrival order. */
    chunks: Signal<ReadonlyArray<T>>;

    /** The stream error, or `undefined`. */
    error: Signal<Error | undefined>;

    /** The stream lifecycle. */
    status: Signal<StreamStatus>;
}

/**
 * Subscribe to a streaming query. Returns the chunks pushed so far plus a
 * lifecycle status and a `cancel` function, all as signals.
 *
 * Unlike `subscription`, which tracks the latest value, `stream` accumulates every
 * chunk the server pushes — use it for token-by-token deltas and other append-only
 * feeds. Pass `"skip"` as `args` to keep the primitive mounted without opening a
 * stream (mirrors `subscription`); the stream tears down when the owning
 * `DestroyRef` fires. Nothing opens on the Angular server platform (SSR). The
 * Angular counterpart to React's `useStream`, re-expressed with signals.
 *
 * Call from an injection context (component/service field or constructor):
 * ```ts
 * readonly tokens = stream(api.chat.liveEvents, { key: "thread-1" });
 * ```
 * @experimental
 */
export const stream = <F extends FunctionReference<"stream">>(
    reference: F,
    args: ArgsOf<F> | "skip",
    options: StreamOptions = {},
): StreamResult<ReturnOf<F>> => {
    const client = resolveLunoraClient(options.client);
    const destroyRef = options.destroyRef ?? inject(DestroyRef);
    const fromInjectionContext = options.destroyRef === undefined;

    const chunks = signal<ReadonlyArray<ReturnOf<F>>>([]);
    const error = signal<Error | undefined>(undefined);
    const status = signal<StreamStatus>("idle");

    let stopConsuming: (() => void) | undefined;

    const cancel = (): void => {
        stopConsuming?.();
    };

    // The `shouldOpenSubscription()` guard skips the stream on the Angular server
    // platform (SSR), exactly as `liveQuery`/`subscription`/`paginatedQuery` skip
    // their sockets: Angular runs field initializers during a server render, and
    // an un-gated `client.stream(...)` opens a real socket per render that no
    // `DestroyRef` on the server ever closes. `chunks` stays empty and `status`
    // stays `"idle"` until the browser render re-runs this and attaches.
    if (args !== "skip" && shouldOpenSubscription(fromInjectionContext)) {
        status.set("streaming");

        // `cleanup` (not `cancel`) so a manual cancel or a destroy stops the signal updates too.
        stopConsuming = consumeStream(client.stream(reference, args, { durable: options.durable, maxBuffer: options.maxBuffer, shardKey: options.shardKey }), {
            // Append immutably so consumers comparing by identity see a change.
            onChunk: (chunk) => {
                chunks.update((current) => [...current, chunk]);
            },
            onComplete: () => {
                status.set("complete");
            },
            onError: (streamError) => {
                error.set(streamError);
                status.set("error");
            },
        }).cleanup;
    }

    destroyRef.onDestroy(cancel);

    return { cancel, chunks: chunks.asReadonly(), error: error.asReadonly(), status: status.asReadonly() };
};
