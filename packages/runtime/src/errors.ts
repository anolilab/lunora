import type { ErrorBody } from "@lunora/errors";
import { LunoraError as BaseLunoraError, toErrorBody } from "@lunora/errors";
import { decodeWire, encodeWire } from "@lunora/wire";

interface LunoraErrorBody {
    error: ErrorBody;
}

/**
 * Convert any thrown value into a JSON error response.
 *
 * Delegates the envelope + redaction to `@lunora/errors`' {@link toErrorBody} —
 * a non-internal `LunoraError` (from `@lunora/server`, this runtime, or the
 * `@lunora/do` data layer) is echoed with its `code`/`message`/`hint`/`docsUrl`/`why` and wire-encoded `data`;
 * an internal-coded error keeps its status but its message is redacted; anything
 * else becomes a generic `INTERNAL` 500. All of these share the unified shape
 * recognized by `isLunoraError`.
 */
const toErrorResponse = (error: unknown): Response => {
    const { body, redacted, status } = toErrorBody(error, {
        // As a shard's answer carries it: it is how a 429 says how long to wait. Data the codec refuses is left out, not the error.
        encodeData: (data) => {
            try {
                return encodeWire(data);
            } catch {
                return undefined;
            }
        },
        fallbackCode: "INTERNAL",
        redactedMessage: "Internal error",
    });

    if (redacted) {
        // eslint-disable-next-line no-console -- log the raw internal/unhandled error server-side; never echo it
        console.error("[lunora] internal error:", error);
    }

    return Response.json({ error: body } satisfies LunoraErrorBody, {
        headers: { "content-type": "application/json" },
        status,
    });
};

/**
 * Transport-level error for the worker entry. A thin ergonomic wrapper over the
 * shared `@lunora/errors` `LunoraError` that keeps the runtime's historical
 * `(message, { code, status })` signature — the runtime mints these with
 * dispatch-specific codes (`METHOD_NOT_ALLOWED`, `*_NOT_CONFIGURED`, …) and an
 * explicit status, so they don't need a central catalog entry. Because it is a
 * real `LunoraError`, it carries the unified wire shape and is recognized by
 * `isLunoraError` everywhere. Anything thrown that isn't a `LunoraError`
 * is mapped to a generic 500 with code `INTERNAL`.
 */
class LunoraError extends BaseLunoraError {
    public constructor(
        message: string,
        options?: {
            cause?: unknown;
            code?: string;
            data?: unknown;
            docsUrl?: string;
            hint?: string | ReadonlyArray<string>;
            internal?: Record<string, unknown>;
            status?: number;
            why?: string;
        },
    ) {
        super(options?.code ?? "INTERNAL", message, {
            cause: options?.cause,
            data: options?.data,
            docsUrl: options?.docsUrl,
            hint: options?.hint,
            internal: options?.internal,
            status: options?.status,
            why: options?.why,
        });
    }

    public toResponse(): Response {
        return toErrorResponse(this);
    }
}

/** Rebuild the `data` a shard answered: decoded from its wire form, and dropped when the codec refuses it rather than losing the error. */
const decodeAnswerData = (data: unknown): unknown => {
    try {
        return data === undefined ? undefined : decodeWire(data);
    } catch {
        return undefined;
    }
};

/**
 * The error a shard refused a call with, rebuilt on the Worker. The shard answers `{ error }` in the envelope
 * `toErrorBody` builds, at the status it chose, so the Worker rethrows that code, message, status and every field
 * of the envelope (`data`, `hint`, `why`, `docsUrl`, `committed`) rather than flattening them to `INTERNAL`. A body
 * that is not the shard's error shape keeps `INTERNAL`, but at the HTTP status when that is an error (a platform
 * 413 or 429 HTML page), else 500. `failed` words that case and `refused` the case of an envelope without a message.
 */
const errorFromShardAnswer = async (response: Response, messages: { failed: string; refused: string }): Promise<LunoraError> => {
    const fallback = new LunoraError(messages.failed, { code: "INTERNAL", status: response.status >= 400 ? response.status : 500 });

    let body: { error?: Partial<Record<keyof ErrorBody, unknown>> } | null;

    try {
        body = await response.json();
    } catch {
        return fallback;
    }

    const error = body?.error;

    if (typeof error?.code !== "string" || response.status < 400) {
        return fallback;
    }

    const rebuilt = new LunoraError(typeof error.message === "string" ? error.message : messages.refused, {
        code: error.code,
        data: decodeAnswerData(error.data),
        docsUrl: typeof error.docsUrl === "string" ? error.docsUrl : undefined,
        hint: typeof error.hint === "string" || Array.isArray(error.hint) ? (error.hint as string | string[]) : undefined,
        status: response.status,
        why: typeof error.why === "string" ? error.why : undefined,
    });

    return error.committed === true ? Object.assign(rebuilt, { committed: true as const }) : rebuilt;
};

export { errorFromShardAnswer, LunoraError, toErrorResponse };
export type { LunoraErrorBody };
