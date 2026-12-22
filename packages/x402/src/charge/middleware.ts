/**
 * The charge-rail request middleware: the framework-agnostic x402 flow over a
 * Fetch `Request` / `Response`.
 *
 * For each request it runs the four-step protocol — match the route, challenge
 * (`402` + `PAYMENT-REQUIRED`) when unpaid, verify the client's
 * `PAYMENT-SIGNATURE` payload with the facilitator, run the resource handler,
 * then settle on-chain and attach `PAYMENT-RESPONSE`. Any Lunora HTTP surface
 * (HTTP actions, procedures, MCP tools) wraps its handler with this.
 *
 * These are the x402 v2 header names, and the only ones: `@x402/core` v2 reads
 * the payment from `PAYMENT-SIGNATURE` alone, so a v1 client sending `X-PAYMENT`
 * is answered with a fresh `402` challenge and is never charged.
 */
import { LunoraError } from "@lunora/errors";
import type { HTTPAdapter, HTTPRequestContext, HTTPResponseInstructions, PaymentOption, ProcessSettleSuccessResponse, RouteConfig } from "@x402/core/http";
import { getFacilitatorResponseError, RouteConfigurationError, x402HTTPResourceServer as X402HTTPResourceServer } from "@x402/core/http";

import type { X402ChargeConfig } from "../config";
import { isEvmNetwork, toCaip2 } from "../networks";
import type { X402ReceiptSink } from "./receipt";
import { toReceipt } from "./receipt";
import { buildResourceServer } from "./resource-server";

/** The x402 v2 request header carrying the client's signed payment payload. */
const PAYMENT_HEADER = "PAYMENT-SIGNATURE";

/**
 * Whether a response header is a cache directive aimed at a CDN rather than at
 * every cache: `CDN-Cache-Control` and any `<name>-CDN-Cache-Control` (RFC 9213 —
 * `Cloudflare-CDN-Cache-Control`, `Vercel-CDN-Cache-Control`, …), and
 * `Surrogate-Control` (Fastly, Akamai and other surrogate caches). A CDN obeys
 * these instead of `Cache-Control`, so narrowing `Cache-Control` alone would
 * leave a paid body storable at the edge.
 */
const isCdnCacheHeader = (name: string): boolean => {
    const lower = name.toLowerCase();

    return lower === "cdn-cache-control" || lower.endsWith("-cdn-cache-control") || lower === "surrogate-control";
};

/**
 * A paid response's `Cache-Control`, with every shared-cache directive replaced
 * by `private`.
 *
 * The payment is verified per request, so a paid body stored by a shared cache
 * (a CDN, a colo cache, a proxy) would be served to the next caller for free,
 * together with the payer's receipt. The handler may have set `public` for its
 * unpaid life; once gated, the exchange is the payer's alone.
 */
const privateCacheControl = (value: string | null): string => {
    const kept = (value ?? "")
        .split(",")
        .map((directive) => directive.trim())
        .filter((directive) => {
            const name = directive.split("=")[0]?.trim().toLowerCase();

            return name !== "" && name !== "public" && name !== "private" && name !== "s-maxage";
        });

    return ["private", ...kept].join(", ");
};

/**
 * Run a facilitator round trip, turning a malformed or timed-out facilitator
 * answer (`@x402/core`'s `FacilitatorResponseError`) into a 502. Core rethrows
 * that error out of `processHTTPRequest` / `processSettlement` rather than
 * answering 402, so without this it reached the host as an anonymous 500. The
 * caller has not run the handler when this throws.
 */
const facilitatorCall = async <T>(operation: string, call: () => Promise<T>): Promise<T> => {
    try {
        return await call();
    } catch (error) {
        const facilitatorError = getFacilitatorResponseError(error);

        if (facilitatorError === null) {
            throw error;
        }

        throw new LunoraError("X402_FACILITATOR_ERROR", `x402 charge: the facilitator failed during ${operation}: ${facilitatorError.message}`, {
            cause: error,
            status: 502,
        });
    }
};

/** Snapshot a `Headers` into a plain record (for the settlement transport context). */
const headerRecord = (headers: Headers): Record<string, string> => {
    // Prototype-less so a header literally named `__proto__`/`constructor` is
    // stored as a plain data key instead of tripping the prototype setter.
    const record: Record<string, string> = Object.create(null) as Record<string, string>;

    for (const [key, value] of headers) {
        record[key] = value;
    }

    return record;
};

