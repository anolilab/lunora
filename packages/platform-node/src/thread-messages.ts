import { isLunoraError, LunoraError } from "@lunora/errors";

import type { OutboundFrame } from "./node-socket-pair";

type HeaderList = [string, string][];

/** An error as it crosses: a thrown object arrives without its class, so what the worker reads of it is carried by name. */
interface ThrownError {
    cause?: ThrownError;
    /** The code of an error that is not a `LunoraError`, such as `SQLITE_FULL`. */
    code?: string;
    /** The parts of a `LunoraError`, absent for any other error. */
    lunora?: {
        code: string;
        data?: unknown;
        docsUrl?: string;
        hint?: unknown;
        internal?: Record<string, unknown>;
        status: number;
        title?: string;
        why?: string;
    };
    message: string;
    name: string;
    stack?: string;
}

/** A body that is complete, or the id of the stream that carries it. */
type Body = { stream: number } | { whole: string };

/**
 * `call` to `closed` are the calls and their bodies; `accepted` to `written` are the sockets, whose ids the thread holding the
 * shard gives out. `control` carries what the threads tell each other about starting and stopping.
 */
type Message =
    | { binding: string; body?: Body; headers: HeaderList; id: number; key: string; kind: "call"; method: string; url: string }
    | { body?: Body; headers: HeaderList; id: number; kind: "head"; socket?: number; status: number; statusText: string }
    | { bytes: Uint8Array; kind: "chunk"; stream: number }
    | { bytes: number; kind: "read"; stream: number }
    | { code: number; kind: "closed"; reason: string; socket: number }
    | { code?: number; kind: "close"; reason?: string; socket: number }
    | { data: ArrayBuffer | string; kind: "received"; socket: number }
    | { data: OutboundFrame; kind: "frame"; sockets: number[] }
    | { data: unknown; kind: "control" }
    | { error: ThrownError; id: number; kind: "fail" }
    | { error?: ThrownError; kind: "end"; stream: number }
    | { id: number; kind: "abort" }
    | { kind: "abandon"; socket: number }
    | { kind: "attached"; socket: number }
    | { kind: "cancel"; stream: number }
    | { kind: "terminate"; socket: number }
    | { bytes: number; kind: "written"; socket: number };

/** How many causes of an error cross with it. A chain of them can be a loop. */
const MAX_CAUSES = 5;

const describeError = (error: unknown, causes: number = MAX_CAUSES): ThrownError => {
    const thrown: Error & { code?: unknown } = error instanceof Error ? error : new Error(String(error));
    const { message, name, stack } = thrown;
    const cause = causes === 0 || thrown.cause === undefined ? undefined : describeError(thrown.cause, causes - 1);

    if (!isLunoraError(error)) {
        return { cause, code: typeof thrown.code === "string" ? thrown.code : undefined, message, name, stack };
    }

    const { code, data, docsUrl, hint, internal, status, title, why } = error as LunoraError;

    try {
        return structuredClone({ cause, lunora: { code, data, docsUrl, hint, internal, status, title, why }, message, name, stack });
    } catch {
        // `data` or `internal` holds something no thread can be sent (a function, a class instance with one).
        return { cause, lunora: { code, docsUrl, status, title, why }, message, name, stack };
    }
};

const rebuildError = ({ cause: thrownCause, code: plainCode, lunora, message, name, stack }: ThrownError): Error => {
    const cause = thrownCause === undefined ? undefined : rebuildError(thrownCause);
    let error: Error;

    if (lunora === undefined) {
        error = Object.assign(new Error(message, cause === undefined ? undefined : { cause }), plainCode === undefined ? {} : { code: plainCode });
        error.name = name;
    } else {
        const { code, hint, ...options } = lunora;

        error = new LunoraError(code, message, { ...options, cause, hint: hint as LunoraError["hint"], name });
    }

    if (stack !== undefined) {
        error.stack = stack;
    }

    return error;
};

export type { Body, HeaderList, Message };
export { describeError, rebuildError };
