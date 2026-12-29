import type { DrainResult } from "../drain-deadline";

// What both listener drivers do the same way: which URL a request gets, how a response is classified and logged, and how much of
// a refused upgrade is relayed.

/** A host as it appears in a URL: an IPv6 literal such as `::1` needs brackets, `[::1]`, or the origin is not a valid URL. */
const urlHost = (host: string): string => (host.includes(":") && !host.startsWith("[") ? `[${host}]` : host);

/** A target that is a path with an optional query: not `//host`, not a backslash variant of it, and with no fragment to drop. */
const PLAIN_TARGET = /^\/(?![/\\])[^#]*$/u;

/**
 * The request URL on `origin`, built from the path and query of the request target only. An absolute-form target
 * (`GET http://evil.example/x`), a protocol-relative one (`//evil.example/x`) or a backslash variant resolves to another
 * authority, so that scheme and authority are discarded: the origin always comes from the server, never the client.
 */
const requestUrl = (target: string | undefined, origin: string): string => {
    // Appended to an origin, a plain path cannot name another authority, and whoever takes the URL parses it anyway.
    if (target !== undefined && PLAIN_TARGET.test(target)) {
        return origin + target;
    }

    const parsed = new URL(target ?? "/", origin);
    const url = new URL(origin);

    url.pathname = parsed.pathname;
    url.search = parsed.search;

    return url.href;
};

/** The method and path of a request for a log line. Never the query string: it can carry a token or a signed URL's signature. */
const describeRequest = (method: string, target: string): string => `${method} ${target.split("?", 1)[0] ?? "/"}`;

/** An event stream is endless by design, so a draining server closes it rather than waiting for it to end. */
const isEventStream = (response: Response): boolean => (response.headers.get("content-type") ?? "").toLowerCase().startsWith("text/event-stream");

// ponytail: how much of a refused body is read past the cancel before its socket is destroyed. A ceiling, not a guess at a client's size:
// raise it if a legitimate client needs more of its body read to receive the 413.
const REFUSED_BODY_DRAIN_BYTES = 1_048_576;

// ponytail: how long a refused body may keep streaming after the cancel. Same trade-off as REFUSED_BODY_DRAIN_BYTES.
const REFUSED_BODY_DRAIN_MS = 5000;

// ponytail: how much of a refused upgrade's body is relayed. A refusal is a short status message; a worker that streams more is cut off
// here rather than buffered whole per pending connection. Raise it if a legitimate refusal page outgrows it.
const REFUSAL_BODY_LIMIT_BYTES = 65_536;

/**
 * A body's chunks, read one at a time so the caller can cancel the reader midway, up to {@link REFUSAL_BODY_LIMIT_BYTES}. Past that the
 * reader is cancelled and the body truncated.
 */
const readChunks = async (reader: ReadableStreamDefaultReader<Uint8Array>, chunks: Uint8Array[] = [], total = 0): Promise<Uint8Array[]> => {
    const next = await reader.read();

    if (next.done) {
        return chunks;
    }

    const room = REFUSAL_BODY_LIMIT_BYTES - total;

    if (next.value.byteLength >= room) {
        chunks.push(next.value.subarray(0, room));
        await reader.cancel().catch(() => undefined);

        return chunks;
    }

    chunks.push(next.value);

    return readChunks(reader, chunks, total + next.value.byteLength);
};

/** The body of a refused upgrade, as much as is relayed. A client that has gone will never read it, so it is cancelled then. */
const readRefusal = async (response: Response, signal: AbortSignal): Promise<Buffer<ArrayBuffer>> => {
    const reader = response.body?.getReader();

    if (reader === undefined) {
        return Buffer.alloc(0);
    }

    const cancel = (): void => {
        reader.cancel().catch(() => undefined);
    };

    if (signal.aborted) {
        cancel();
    } else {
        signal.addEventListener("abort", cancel, { once: true });
    }

    const chunks = await readChunks(reader);

    signal.removeEventListener("abort", cancel);

    return Buffer.concat(chunks);
};

/**
 * The largest inbound WebSocket frame `ws` buffers, in bytes. Mirrors `MAX_WS_FRAME_UNITS` in
 * `@lunora/do`'s `shard-do.ts` (1Mi UTF-16 code units, not exported): a code unit is at most 4 bytes of
 * UTF-8, so every frame the engine accepts fits and anything larger is closed with 1009 before it is
 * buffered whole. Without it `ws` keeps its 100 MiB default.
 */
const MAX_INBOUND_FRAME_BYTES = 4 * 1024 * 1024;

/** What a request gets when the handler threw: the client sees a bare 500, so the log is where the error, its stack and its cause surface. */
const logHandlerFailure = (request: string, error: unknown): void => {
    // eslint-disable-next-line no-console -- see above
    console.error("[@lunora/platform-node] the fetch handler threw for %s; answered 500", request, error);
};

/** A drain that gave up on `pending`. */
const drainTimedOut = (pending: string[]): DrainResult => {
    // eslint-disable-next-line no-console -- the drain gives up on these, so the log is the only record of what was cut off
    console.error("[@lunora/platform-node] HTTP drain deadline passed with %d response(s) unfinished: %s", pending.length, pending.join(", "));

    return { failed: [], pending, timedOut: true };
};

export {
    describeRequest,
    drainTimedOut,
    isEventStream,
    logHandlerFailure,
    MAX_INBOUND_FRAME_BYTES,
    readRefusal,
    REFUSED_BODY_DRAIN_BYTES,
    REFUSED_BODY_DRAIN_MS,
    requestUrl,
    urlHost,
};