/**
 * Fire the opt-in receipt sink for a settled payment. Best-effort telemetry: the
 * payment already settled, so a sink failure must never withhold the paid
 * resource — a synchronous throw and a rejected promise are both swallowed, and
 * the sink is not awaited into the response path.
 *
 * When `waitUntil` is supplied (the request's `ctx.waitUntil`), the sink promise
 * is registered with it so workerd keeps it alive past the response — otherwise
 * work not awaited into the response and not registered via `ctx.waitUntil` is
 * cancelled when the request ends, so an async sink (e.g. inserting into
 * `@lunora/payment`'s durable `payment_events` table) frequently never runs. When
 * `waitUntil` is absent (e.g. a non-Workers test, or a rail with no platform
 * execution context reaching the middleware), the promise floats exactly as
 * before.
 */
export const reportReceipt = (
    sink: X402ReceiptSink | undefined,
    settlement: ProcessSettleSuccessResponse,
    resource: string,
    waitUntil?: (promise: Promise<unknown>) => void,
): void => {
    if (sink === undefined) {
        return;
    }

    try {
        // A `.catch()`-terminated chain handles an async sink's rejection without
        // awaiting it (which would block the paid response).
        const sent = Promise.resolve(sink(toReceipt(settlement, { resource, ts: Date.now() }))).catch(() => {
            // best-effort: a reporting failure must not affect the paid response.
        });

        waitUntil?.(sent);
    } catch {
        // a synchronous sink throw is likewise swallowed.
    }
};

/**
 * Runs the protected resource handler, producing the Response to gate.
 */
export type ChargeHandler = () => Promise<Response> | Response;

/**
 * Per-request platform seams `handle` can use, beyond the request/handler pair.
 */
export interface ChargeHandlerDeps {
    /**
     * Keep background work (the receipt sink) alive past the response — the
     * request's `ctx.waitUntil`. Absent on paths with no platform execution
     * context reaching the middleware (e.g. a non-Workers test).
     */
    readonly waitUntil?: (promise: Promise<unknown>) => void;
}

/**
 * A prepared, initialised paywall. Build once (it fetches facilitator support), reuse per request.
 */
export interface ChargeMiddleware {
    /** Gate `request`: challenge / verify / settle around `runHandler`. */
    handle: (request: Request, runHandler: ChargeHandler, deps?: ChargeHandlerDeps) => Promise<Response>;
}

/**
 * The payout address for `config`'s network family. Throws a clear config error
 * when the matching `recipient.evm` / `recipient.svm` is missing — a paywall
 * with nowhere to settle must fail loudly at setup, not silently drop funds.
 */
export const resolvePayTo = (config: Pick<X402ChargeConfig, "network" | "recipient">): string => {
    const evm = isEvmNetwork(config.network);
    const address = evm ? config.recipient.evm : config.recipient.svm;

    if (address === undefined || address.length === 0) {
        throw new LunoraError("ENV_INVALID", `x402 charge on "${config.network}" needs recipient.${evm ? "evm" : "svm"} set.`);
    }

    return address;
};

/** The single, catch-all route (`accepts` present → gates every request). */
export const buildRoute = (config: Pick<X402ChargeConfig, "network" | "price" | "recipient">): RouteConfig => {
    const accepts: PaymentOption = {
        network: toCaip2(config.network),
        payTo: resolvePayTo(config),
        price: config.price,
        scheme: "exact",
    };

    return { accepts };
};

/** A framework-agnostic {@link HTTPAdapter} backed by a Fetch `Request`. */
export const createRequestAdapter = (request: Request, url: URL): HTTPAdapter => {
    return {
        getAcceptHeader: () => request.headers.get("accept") ?? "",
        getHeader: (name) => request.headers.get(name) ?? undefined,
        getMethod: () => request.method,
        getPath: () => url.pathname,
        getQueryParam: (name) => {
            const values = url.searchParams.getAll(name);

            if (values.length === 0) {
                return undefined;
            }

            return values.length === 1 ? values[0] : values;
        },
        getQueryParams: () => {
            // Prototype-less so an attacker-supplied `?__proto__=…` query key is
            // stored as a plain data field, never the prototype setter.
            const params: Record<string, string | string[]> = Object.create(null) as Record<string, string | string[]>;

            for (const key of new Set(url.searchParams.keys())) {
                const values = url.searchParams.getAll(key);
                const [first, ...rest] = values;

                if (first === undefined) {
                    continue;
                }

                params[key] = rest.length > 0 ? values : first;
            }

            return params;
        },
        getUrl: () => request.url,
        getUserAgent: () => request.headers.get("user-agent") ?? "",
    };
};

