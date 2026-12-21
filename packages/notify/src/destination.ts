import { abortDeadline } from "../../../shared/abort-deadline";
import { evictOldestEntry } from "../../../shared/evict-oldest";
import { fnv1a64Hex } from "../../../shared/fnv1a";
import { readCapped } from "../../../shared/read-capped";
import { isPrivateHost, normalizeHost, parseIpv4 } from "../../../shared/ssrf-host";
import type { SsrfResolution } from "../../../shared/ssrf-resolve";
import { resolveHostSsrf } from "../../../shared/ssrf-resolve";

/**
 * Why a chat or webhook send did not land, in terms of what the caller should do next:
 * `gone` — the destination no longer exists (HTTP 404/410): stop sending to it;
 * `rejected` — the destination refused this request (any other 4xx, a redirect, or a destination the guard refused): fix the request or the configuration, retrying will not help;
 * `unavailable` — the destination or the network failed (5xx, 408, 429, timeout, an open circuit): retry later.
 */
type DeliveryFailureReason = "gone" | "rejected" | "unavailable";

/**
 * A failed chat/webhook delivery that knows its {@link DeliveryFailureReason}. The engine keeps only the
 * message text of a failure, so the retry, circuit-breaker and receipt layers read the reason off this
 * object while it is still the `Result` error, before the engine flattens it.
 *
 * Messages name the destination host, never the URL: a webhook URL is a credential.
 */
class DestinationError extends Error {
    public readonly reason: DeliveryFailureReason;

    public constructor(reason: DeliveryFailureReason, message: string) {
        super(message);
        this.name = "DestinationError";
        this.reason = reason;
    }
}

/** What a destination's HTTP status means for the caller. */
const classifyStatus = (status: number): DeliveryFailureReason => {
    if (status === 404 || status === 410) {
        return "gone";
    }

    // 408 and 429 are the two 4xx that say "try again", every 5xx says the other side is unwell.
    if (status === 408 || status === 429 || status >= 500) {
        return "unavailable";
    }

    // Any other 4xx, and a 3xx: redirects are refused, so a redirect is a refusal of this destination.
    return "rejected";
};

