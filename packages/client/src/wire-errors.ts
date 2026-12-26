import type { LunoraErrorCode } from "@lunora/errors";
import { getCatalogEntry, LunoraError } from "@lunora/errors";
import { decodeWire } from "@lunora/wire";

import { getRetryAfterMs, TransportError } from "./errors";
import frameDataOption from "./frame-data";
import frameDocumentationUrlOption from "./frame-documentation-url";
import frameHintOption from "./frame-hint";
import type { SubscriptionError } from "./subscription";
import type { ServerErrorMessage } from "./types";

/**
 * Parse a `Retry-After` header into milliseconds. RFC 9110 defines TWO forms and
 * a proxy in front of the worker sends the one the runtime's own REST limiter
 * never does: `delta-seconds`, or an HTTP-date.
 *
 * `undefined` when the header is absent, unparseable, or already in the past —
 * an unusable hint has to read as NO hint (the caller then backs off on its own),
 * never as `NaN`, which every downstream comparison silently answers `false` to
 * and which would ride into `data.retryAfterMs` for an app to render. A date is
 * only clamped at the bottom here; the top is `replayRetryDelayMs`'s job,
 * which bounds both forms alike so an absurd date cannot strand the queue.
 */
const retryAfterHeaderMs = (header: null | string): number | undefined => {
    if (header === null) {
        return undefined;
    }

    const seconds = Number(header);

    if (Number.isFinite(seconds)) {
        return seconds > 0 ? seconds * 1000 : undefined;
    }

    const at = Date.parse(header);

    if (Number.isNaN(at)) {
        return undefined;
    }

    const delta = at - Date.now();

    return delta > 0 ? delta : undefined;
};

/**
 * The `data` an error should carry once a `Retry-After` response header is
 * folded in as `data.retryAfterMs` — the ONE channel a retry hint travels on.
 * `undefined` when the header adds nothing, so the caller leaves the error
 * untouched.
 *
 * The runtime's REST limiter sends whole seconds in the header where an
 * application limiter puts milliseconds in the error envelope's `data`. This
 * normalises the header form into the envelope form at the response boundary, so
 * `data.retryAfterMs` is the only place anything downstream has to look —
 * including `@lunora/client`'s public {@link getRetryAfterMs}, which an app calls
 * to render "try again in N seconds" and which never saw the header form.
 *
 * An envelope hint the server actually sent wins: it is the limiter's own
 * number, where the header is rounded to whole seconds. A non-object `data` is
 * left alone rather than overwritten — losing an unusual payload is worse than
 * losing a hint.
 */
const retryAfterData = (error: { data?: unknown }, header: null | string): Record<string, unknown> | undefined => {
    const hint = retryAfterHeaderMs(header);

    if (hint === undefined || getRetryAfterMs(error) !== undefined) {
        return undefined;
    }

    if (error.data === undefined) {
        return { retryAfterMs: hint };
    }

    return typeof error.data === "object" && error.data !== null && !Array.isArray(error.data)
        ? { ...(error.data as Record<string, unknown>), retryAfterMs: hint }
        : undefined;
};

/**
 * The envelope's `why`, as an own property to spread onto a thrown error. Absent unless the
 * envelope carries a string, so an error never has a `why` key whose value is undefined.
 */
const whyProperty = (envelope: { why?: string }): { why?: string } => (envelope.why === undefined ? {} : { why: envelope.why });

/**
 * The `{ code, message, data?, … }` envelope a response carries, or `undefined`
 * when it carries none.
 *
 * `protocol/README.md` §4.2: only an OBJECT in the `error` slot is an envelope.
 * A proxy's `{"error": "bad gateway"}` page, a `{"error": null}`, an array — the
 * key is present and there is no verdict in it, so the response is classified by
 * HTTP status like a body with no `error` key at all (`unparseableResponseError`), never read as one.
 *
 * That matters past the crash an unchecked read produces: an uncoded `Error` is
 * what `LunoraClient.settleWholeBatchError` rejects a whole chunk of durable
 * writes on, where the same response classified as transport re-queues them. All
 * eight `sdks/*` ports narrow the slot this way and are held to
 * `responseTransportError` in `protocol/fixtures/rpc.json`; so is this one.
 */