/** Render x402's framework-neutral response instructions into a Fetch `Response`. */
export const toResponse = (instructions: HTTPResponseInstructions): Response => {
    const headers = new Headers(instructions.headers);
    const { body } = instructions;

    if (body === undefined || body === null) {
        return new Response(undefined, { headers, status: instructions.status });
    }

    if (typeof body === "string") {
        if (instructions.isHtml && !headers.has("content-type")) {
            headers.set("content-type", "text/html; charset=utf-8");
        }

        return new Response(body, { headers, status: instructions.status });
    }

    return Response.json(body, { headers, status: instructions.status });
};

/** Return a copy of `response` with `extra` headers (e.g. `PAYMENT-RESPONSE`) merged in. */
export const withHeaders = (response: Response, extra: Record<string, string>): Response => {
    const headers = new Headers(response.headers);

    for (const [key, value] of Object.entries(extra)) {
        headers.set(key, value);
    }

    return new Response(response.body, { headers, status: response.status, statusText: response.statusText });
};

/**
 * Route metadata a caller can layer onto the generated catch-all route. The
 * procedure gate sets `resource` to the `functionPath` so the x402 challenge
 * names the paid function (x402 core falls back to the request URL otherwise —
 * every RPC POSTs to the same `/_lunora/rpc`, so the URL can't tell two paid
 * procedures apart).
 */
export type ChargeRouteOverrides = Pick<RouteConfig, "description" | "resource">;

/**
 * Behaviour knobs for {@link createChargeMiddleware} beyond route metadata.
 */
export interface ChargeMiddlewareOptions {
    /**
     * Settle the verified payment **before** dispatching `runHandler`, instead
     * of after. **Default `true`** — a settlement failure then means the handler
     * never runs at all, so its side effects (writes, LLM calls, mail, push) can
     * never happen unpaid. This matters because `verifyPayment` only checks the
     * signed intent, NOT solvency: an underfunded or facilitator-refused payment
     * passes verify and fails at `/settle`. Once settlement succeeds the payment
     * is final (on-chain) — a handler failure after that point is a normal
     * application error, not a payment to unwind: there is nothing left to
     * cancel, so it is not caught here and simply propagates.
     *
     * Set `false` for settle-after: the handler's response is passed to
     * settlement as transport context (`responseHeaders` — read by some schemes
     * for settlement overrides), and a handler throw releases the
     * verified-but-unsettled payment via `cancellationDispatcher.cancel`.
     * Settlement can still FAIL after the handler already ran on this path, so a
     * handler gated this way MUST be idempotent or compensatable — opt in only
     * when you need the response as settlement context and can accept that.
     */
    readonly settleBeforeHandler?: boolean;
}

/**
 * Build and initialise a {@link ChargeMiddleware} for `config`. Fetches
 * facilitator support once (via `initialize()`), so call this once per config
 * and reuse the result across requests. `routeOverrides` layers extra route
 * metadata (e.g. `resource`) onto the generated catch-all route; `options`
 * controls settlement ordering (see {@link ChargeMiddlewareOptions}).
 */