/** Limits for one guarded request. */
interface DestinationPolicy {
    /**
     * Exact hostnames this destination may use. When set, a host outside the list is refused and a host
     * inside it skips the private-address and DNS checks: the list is the stronger guard, and may name an
     * internal service on purpose. Same semantics as `allowedPushOrigins`.
     */
    allowedHosts?: ReadonlyArray<string>;
    /** Response bytes read before the body is cut off (default 64 KiB). */
    maxResponseBytes?: number;
    /** Time allowed for the whole request, in ms (default 5000). */
    timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_MAX_RESPONSE_BYTES = 64 * 1024;

/**
 * Per-isolate memo of the rebinding verdict, keyed by hostname. A broadcast fans out to every device and a
 * tenant list shares a handful of chat hosts, so this is one DoH round-trip per host per isolate.
 *
 * Only a conclusive verdict (`public` / `private`) is kept: a failed or address-less lookup refuses the send
 * but is not cached, because one resolver blip must not block that host for the isolate's life. Bounded,
 * because the key is caller-influenced.
 *
 * ponytail: no TTL. An isolate lives minutes, so a host that rebinds mid-isolate keeps a stale verdict for
 * that long; add an expiry if isolates ever get long enough for that to matter.
 */
const rebindVerdicts = new Map<string, Promise<SsrfResolution>>();

const REBIND_VERDICT_CAPACITY = 256;

/** The (memoized) rebinding verdict for `hostname`. */
const rebindVerdictFor = async (hostname: string): Promise<SsrfResolution> => {
    const cached = rebindVerdicts.get(hostname);

    if (cached !== undefined) {
        return cached;
    }

    // Kept while the lookup is in flight, so a burst of sends to one new host shares one lookup.
    const pending = resolveHostSsrf(hostname);

    evictOldestEntry(rebindVerdicts, REBIND_VERDICT_CAPACITY);
    rebindVerdicts.set(hostname, pending);

    const resolution = await pending;

    if (resolution.kind !== "private" && resolution.kind !== "public" && rebindVerdicts.get(hostname) === pending) {
        rebindVerdicts.delete(hostname);
    }

    return resolution;
};

const isIpLiteral = (hostname: string): boolean => {
    const host = normalizeHost(hostname);

    return host.includes(":") || parseIpv4(host) !== undefined;
};

/**
 * The guard in front of every chat and webhook request. Refuses, in this order: anything but https, a URL
 * with credentials in it, an IP-literal host, a host outside `allowedHosts` (when one is set), a host that is
 * private as written, and a name that resolves (over DoH) to any private, loopback, link-local or metadata
 * address. A lookup that cannot complete refuses as well: whoever controls the name's nameserver can stall it
 * on purpose.
 *
 * Returns the parsed URL. Nothing here fetches the destination.
 */
const assertDestination = async (rawUrl: string, policy: DestinationPolicy = {}): Promise<URL> => {
    let url: URL;

    try {
        url = new URL(rawUrl);
    } catch {
        throw new DestinationError("rejected", "@lunora/notify: the destination is not a valid URL");
    }

    const host = normalizeHost(url.hostname);

    if (url.protocol !== "https:") {
        throw new DestinationError("rejected", `@lunora/notify: destination host "${host}" is not https; refusing to send`);
    }

    if (url.username !== "" || url.password !== "") {
        throw new DestinationError("rejected", `@lunora/notify: destination URL for host "${host}" carries credentials; refusing to send`);
    }

    if (isIpLiteral(url.hostname)) {
        throw new DestinationError("rejected", `@lunora/notify: destination host "${host}" is an IP literal; refusing to send`);
    }

    const allowed = policy.allowedHosts;

    // An empty list is still a list: it allows no host, rather than reading as "not configured".
    if (allowed !== undefined) {
        if (!allowed.some((entry) => normalizeHost(entry) === host)) {
            throw new DestinationError("rejected", `@lunora/notify: destination host "${host}" is not in the allowed hosts; refusing to send`);
        }

        return url;
    }

    if (isPrivateHost(url.hostname)) {
        throw new DestinationError("rejected", `@lunora/notify: destination host "${host}" is a private/internal host; refusing to send`);
    }

    const resolution = await rebindVerdictFor(url.hostname);

    if (resolution.kind === "private") {
        throw new DestinationError(
            "rejected",
            `@lunora/notify: destination host "${host}" resolves to a private/internal address (${resolution.address}); refusing to send (DNS-rebinding guard)`,
        );
    }

    if (resolution.kind === "unresolved") {
        throw new DestinationError(
            "rejected",
            `@lunora/notify: destination host "${host}" did not resolve to any address; refusing to send (DNS-rebinding guard)`,
        );
    }

    if (resolution.kind === "failed") {
        // The lookup is ours, not the destination's, so this is "try again" rather than a verdict on the destination.
        throw new DestinationError(
            "unavailable",
            `@lunora/notify: could not verify where destination host "${host}" resolves (the DNS-over-HTTPS lookup failed); refusing to send (DNS-rebinding guard)`,
        );
    }

    return url;
};

/** `body` as the request text: a string as it is, anything else as JSON. */
const serialiseBody = (body: unknown): string => {
    if (typeof body === "string") {
        return body;
    }

    try {
        return JSON.stringify(body ?? null);
    } catch {
        // A BigInt or a cycle is the caller's data, not an outage: retrying it only opens the destination's circuit.
        throw new DestinationError("rejected", "@lunora/notify: the request body cannot be serialised to JSON");
    }
};

/** What {@link guardedRequest} gives back. `body` is cut at `maxResponseBytes`. */
interface GuardedResponse {
    body: string;
    status: number;
}

/** A request to a guarded destination. */
interface GuardedRequest {
    /** Omitted for a GET or HEAD, which `fetch` refuses to send with a body. */
    body?: string;
    headers: Record<string, string>;
    method: string;
    policy?: DestinationPolicy;

