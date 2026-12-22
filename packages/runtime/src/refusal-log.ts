import { LunoraError } from "./errors";

/** Cap on each logged string — shard keys, table names and paths are caller-controlled. */
const MAX_LOGGED_FIELD = 128;

/** Response header the shard DO sets on a refused WebSocket upgrade; read for the log line, then stripped. */
const WS_REFUSAL_HEADER = "x-lunora-ws-refusal";

/** Fields of the `[lunora:refused]` line. Only the fields that apply to the refusing gate are set. */
interface RefusalLine {
    /** Refusal code, e.g. `WS_ORIGIN_REFUSED`, `WS_NO_IDENTITY`, `FORBIDDEN_SHARD`, `ADMIN_FORBIDDEN`. */
    code: string;
    /** Whether `resolveIdentity` produced an identity; absent where no identity was resolved. */
    hasIdentity?: boolean;
    /** Request method, for gates that run before a shard is resolved. */
    method?: string;
    /** Request pathname (never the query string). */
    path?: string;
    /** Why a service call token was refused. Stays in this log line; the response carries only the code. */
    reason?: string;
    /** The shard the caller asked for. */
    shardKey?: string;
    /** The table a refused fan-out targeted. */
    table?: string;
    /** The refusing transport. */
    transport: "csrf" | "http" | "rpc" | "ws";
}

/** Refusals already logged with their full context, so the worker's catch-all does not log them a second time. */
const logged = new WeakSet<object>();

/** Whether `error` is a `403` the runtime raised itself. */
const isRefusal = (error: unknown): error is LunoraError => error instanceof LunoraError && error.status === 403;

/**
 * Emit one structured `warn` line for a refused request: which gate refused
 * (`code`), over which transport, and whichever of shard / table / path applies.
 * Deliberately carries nothing else — no URL query string (it can hold a
 * `?token=`), headers, cookies, claims or user id. An expected refusal is a
 * warning, not an error.
 * @param line The fields to log.
 * @param cause The thrown error this line describes; it is not logged again by the catch-all.
 */
const logRefusal = (line: RefusalLine, cause?: object): void => {
    if (cause !== undefined) {
        if (logged.has(cause)) {
            return;
        }

        logged.add(cause);
    }

    const clipped = Object.fromEntries(Object.entries(line).map(([key, value]) => [key, typeof value === "string" ? value.slice(0, MAX_LOGGED_FIELD) : value]));

    // eslint-disable-next-line no-console -- operator-facing refusal diagnostics
    console.warn("[lunora:refused]", clipped);
};

/**
 * Log a `403` the shard refused a WebSocket upgrade with, under the code it reported (`WS_UPGRADE_REFUSED`
 * when it named none), and drop that header: it is diagnostics for the operator, not part of the client
 * contract. A `403` carries no `webSocket`, so re-wrapping it is safe; any other response is returned as is.
 * @param response What the shard answered.
 * @param fields The request-side fields of the line.
 * @returns the response to send the client.
 */
const reportShardRefusal = (response: Response, fields: Pick<RefusalLine, "hasIdentity" | "shardKey">): Response => {
    if (response.status !== 403) {
        return response;
    }

    logRefusal({ code: response.headers.get(WS_REFUSAL_HEADER) ?? "WS_UPGRADE_REFUSED", ...fields, transport: "ws" });

    if (!response.headers.has(WS_REFUSAL_HEADER)) {
        return response;
    }

    const stripped = new Response(response.body, response);

    stripped.headers.delete(WS_REFUSAL_HEADER);

    return stripped;
};

export { isRefusal, logRefusal, reportShardRefusal };
export type { RefusalLine };
