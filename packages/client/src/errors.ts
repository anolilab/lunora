/**
 * Client-side helpers over the machine-readable `code` the worker attaches to a
 * failed RPC/batch/subscription.
 *
 * The set of codes is DERIVED from `@lunora/errors`' `ERROR_CATALOG` — the one
 * registry every `LunoraError` is minted against — rather than hand-copied. The
 * hand-copied list this replaced had drifted to 12 of the ~60 registered codes,
 * and `getErrorCode` narrows through the set, so each omission (`VALIDATION_ERROR`,
 * the code a failed args validator throws, among them) read back as `undefined`
 * with nothing to notice it. `@lunora/errors` is zero-dependency and already in
 * the client's runtime graph (`LunoraError` itself reads the catalog), so this
 * costs no extra bundle.
 */
import type { LunoraErrorCode } from "@lunora/errors";
import { ERROR_CATALOG, LunoraError } from "@lunora/errors";

const KNOWN_ERROR_CODES = new Set<string>(Object.keys(ERROR_CATALOG));

/**
 * A failure the SERVER reached no verdict on: the response carried no
 * `{ error }` envelope at all — no `fetch` implementation, a non-JSON body from
 * a proxy, a bare 5xx gateway page.
 *
 * The distinction matters because a durable write must be re-queued rather than
 * dropped, and `code` cannot carry it: these arrive as `INTERNAL`, which is also
 * what a server that DID reach a verdict sends. It used to be a `Symbol` stamped
 * on with `Object.assign` and read back through a `Record<symbol, unknown>`
 * cast, so the one classifier that knew the convention was the only reader that
 * could ever see it. As a kind, every reader can: `error instanceof
 * TransportError`.
 *
 * Still `INTERNAL` on the wire, so nothing that switches on `code` changes.
 *
 * `data` carries the structured payload such an error can still have — the
 * `{ retryAfterMs }` a `Retry-After` on the unreadable response named, which
 * {@link getRetryAfterMs} reads back and the outbox paces its retry on.
 */
class TransportError extends LunoraError {
    public constructor(message: string, data?: unknown) {
        super("INTERNAL", message, { data });
    }
}

/** Error code the server uses for optimistic-concurrency conflicts (HTTP 409). */
const CONFLICT_ERROR_CODE = "CONFLICT";

/**
 * Whether an unknown rejection is an optimistic-concurrency conflict — the
 * server lost a write race and the caller should refetch and retry (or surface
 * the conflict). Structural check on the `code` property the client attaches
 * when decoding the worker's `{ error: { code, message } }` envelope.
 */
const isConflictError = (error: unknown): error is Error & { code: "CONFLICT" } =>
    error instanceof Error && (error as Error & { code?: unknown }).code === CONFLICT_ERROR_CODE;

/**
 * Whether a rejection is an RLS/policy denial (`FORBIDDEN`, HTTP 403) — the
 * caller is authenticated but not permitted to read/write the row. The most
 * common per-call error a UI must handle in an RLS-first app.
 */
const isForbiddenError = (error: unknown): error is Error & { code: "FORBIDDEN" } =>
    error instanceof Error && (error as Error & { code?: unknown }).code === "FORBIDDEN";

/** Whether a rejection is an authentication failure (`UNAUTHORIZED`, HTTP 401) — no/invalid identity. */
const isUnauthorizedError = (error: unknown): error is Error & { code: "UNAUTHORIZED" } =>
    error instanceof Error && (error as Error & { code?: unknown }).code === "UNAUTHORIZED";

/**
 * Whether a rejection is a rate-limit denial (HTTP 429): the app's own limiter (`TOO_MANY_REQUESTS`), or a frame
 * the shard's per-socket budget kept refusing (`TOO_MANY_FRAMES`, reported once its retries are used up).
 * The retry hint (if the server sent one) is read with {@link getRetryAfterMs}.
 */
const isRateLimitedError = (error: unknown): error is Error & { code: "TOO_MANY_FRAMES" | "TOO_MANY_REQUESTS" } => {
    const code = error instanceof Error ? (error as Error & { code?: unknown }).code : undefined;

    return code === "TOO_MANY_REQUESTS" || code === "TOO_MANY_FRAMES";
};

/**
 * Read the server's machine-readable `code` off a rejection, narrowed to the
 * known {@link LunoraErrorCode} union. Returns `undefined` for a non-`Error`, a
 * missing code, or a code string absent from the catalog (an app-minted code
 * passed to `LunoraError` reads as `undefined` here rather than being falsely
 * narrowed).
 */
const getErrorCode = (error: unknown): LunoraErrorCode | undefined => {
    if (!(error instanceof Error)) {
        return undefined;
    }

    const { code } = error as Error & { code?: unknown };

    return typeof code === "string" && KNOWN_ERROR_CODES.has(code) ? (code as LunoraErrorCode) : undefined;
};

/**
 * Read the rate-limit retry hint (`data.retryAfterMs`) off a
 * `TOO_MANY_REQUESTS` rejection without hand-casting the `unknown` `data`
 * payload. Returns the finite millisecond value the server sent, or `undefined`
 * when absent/non-numeric. Pair with {@link isRateLimitedError}.
 */
const getRetryAfterMs = (error: unknown): number | undefined => {
    const value = (error as { data?: { retryAfterMs?: unknown } } | null | undefined)?.data?.retryAfterMs;

    return typeof value === "number" && Number.isFinite(value) ? value : undefined;
};

/**
 * Coded errors that refuse the CREDENTIAL rather than the write.
 *
 * A write queued while offline replays with whatever bearer the client held
 * when it went offline, and that token has very often expired by the time the
 * socket comes back: the flush rides the shard's `open` handler, before
 * anything has had the chance to refresh it. Settling those terminally destroys
 * the queuing user's own durable write over a credential problem one round trip
 * fixes — and a write hydrated after a reload has no live awaiter, so nothing
 * ever tells the app it happened.
 *
 * So they HOLD instead: the write stays queued and persisted, the
 * `onTokenExpired` hook fires so the app can refresh, and `setAuthToken`
 * re-flushes the queue once a fresh credential lands. Unlike the replay's
 * transient codes they schedule no timed retry — nothing
 * changes until the credential does, and re-sending the same stale bearer on a
 * backoff can only earn the same 401.
 *
 * `UNAUTHORIZED` is deliberately not one of them. It is the app's own verdict
 * on the write (`throw new LunoraError("UNAUTHORIZED", "Sign in to post")`, "you
 * are not playing in this game"), which no refresh changes, and it is what an
 * unreadable `401` body is classified as. Holding it stranded the write and asked
 * an app that may hold no token at all to refresh one.
 */
const AUTH_REPLAY_ERROR_CODES: ReadonlySet<string> = new Set(["TOKEN_EXPIRED", "UNAUTHENTICATED"]);

/**
 * Whether a durable replay's failure refused the credential rather than the
 * write (see {@link AUTH_REPLAY_ERROR_CODES}) — a durable outbox holds such a
 * write for the next attempt instead of dropping it.
 */
const isAuthReplayFailure = (error: unknown): boolean => AUTH_REPLAY_ERROR_CODES.has((error as { code?: string } | null | undefined)?.code ?? "");
export {
    AUTH_REPLAY_ERROR_CODES,
    CONFLICT_ERROR_CODE,
    getErrorCode,
    getRetryAfterMs,
    isAuthReplayFailure,
    isConflictError,
    isForbiddenError,
    isRateLimitedError,
    isUnauthorizedError,
    TransportError,
};

export { type LunoraErrorCode } from "@lunora/errors";