    /**
     * Cancels the request when it aborts. A caller that gives up on a send (a delivery loop with its own time limit) sets it so the
     * request cannot land after the caller already treated it as failed and sent the message again. An abort is the caller's
     * decision, so it fails as `rejected`: the retry middleware does not repeat it and the circuit does not count it.
     */
    signal?: AbortSignal;
    url: string;
}

/** The outcome of an answered request: the 2xx result, or the failure its status classifies as. */
const settle = (response: Response, body: string, host: string, onFailure?: (response: GuardedResponse) => DestinationError | undefined): GuardedResponse => {
    const result: GuardedResponse = { body, status: response.status };

    if (response.status >= 200 && response.status < 300) {
        return result;
    }

    const refined = onFailure?.(result);

    if (refined !== undefined) {
        throw refined;
    }

    const reason = classifyStatus(response.status);

    throw new DestinationError(
        reason,
        response.status >= 300 && response.status < 400
            ? `@lunora/notify: destination host "${host}" answered with a redirect (HTTP ${String(response.status)}); redirects are not followed`
            : `@lunora/notify: destination host "${host}" answered HTTP ${String(response.status)}`,
    );
};

const cancelledByCaller = (): DestinationError =>
    new DestinationError("rejected", "@lunora/notify: the request to the destination was cancelled by the caller");

/**
 * The destination guard, except that a send the caller already gave up on reads as cancelled. The validation can
 * fail on its own (its lookup is a network call), and that failure is not a verdict on the destination: reported as an
 * outage it would be retried and would count against the destination's circuit.
 */
const assertUnlessCancelled = async (request: GuardedRequest, policy: DestinationPolicy): Promise<URL> => {
    // A function, so the check in the `catch` is not narrowed by the one before the `try`: the signal can abort during the lookup.
    const callerAborted = (): boolean => request.signal?.aborted === true;

    if (callerAborted()) {
        throw cancelledByCaller();
    }

    try {
        return await assertDestination(request.url, policy);
    } catch (error) {
        if (callerAborted() && error instanceof DestinationError && error.reason === "unavailable") {
            throw cancelledByCaller();
        }

        throw error;
    }
};

/**
 * One HTTP request through {@link assertDestination}, with redirects refused, the time bounded, and the
 * response read only up to a cap.
 *
 * Redirects are refused rather than followed because a followed redirect is a second destination that never
 * went through the guard. A 3xx comes back as a `rejected` failure.
 *
 * Returns the status and body of a 2xx; every other outcome throws a {@link DestinationError} carrying its
 * reason. A caller that has to read the body of a non-2xx (a chat API's error code) passes `onFailure`.
 */
const guardedRequest = async (request: GuardedRequest, onFailure?: (response: GuardedResponse) => DestinationError | undefined): Promise<GuardedResponse> => {
    const policy = request.policy ?? {};
    const cancelled = cancelledByCaller;
    // A function, so the checks below are not narrowed by the first one: the signal can abort during the request.
    const callerAborted = (): boolean => request.signal?.aborted === true;
    const url = await assertUnlessCancelled(request, policy);
    const host = normalizeHost(url.hostname);

    let headers: Headers;

    try {
        headers = new Headers(request.headers);
    } catch {
        // A header name or value `fetch` refuses is the caller's data, not an outage, and the values may be credentials.
        throw new DestinationError("rejected", `@lunora/notify: the request headers for destination host "${host}" are not valid`);
    }

    if (callerAborted()) {
        throw cancelled();
    }

    const deadline = abortDeadline(request.signal, policy.timeoutMs ?? DEFAULT_TIMEOUT_MS, () => new DOMException("timed out", "TimeoutError"));

    try {
        let response: Response;

        try {
            response = await fetch(url, {
                body: request.body,
                headers,
                method: request.method,
                redirect: "manual",
                signal: deadline.signal,
            });
        } catch (error) {
            if (callerAborted()) {
                throw cancelled();
            }

            // The cause is not forwarded: a fetch error can quote the URL, which is a credential.
            const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");

            throw new DestinationError("unavailable", `@lunora/notify: request to destination host "${host}" ${timedOut ? "timed out" : "failed"}`);
        }

        let body = "";

        try {
            ({ text: body } = await readCapped(response.body, policy.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES, deadline.signal));
        } catch {
            // The status is already known. A 2xx whose body was cut off was still accepted, and failing it here would
            // make the retry middleware send the same message again; a failure status is classified as usual.
            // A failure status read short because the caller gave up is the caller's decision, not the destination's outage.
            if (callerAborted() && (response.status < 200 || response.status >= 300)) {
                throw cancelled();
            }
        }

        return settle(response, body, host, onFailure);
    } finally {
        deadline.dispose();
    }
};

/**
 * A stable, non-reversible short key for a destination, so a circuit-breaker map or a log line can tell two
 * destinations apart without holding the webhook URL (a credential). Not cryptographic, and does not need to
 * be: its output is only ever compared with itself.
 */
const destinationHash = (value: string): string => fnv1a64Hex(value);

/**
 * The breaker identity of a destination URL: origin plus path, query dropped (a Google Chat key and token
 * ride in it), hashed. Falls back to the whole string when it is not a URL, so a chat id keys on itself.
 */
const destinationIdentity = (target: string): string => {
    try {
        const { origin, pathname } = new URL(target);

        return destinationHash(`${origin}${pathname}`);
    } catch {
        return destinationHash(target);
    }
};

/**
 * The reason of each failed send, keyed by the payload object that was sent. The engine turns a failed
 * `Result` into a receipt that keeps only the message text, but it hands the same payload object to the
 * middleware chain it started with, so the facade can read the reason back by identity. A `WeakMap`: an
 * entry lives exactly as long as its payload.
 */
const failureReasons = new WeakMap<object, DeliveryFailureReason>();

/**
 * Remember why the send of `payload` failed, or forget an earlier verdict (`undefined`): a caller that
 * re-sends the same object must not read the last attempt's reason off a later, unclassified failure.
 */
const recordFailureReason = (payload: unknown, reason: DeliveryFailureReason | undefined): void => {
    if (typeof payload !== "object" || payload === null) {
        return;
    }

    if (reason === undefined) {
        failureReasons.delete(payload);
    } else {
        failureReasons.set(payload, reason);
    }
};

/** The reason recorded for `payload`, if the send failed with a classified error. */
const failureReasonOf = (payload: unknown): DeliveryFailureReason | undefined =>
    typeof payload === "object" && payload !== null ? failureReasons.get(payload) : undefined;

export type { DeliveryFailureReason, DestinationPolicy, GuardedResponse };
export { DestinationError, destinationHash, destinationIdentity, failureReasonOf, guardedRequest, rebindVerdictFor, recordFailureReason, serialiseBody };