const errorEnvelopeOf = (
    body: unknown,
): { code?: string; data?: unknown; docsUrl?: string; hint?: string | string[]; message?: string; why?: string } | undefined => {
    const slot = (body as RpcEnvelopeBody | null | undefined)?.error;

    if (typeof slot !== "object" || slot === null || Array.isArray(slot)) {
        return undefined;
    }

    // `why` is typed as a string on the wire, so a malformed one is dropped rather than passed on.
    const { why, ...rest } = slot as { why?: unknown };

    return typeof why === "string" ? { ...rest, why } : rest;
};

/**
 * The failure a BATCH SLOT whose `error` slot holds no envelope arrives as.
 *
 * A slot carries no HTTP status of its own, so there is no
 * `unparseableResponseError` verdict to reach for: nothing readable came
 * back about this entry, which is the same position as a slot the server never
 * returned at all, and §4.3 retries that one. A {@link TransportError} is how
 * the replay classifier spells "no verdict, keep the write".
 */
const unreadableSlotError = (): TransportError => new TransportError("LunoraClient: batch slot carried no error envelope");

/**
 * A §4.2 / §4.3 response body as it ARRIVES — every slot optional, and `error`
 * `unknown`, because the sender is a peer and a proxy sits between.
 *
 * The exported `RpcResponseBody` is the union the protocol documents, and
 * `"error" in body` narrows it — which is exactly how seven read sites came to
 * hand a slot no one had checked was an object to `reconstructError`.
 */
type RpcEnvelopeBody = { commitCursor?: number; error?: unknown; lastMutationId?: number; result?: unknown };

/**
 * A server `error` frame, read once. The server uses two shapes (top-level fields, or a nested `error` envelope), and
 * every handler of a refusal wants the same few facts out of it, so they are narrowed here and nowhere else.
 */
interface ErrorFrame {
    /** What a subscriber's `onError` receives, less the message: the code, hint, docs link and `why` the frame carried, each only when well formed. */
    details: Omit<SubscriptionError, "message">;
    /** The frame's own message (the top-level one, else the envelope's), when it has one. */
    message: string | undefined;
    /** Whether it is the per-socket frame budget's refusal, which is re-sent a bounded number of times. */
    rateLimited: boolean;
    /** The server's retry hint, when it is a finite number. */
    retryAfterMs: number | undefined;
}

/** Narrow a server `error` frame into an {@link ErrorFrame}. */
const parseErrorFrame = (frame: ServerErrorMessage): ErrorFrame => {
    const body = frame.error as
        | { code?: unknown; data?: unknown; docsUrl?: unknown; hint?: unknown; message?: unknown; retryAfterMs?: unknown; why?: unknown }
        | undefined;
    const retryAfterMs = body?.retryAfterMs;

    return {
        details: {
            ...(typeof body?.code === "string" ? { code: body.code } : {}),
            ...frameDataOption(body?.data),
            ...frameHintOption(body?.hint),
            ...frameDocumentationUrlOption(body?.docsUrl),
            ...(typeof body?.why === "string" ? { why: body.why } : {}),
        },
        message: [frame.message, body?.message].find((text): text is string => typeof text === "string"),
        rateLimited: body?.code === "TOO_MANY_FRAMES",
        retryAfterMs: typeof retryAfterMs === "number" && Number.isFinite(retryAfterMs) ? retryAfterMs : undefined,
    };
};

