import type { StreamIterable } from "@lunora/client";

import { consumeStream as consumeIterable } from "../../../shared/consume-stream";

/** The lifecycle of a stream the hook is observing. */
type UseStreamStatus = "complete" | "error" | "idle" | "streaming";

interface StreamState<T> {
    chunks: T[];
    error: Error | undefined;
    status: UseStreamStatus;
}

type StreamAction<T> = { chunk: T; type: "chunk" } | { type: "complete" } | { error: Error; type: "error" } | { type: "reset" } | { type: "start" };

/** Shared lifecycle reducer for `useStream` (WS procedure streams) and `useHttpStream` (HTTP-SSE route streams). */
const streamReducer = function <T>(state: StreamState<T>, action: StreamAction<T>): StreamState<T> {
    switch (action.type) {
        case "chunk": {
            // Append immutably so consumers comparing by identity see a change.
            return { chunks: [...state.chunks, action.chunk], error: undefined, status: "streaming" };
        }
        case "complete": {
            return { ...state, status: "complete" };
        }
        case "error": {
            return { ...state, error: action.error, status: "error" };
        }
        case "reset": {
            return { chunks: [], error: undefined, status: "idle" };
        }
        case "start": {
            // Distinct from `chunk` so the UI can render "loading" before the
            // first frame arrives without conflating it with the idle state.
            return { ...state, status: "streaming" };
        }
        default: {
            return state;
        }
    }
};

/** Pump `iterable` into the stream reducer; see the shared `consumeStream` for the cancel / cleanup split. */
const consumeStream = function <T>(iterable: StreamIterable<T>, dispatch: (action: StreamAction<T>) => void): { cancel: () => void; cleanup: () => void } {
    return consumeIterable(iterable, {
        onChunk: (chunk) => {
            dispatch({ chunk, type: "chunk" });
        },
        onComplete: () => {
            dispatch({ type: "complete" });
        },
        onError: (error) => {
            dispatch({ error, type: "error" });
        },
    });
};

export type { StreamAction, StreamState, UseStreamStatus };
export { consumeStream, streamReducer };
