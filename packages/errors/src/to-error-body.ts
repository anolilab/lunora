/**
 * The single builder for the client-facing error envelope body — the one place
 * the wire redaction posture lives. Every transport edge (the runtime HTTP
 * mapper, the Durable Object RPC mapper, the WS/SSE streaming frames, and the
 * shape-subscription frames) calls this so the invariant "an internal-coded or
 * unrecognized error never echoes its message" holds identically everywhere,
 * instead of being re-derived (and drifting) per edge.
 */
import { isInternalCode } from "./catalog";
import { resolveDocumentationUrl } from "./documentation-url";
import { isLunoraError } from "./guards";
import type { ErrorHint } from "./hints";
import { resolveHint } from "./hints";

/**
 * The status an error response may carry. `new Response(body, { status })` throws a
 * `RangeError` outside 200-599 and a `TypeError` for a null-body status, so an error
 * built with a custom status of `700` or `204` would lose its coded body to the
 * platform's error page. Anything that is not an integer in 400-599 answers 500.
 * Normalised here rather than in the `LunoraError` constructor, because throwing
 * while an error is being constructed would hide the error being reported.
 */
const toErrorStatus = (status: number): number => (Number.isInteger(status) && status >= 400 && status <= 599 ? status : 500);

/** The client-facing error envelope body. */
export interface ErrorBody {
    code: string;
    /** Set when a mutation failed after its writes committed: the call must not be repeated. */
    committed?: true;
    data?: unknown;
    docsUrl?: string;
    hint?: ErrorHint;
    message: string;
    /** Short human explanation of the cause (a sibling of `hint`). Only on a non-redacted body. */
    why?: string;
}

export interface ToErrorBodyOptions {
    /**
     * Wire-encode a `LunoraError`'s structured `data` for the client (so a
     * `bigint`/`bytes` inside it survives). Omit to drop `data` from the body.
     */
    encodeData?: (data: unknown) => unknown;
    /** Code for an unrecognized (non-`LunoraError`) throw. Default `"INTERNAL"`. */
    fallbackCode?: string;
    /** Message sent when the error is redacted (internal-coded or unrecognized). Default `"Internal error"`. */
    redactedMessage?: string;
}

export interface ToErrorBodyResult {
    body: ErrorBody;
    /** True when the message was redacted — the caller should log the raw error server-side. */
    redacted: boolean;
    /** HTTP/RPC status. */
    status: number;
}

/**
 * Turn a thrown value into an {@link ErrorBody} + status, applying the redaction
 * invariant. A `LunoraError` with a non-internal code is echoed with its
 * `message`, resolved `hint`, resolved `docsUrl`, and (when `encodeData` is given) its
 * `data`. An internal-coded `LunoraError` keeps its `code`/`status` but its
 * message is replaced with `redactedMessage`. Anything else becomes a generic
 * `fallbackCode`/500. When `redacted` is `true`, log the raw error server-side.
 */
export const toErrorBody = (error: unknown, options: ToErrorBodyOptions = {}): ToErrorBodyResult => {
    const redactedMessage = options.redactedMessage ?? "Internal error";
    // Kept on a redacted body too: it says nothing about the failure, only that the write is durable.
    const committed = (error as { committed?: unknown } | null | undefined)?.committed === true ? { committed: true as const } : {};

    if (isLunoraError(error)) {
        if (isInternalCode(error.code)) {
            return { body: { code: error.code, message: redactedMessage, ...committed }, redacted: true, status: toErrorStatus(error.status) };
        }

        const body: ErrorBody = { code: error.code, message: error.message, ...committed };

        if (error.data !== undefined && options.encodeData !== undefined) {
            body.data = options.encodeData(error.data);
        }

        const hint = resolveHint({ code: error.code, hint: error.hint, message: error.message });

        if (hint !== undefined) {
            body.hint = hint;
        }

        const documentationUrl = resolveDocumentationUrl(error);

        if (documentationUrl !== undefined) {
            body.docsUrl = documentationUrl;
        }

        if (typeof error.why === "string") {
            body.why = error.why;
        }

        // `internal` is deliberately never copied: it is operator-only context for
        // observability sinks, and this function is the single client-facing seam.
        return { body, redacted: false, status: toErrorStatus(error.status) };
    }

    return { body: { code: options.fallbackCode ?? "INTERNAL", message: redactedMessage, ...committed }, redacted: true, status: 500 };
};