export const createChargeMiddleware = async (
    config: X402ChargeConfig,
    routeOverrides?: ChargeRouteOverrides,
    options?: ChargeMiddlewareOptions,
): Promise<ChargeMiddleware> => {
    const server = await buildResourceServer(config);
    const http = new X402HTTPResourceServer(server, { ...buildRoute(config), ...routeOverrides });

    try {
        await http.initialize();
    } catch (error) {
        // The facilitator answered, but does not settle this scheme on this network: config.
        if (error instanceof RouteConfigurationError) {
            throw new LunoraError("ENV_INVALID", `x402 charge: ${error.message}`, { cause: error });
        }

        throw new LunoraError(
            "X402_FACILITATOR_ERROR",
            `x402 charge: could not load the facilitator's supported payment kinds: ${error instanceof Error ? error.message : String(error)}`,
            { cause: error, status: 502 },
        );
    }

    const settleBeforeHandler = options?.settleBeforeHandler ?? true;

    /**
     * The paid resource: the settlement receipt attached, and never shared-cacheable.
     * `Cache-Control` is narrowed to `private` (see {@link privateCacheControl}), and
     * every CDN-targeted cache header is dropped, because a CDN reads its own header
     * AHEAD of `Cache-Control` (see {@link isCdnCacheHeader}).
     */
    const paidResponse = (response: Response, settlementHeaders: Record<string, string>): Response => {
        const paid = withHeaders(response, { ...settlementHeaders, "cache-control": privateCacheControl(response.headers.get("cache-control")) });

        for (const name of [...paid.headers.keys()].filter((key) => isCdnCacheHeader(key))) {
            paid.headers.delete(name);
        }

        return paid;
    };

    const handle = async (request: Request, runHandler: ChargeHandler, deps?: ChargeHandlerDeps): Promise<Response> => {
        const url = new URL(request.url);
        const context: HTTPRequestContext = {
            adapter: createRequestAdapter(request, url),
            method: request.method,
            path: url.pathname,
            paymentHeader: request.headers.get(PAYMENT_HEADER) ?? undefined,
        };

        const result = await facilitatorCall("verification", async () => http.processHTTPRequest(context));

        if (result.type === "no-payment-required") {
            return runHandler();
        }

        if (result.type === "payment-error") {
            return toResponse(result.response);
        }

        // The route's `resource` override names the paid resource (a procedure's
        // `functionPath`); the generic rail has none, so fall back to the URL.
        const resource = routeOverrides?.resource ?? request.url;

        if (settleBeforeHandler) {
            // Settle-first: settle around the *verified* payment context alone
            // (no `responseHeaders` — there is no response yet). A settlement
            // failure here means `runHandler` never executes, so its effects
            // (e.g. a mutation's writes) can never be committed unpaid.
            const settlement = await facilitatorCall("settlement", async () =>
                http.processSettlement(result.paymentPayload, result.paymentRequirements, result.declaredExtensions, {
                    request: context,
                }),
            );

            if (!settlement.success) {
                return toResponse(settlement.response);
            }

            // Settlement is final (on-chain) — report the receipt, then run the
            // handler. A handler throw past this point is a normal error; the
            // payment cannot be (and does not need to be) cancelled.
            reportReceipt(config.onReceipt, settlement, resource, deps?.waitUntil);

            const response = await runHandler();

            return paidResponse(response, settlement.headers);
        }

        // Settle-after (opt-in via `settleBeforeHandler: false`): run the handler,
        // then settle around its response.
        let response: Response;

        try {
            response = await runHandler();
        } catch (error) {
            // The client paid but we couldn't produce the resource — release the
            // verified payment so the facilitator never settles it. A cancellation
            // failure must not mask why the handler threw: surface it to the Worker
            // logs (the client paid and we couldn't release it — worth a tail line)
            // and rethrow the original error the caller was waiting on.
            try {
                await result.cancellationDispatcher.cancel({ error, reason: "handler_threw" });
            } catch (cancelError) {
                // eslint-disable-next-line no-console -- a stuck-payment cancellation failure is worth a Worker tail line
                console.error("x402 charge: failed to cancel payment after the handler threw", cancelError);
            }

            throw error;
        }

        // A facilitator failure here comes after the handler ran: the 502 withholds
        // the resource, and whether the payment settled is unknown (a timeout may
        // have landed), so it is not cancelled.
        const settlement = await facilitatorCall("settlement", async () =>
            http.processSettlement(result.paymentPayload, result.paymentRequirements, result.declaredExtensions, {
                request: context,
                responseHeaders: headerRecord(response.headers),
            }),
        );

        if (settlement.success) {
            reportReceipt(config.onReceipt, settlement, resource, deps?.waitUntil);

            return paidResponse(response, settlement.headers);
        }

        // Settlement failed after the handler ran: the client did not actually
        // pay. This path's handler MUST therefore be idempotent/compensatable —
        // its effects (if any) may already be committed. Withhold the resource
        // and surface the 402 failure instead.
        return toResponse(settlement.response);
    };

    return { handle };
};
