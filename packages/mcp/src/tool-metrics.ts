/**
 * Reporting `tools/call` requests, for the app that serves them.
 *
 * An MCP endpoint is an HTTP route, and an HTTP route has no `ctx.metrics`: that surface lives in
 * the shard. So a server reports each call to a callback in the worker, and the app hands it to a
 * mutation, which records it with {@link recordToolCall}.
 */

/** One finished `tools/call`. It carries no arguments and nothing about the caller, so it can be counted without holding personal data. */
interface McpToolCall {
    /** Wall-clock time of the call, in milliseconds. */
    durationMs: number;
    /** `false` when the caller got an error result, whether the tool returned it or threw. */
    ok: boolean;
    /** The tool's registered name, or {@link UNKNOWN_TOOL} when the caller named one this server does not have. */
    tool: string;
}

/**
 * Told about every finished `tools/call`. The call's answer never waits for it, and an error it
 * throws or rejects with is dropped. On Workers, pass its work to `ctx.waitUntil`: a promise nobody
 * holds is cancelled once the response is sent.
 */
type OnToolCall = (call: McpToolCall) => Promise<void> | void;

/** Structural slice of `ctx.metrics`: the histogram is all a call needs. */
interface McpMetrics {
    record: (name: string, value: number, attributes?: Record<string, string>) => void;
}

/** Stands in for a name the server does not have. The caller chose that text, and each one would start a metric series of its own. */
const UNKNOWN_TOOL = "unknown";

/** OpenTelemetry's metric for an MCP request as the server saw it: a histogram in seconds. */
const TOOL_CALL_METRIC = "mcp.server.operation.duration";

/** Record one call on `ctx.metrics`, under OpenTelemetry's names. Its sample count is the number of calls. */
const recordToolCall = (metrics: McpMetrics, call: McpToolCall): void => {
    metrics.record(TOOL_CALL_METRIC, call.durationMs / 1000, {
        "gen_ai.tool.name": call.tool,
        "mcp.method.name": "tools/call",
        // The value the convention gives a result with `isError` set.
        ...(call.ok ? {} : { "error.type": "_OTHER" }),
    });
};

/** Run one call and report it. `tool` is `undefined` when the server has no tool by the requested name. */
const reportToolCall = async <T extends { isError?: boolean }>(
    onToolCall: OnToolCall | undefined,
    tool: string | undefined,
    run: () => Promise<T>,
): Promise<T> => {
    if (onToolCall === undefined) {
        return run();
    }

    const startedAt = Date.now();
    let ok = false;

    try {
        const result = await run();

        ok = result.isError !== true;

        return result;
    } finally {
        // The wall clock can step back during a call.
        const call: McpToolCall = { durationMs: Math.max(0, Date.now() - startedAt), ok, tool: tool ?? UNKNOWN_TOOL };

        // Inside an async function, so a callback that throws at once is dropped like one that rejects.
        (async () => {
            await onToolCall(call);
        })().catch(() => undefined);
    }
};

export type { McpMetrics, McpToolCall, OnToolCall };
export { recordToolCall, reportToolCall };
