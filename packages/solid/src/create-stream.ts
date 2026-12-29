import type { ArgsOf, FunctionReference, ReturnOf } from "@lunora/client";
import type { Accessor } from "solid-js";
import { createSignal, onCleanup } from "solid-js";

import { consumeStream } from "../../../shared/consume-stream";
import { useLunora } from "./context";
import { trackedArgsEffect } from "./reactive-args";

/** The lifecycle of a stream the primitive is observing. */
type CreateStreamStatus = "complete" | "error" | "idle" | "streaming";

interface CreateStreamResult<T> {
    /** Force-cancel the stream and resolve the iterator. Safe to call multiple times. */
    cancel: () => void;
    /** Chunks the server has pushed so far, in arrival order. */
    chunks: Accessor<ReadonlyArray<T>>;
    error: Accessor<Error | undefined>;
    status: Accessor<CreateStreamStatus>;
}

interface CreateStreamOptions {
    /**
     * Opt into resume-on-reconnect for a stream the server declared `durable`.
     * The chunks already received are kept and the socket re-attaches to the same
     * run, so a dropped connection mid-generation continues instead of surfacing
     * `STREAM_DISCONNECTED`. Has no effect on an ephemeral stream.
     */
    durable?: boolean;
    /** Forwarded to `client.stream()` — caps the in-flight chunk buffer. */
    maxBuffer?: number;
    shardKey?: string;
}

/**
 * Subscribe to a streaming query. Returns the chunks pushed so far plus a
 * lifecycle status and a cancel function, all as accessors. Changing the
 * resolved `args` resets the stream — the previous iterator is cancelled and a
 * fresh one opens with empty `chunks`.
 *
 * `args` may be a plain value or an accessor; resolving it to `"skip"` keeps the
 * primitive mounted without opening a stream (mirrors `createSubscription`). The
 * Solid counterpart to React's `useStream`, re-expressed with signals.
 */
const createStream = <F extends FunctionReference<"stream">>(
    function_: F,
    args: ArgsOf<F> | "skip" | Accessor<ArgsOf<F> | "skip">,
    options: CreateStreamOptions = {},
): CreateStreamResult<ReturnOf<F>> => {
    const client = useLunora();

    const [chunks, setChunks] = createSignal<ReadonlyArray<ReturnOf<F>>>([]);
    const [error, setError] = createSignal<Error | undefined>(undefined);
    const [status, setStatus] = createSignal<CreateStreamStatus>("idle");

    const resolveArgs = typeof args === "function" ? (args as Accessor<ArgsOf<F> | "skip">) : () => args;

    // The live cancel handle for the currently-open stream, so a manual `cancel()`
    // and the effect's cleanup call into the same function.
    let cancelCurrent: (() => void) | undefined;

    const cancel = (): void => {
        cancelCurrent?.();
    };

    // Re-opens only when the args' content changes, so an accessor that rebuilds
    // equal args does not cancel the live stream and drop its chunks.
    trackedArgsEffect(resolveArgs, (currentArgs) => {
        // Reset for the new (or torn-down) stream.
        setChunks(() => []);
        setError(() => undefined);

        if (currentArgs === "skip") {
            setStatus("idle");

            return undefined;
        }

        setStatus("streaming");

        const { cancel: cancelIterable, cleanup } = consumeStream(
            client.stream(function_, currentArgs, { durable: options.durable, maxBuffer: options.maxBuffer, shardKey: options.shardKey }),
            {
                // Append immutably so consumers comparing by identity see a change.
                onChunk: (chunk) => setChunks((previous) => [...previous, chunk]),
                onComplete: () => setStatus("complete"),
                onError: (streamError) => {
                    setError(() => streamError);
                    setStatus("error");
                },
            },
        );

        cancelCurrent = cancelIterable;

        return () => {
            cleanup();

            if (cancelCurrent === cancelIterable) {
                cancelCurrent = undefined;
            }
        };
    });

    onCleanup(() => {
        cancel();
    });

    return { cancel, chunks, error, status };
};

export type { CreateStreamOptions, CreateStreamResult, CreateStreamStatus };
export { createStream };