/** Build a coded `Error` from a stream-scoped server `error` frame, keeping the server's `why` explanation. */
const buildStreamError = ({ details: { code, docsUrl, hint, why }, message, retryAfterMs }: ErrorFrame): Error => {
    const text = message ?? "stream error";
    // The wire carries no status; passing one keeps this rebuild from warning about the code.
    const error: Error & { why?: string } =
        code === undefined
            ? new Error(text)
            : new LunoraError(code, text, {
                  // Where `getRetryAfterMs` reads a refusal's retry hint, so a rate-limited stream keeps the server's.
                  ...(retryAfterMs === undefined ? {} : { data: { retryAfterMs } }),
                  docsUrl,
                  hint,
                  status: getCatalogEntry(code)?.status ?? 500,
              });

    if (why !== undefined) {
        error.why = why;
    }

    return error;
};

/**
 * Build a `SubscriptionError` from a subscription-scoped server `error`
 * frame, so an `onError` consumer can branch on a coded rejection instead of
 * only seeing the human message.
 */
const buildSubscriptionError = ({ details, message }: ErrorFrame): SubscriptionError => {
    return { message: message ?? "subscription error", ...details };
};

/** The `Symbol.for` key `@lunora/mcp` reads to tell a server verdict from a caller's own error. */
const SERVER_VERDICT = Symbol.for("lunora.serverVerdict");

/** Rebuild a thrown `Error` from a server `{ code, message, data?, hint?, docsUrl? }` envelope, wire-decoding `data` so `bigint`/`bytes` inside it survive. */
const reconstructError = (errorBody: {
    code?: string;
    committed?: unknown;
    data?: unknown;
    docsUrl?: string;
    hint?: string | string[];
    message?: string;
    why?: string;
}): LunoraClientError => {
    const error = new Error(errorBody.message ?? "request failed") as LunoraClientError;

    error.code = errorBody.code;
    // Marks the server's own verdict. A plain `Error` with a catalog code is otherwise
    // indistinguishable from one a caller threw, and only the server's message is safe to forward.
    (error as unknown as Record<symbol, unknown>)[SERVER_VERDICT] = true;

    if (errorBody.committed === true) {
        error.committed = true;
    }

    // Guarded: a `data` the codec refuses is dropped, and the envelope stays the
    // server's coded verdict. Thrown bare, the codec's own exception replaced the
    // coded error — codeless, so a replay classified it as transport and re-sent
    // the write forever, and inside a batch demux it abandoned every later slot.
    if (errorBody.data !== undefined) {
        try {
            error.data = decodeWire(errorBody.data);
        } catch {
            // Dropped: see above.
        }
    }

    if (errorBody.hint !== undefined) {
        error.hint = errorBody.hint;
    }

    if (errorBody.docsUrl !== undefined) {
        error.docsUrl = errorBody.docsUrl;
    }

    if (typeof errorBody.why === "string") {
        error.why = errorBody.why;
    }

    return error;
};

/**
 * A response's headers as a plain read-only record, keys lowercased (the `Headers`
 * iterator yields lowercase names). Built once per error, so the caller's `Headers`
 * object is never retained. `set-cookie` is left out: it is a session credential the
 * browser stores for itself, and nothing a caller does with the error needs it.
 */
const responseHeadersRecord = (responseHeaders: Headers): Readonly<Record<string, string>> =>
    Object.freeze(Object.fromEntries([...responseHeaders].filter(([name]) => name !== "set-cookie")));

/** Attach the reply's headers to an error about to be thrown, non-enumerable like `internal`. */
const withResponseHeaders = <T extends Error>(error: T, responseHeaders: Headers): T =>
    Object.defineProperty(error, "headers", { value: responseHeadersRecord(responseHeaders) });

/**
 * Rebuild a thrown `Error` from a server `{ error }` envelope (`reconstructError`)
 * with any `Retry-After` response header folded into `data.retryAfterMs` — the ONE
 * channel a retry hint travels on, and the only one the public `getRetryAfterMs`
 * reads. The runtime's REST limiter sends its hint as the header (whole seconds)
 * where an application limiter puts milliseconds in the envelope, so both replay
 * paths normalise it here rather than each in their own way.
 *
 * The response's headers ride along as `headers` (see {@link responseHeadersRecord}).
 */
