/** The two ends of a body streamed between threads (`./thread-channel`): one sends its chunks, the other reads them. */

import type { Message } from "./thread-messages";
import { describeError } from "./thread-messages";

/** Unread bytes a streamed body may have on its way to the other thread, so a slow reader slows whoever produces it. */
const STREAM_WINDOW_BYTES = 256 * 1024;

interface BodySender {
    /** The other thread reads no further. */
    cancel: () => void;
    /** Settles once the last chunk is sent, or the body failed or was cancelled. */
    done: Promise<void>;
    /** The other thread has read `bytes` more. */
    read: (bytes: number) => void;
}

/** Send `body` in chunks under the id `stream`, holding back while more than the window is unread. */
const sendBody = (stream: number, body: ReadableStream<Uint8Array>, post: (message: Message) => void): BodySender => {
    const reader = body.getReader();
    const state: { cancelled: boolean; proceed?: () => void; unread: number } = { cancelled: false, unread: 0 };
    // A call, not the field: `cancel` runs during the awaits below, which control-flow narrowing cannot see.
    const isCancelled = (): boolean => state.cancelled;

    const run = async (): Promise<void> => {
        try {
            for (;;) {
                // eslint-disable-next-line no-await-in-loop -- one chunk at a time, in order
                const { done, value } = await reader.read();

                if (isCancelled()) {
                    return;
                }

                if (done) {
                    break;
                }

                state.unread += value.byteLength;
                post({ bytes: value, kind: "chunk", stream });

                while (state.unread >= STREAM_WINDOW_BYTES && !isCancelled()) {
                    // eslint-disable-next-line no-await-in-loop -- waits until the other thread has read enough
                    await new Promise<void>((resolve) => {
                        state.proceed = resolve;
                    });
                }
            }

            post({ kind: "end", stream });
        } catch (error) {
            if (!isCancelled()) {
                post({ error: describeError(error), kind: "end", stream });
            }
        }
    };

    return {
        cancel: () => {
            state.cancelled = true;
            state.proceed?.();
            reader.cancel().catch(() => undefined);
        },
        done: run(),
        read: (bytes) => {
            state.unread -= bytes;

            if (state.unread < STREAM_WINDOW_BYTES) {
                state.proceed?.();
            }
        },
    };
};

interface BodyReceiver {
    body: ReadableStream<Uint8Array>;
    chunk: (bytes: Uint8Array) => void;
    /** Drop what is unread and have the other thread send no more. */
    discard: () => void;
    /** No chunk follows. With `error` the body fails with it once what arrived before is read. */
    end: (error?: Error) => void;
}

/** The body whose chunks arrive under the id `stream`. Each is reported back as it is read; `onCancel` hears of one nobody reads on. */
const receiveBody = (stream: number, post: (message: Message) => void, onCancel: () => void): BodyReceiver => {
    const chunks: Uint8Array[] = [];
    let ended: { error?: Error } | undefined;
    let wake: (() => void) | undefined;

    return {
        body: new ReadableStream<Uint8Array>(
            {
                cancel: () => {
                    onCancel();
                    post({ kind: "cancel", stream });
                },
                pull: async (controller) => {
                    while (chunks.length === 0 && ended === undefined) {
                        // eslint-disable-next-line no-await-in-loop -- woken by the next chunk or the end
                        await new Promise<void>((resolve) => {
                            wake = resolve;
                        });
                    }

                    const chunk = chunks.shift();

                    if (chunk !== undefined) {
                        controller.enqueue(chunk);
                        post({ bytes: chunk.byteLength, kind: "read", stream });
                    } else if (ended?.error === undefined) {
                        controller.close();
                    } else {
                        controller.error(ended.error);
                    }
                },
            },
            { highWaterMark: 0 },
        ),
        chunk: (bytes) => {
            chunks.push(bytes);
            wake?.();
        },
        discard: () => {
            chunks.length = 0;
            ended ??= { error: new Error("the request was answered before its body was read") };
            wake?.();
            onCancel();
            post({ kind: "cancel", stream });
        },
        end: (error) => {
            ended ??= { error };
            wake?.();
        },
    };
};

export type { BodyReceiver, BodySender };
export { receiveBody, sendBody };