const reconstructErrorWithRetryAfter = (
    errorBody: { code?: string; data?: unknown; docsUrl?: string; hint?: string | string[]; message?: string },
    responseHeaders: Headers,
): LunoraClientError => {
    const error = reconstructError(errorBody);
    const data = retryAfterData(error, responseHeaders.get("retry-after"));

    if (data !== undefined) {
        error.data = data;
    }

    return withResponseHeaders(error, responseHeaders);
};

/**
 * The error a replayed batch slot carrying an `{ error }` body settles or
 * re-queues on: the envelope it carries, or `unreadableSlotError` when the
 * slot holds no envelope to read a verdict out of (§4.2).
 */
const slotError = (inner: { error?: unknown }): LunoraClientError => {
    const envelope = errorEnvelopeOf(inner);

    // The cast spans one slot: `@lunora/errors` types `hint` as a READONLY
    // string array and this module's public `LunoraClientError` as a mutable
    // one. A `TransportError` never sets it, so nothing crosses the gap.
    return envelope === undefined ? (unreadableSlotError() as LunoraClientError) : reconstructError(envelope);
};

/**
 * An `Error` carrying the server's machine-readable `code` and (for a
 * `LunoraError`) structured `data`, plus an optional actionable `hint` (Markdown)
 * and `docsUrl` resolved from the central error catalog. The client's public
 * error contract for RPC/batch failures — a UI can render `hint`/`docsUrl` to
 * tell the user how to fix the error. The `(string & {})` arm keeps
 * forward-compat/unknown server codes assignable without losing autocomplete on
 * the known `LunoraErrorCode` union.
 */
type LunoraClientError = Error & {
    code?: LunoraErrorCode | (string & {});

    /**
     * The mutation committed before this error: do not run it again. Set when a job it scheduled was
     * refused for good after the commit.
     */
    committed?: true;
    data?: unknown;
    docsUrl?: string;

    /**
     * The headers of the reply this error came from. Set by the RPC, batch and replay paths; absent on
     * a failure with no reply (a `fetch` that rejected, a timeout) and on the admin and stream paths.
     */
    headers?: Readonly<Record<string, string>>;
    hint?: string | string[];
    why?: string;
};

/** Errors {@link undecodableResultError} minted — recognised by identity, never by a code a peer could also send. */
const undecodableResults = new WeakSet<Error>();

/**
 * The error a SUCCESSFUL reply is reported as when its `result` does not
 * decode. The write it answers has committed — the server said so — so a
 * replay must settle it rather than classify it: left codeless it read as a
 * transport failure and replayed forever (the same reply every time), and
 * thrown out of a batch demux it abandoned every later slot for the session.
 */
const undecodableResultError = (cause: unknown): LunoraError => {
    const error = new LunoraError(
        "WIRE_DECODE_FAILED",
        `LunoraClient: the call succeeded but its result could not be decoded (a mutation has still committed) — ${cause instanceof Error ? cause.message : String(cause)}`,
        { cause },
    );

    undecodableResults.add(error);

    return error;
};

/** Whether `error` reports a committed reply whose result did not decode (see {@link undecodableResultError}). */
const isUndecodableResult = (error: unknown): error is LunoraError => error instanceof Error && undecodableResults.has(error);

export {
    buildStreamError,
    buildSubscriptionError,
    errorEnvelopeOf,
    isUndecodableResult,
    parseErrorFrame,
    reconstructError,
    reconstructErrorWithRetryAfter,
    responseHeadersRecord,
    retryAfterData,
    retryAfterHeaderMs,
    slotError,
    undecodableResultError,
    unreadableSlotError,
    whyProperty,
    withResponseHeaders,
};
export type { ErrorFrame, LunoraClientError, RpcEnvelopeBody };
