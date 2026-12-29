/**
 * `lunora logs --local` — read the logs your RUNNING dev server captured.
 *
 * The other two paths both require a deploy: `handler.ts` streams a live Worker
 * with `wrangler tail`, and `durable.ts` reads the R2 archive. This one queries
 * the local dev runtime's own capture over the read-only SQL endpoint
 * `@cloudflare/vite-plugin` and `wrangler dev` both expose, so the inner loop finally has a log reader
 * with filters, scrollback and trace lookup instead of raw output scrolling past
 * in the Vite terminal.
 *
 * Lines are pretty-printed through `formatLunoraEvent` — the SAME formatter the
 * Vite plugin and `lunora dev` use — so a `ctx.log` call reads identically here
 * and there, and the JSON envelope never leaks into the terminal. Anything that
 * is not a Lunora event (a bare `console.log` from your own code, a runtime
 * line) passes through as-is, which is the formatter's documented contract.
 * Either way the text is stripped of terminal controls before it is printed, and
 * `--ndjson` escapes the controls `JSON.stringify` leaves raw.
 */
import { formatLunoraEvent, readLiveDevServerState } from "@lunora/config/cli";

import { displaySafe, displaySafeJson } from "../../../../../shared/display-safe";
import type { LocalLogLine, LocalLogQuery } from "../../util/local-observability";
import { DEFAULT_DEV_SERVER_URL, LOCAL_LOG_LEVELS, LocalObservabilityError, parseTimeBound, readLocalLogs } from "../../util/local-observability";
import type { Logger } from "../../util/logger";

interface LocalLogsCommandOptions {
    /** Project root whose `.lunora/dev.json` names the running dev server when `url` is not given. */
    cwd?: string;
    /** Inject a `fetch` double (tests). */
    fetch?: typeof globalThis.fetch;
    /** Console channel filter (`info` | `warn` | `error`). */
    level?: string;
    /** Max lines to read. */
    limit?: number;
    logger: Logger;
    /** Emit one JSON object per line instead of formatted text. */
    ndjson?: boolean;
    /** Substring match on the raw line. */
    search?: string;
    /** Lower time bound (epoch-millis or ISO 8601). */
    since?: string;
    /** Trace-id filter — one request's whole output. */
    traceId?: string;
    /** Upper time bound (epoch-millis or ISO 8601). */
    until?: string;
    /** Dev-server base URL; defaults to the running dev server's, then {@link DEFAULT_DEV_SERVER_URL}. */
    url?: string;
}

interface LocalLogsCommandResult {
    code: number;
    /** Lines printed, so a caller (and the tests) can assert without parsing stdout. */
    lines: number;
}

/**
 * Sanitize a captured non-Lunora line for the terminal, one line at a time. A
 * bare `console.error(err)` is a multi-line stack, so `\n` is kept as the break
 * between lines; every other control is stripped, since the text may carry
 * end-user input and an ESC/OSC sequence in it would run in the operator's
 * terminal. A formatted event needs none of this: `formatLunoraEvent` already
 * returns sanitized text.
 */
const safeLines = (text: string): string =>
    text
        .split("\n")
        .map((line) => displaySafe(line))
        .join("\n");

/** Render one captured line's timestamp as a UTC time of day, so lines compare with the deployed worker's own logs. */
const formatTime = (tsMs: number): string => new Date(tsMs).toISOString().slice(11, 23);

/**
 * Print one line through the shared formatter, routed to the logger channel the
 * event's own severity asks for — so an error line is red here for the same
 * reason it is red in `lunora dev`.
 */
const printLine = (logger: Logger, line: LocalLogLine): void => {
    const formatted = formatLunoraEvent(line.message);
    const time = formatTime(line.tsMs);

    if (!formatted) {
        // Not a Lunora event — a bare `console.log`, or runtime output. Pass its
        // text through rather than guessing at its shape, minus the controls.
        logger.info(`${time}  ${safeLines(line.message)}`);

        return;
    }

    const text = `${time}  ${formatted.text}`;

    if (formatted.level === "error") {
        logger.error(text);
    } else if (formatted.level === "warn") {
        logger.warn(text);
    } else {
        logger.info(text);
    }
};

/** The console channels, pre-sorted for the `--level` error message. */
const LEVEL_CHOICES = [...LOCAL_LOG_LEVELS].toSorted((a, b) => a.localeCompare(b)).join(", ");

/**
 * Validate the flags, returning the first problem as a ready-to-print message.
 *
 * Every case here rejects rather than ignores. A dropped `--since yesterday`
 * would return the whole buffer and look exactly like a filter that matched
 * everything, which is the worst way to be wrong about a log query.
 */
const validate = (options: LocalLogsCommandOptions): string | undefined => {
    if (options.level !== undefined && !LOCAL_LOG_LEVELS.has(options.level)) {
        return `logs --local: unknown --level "${options.level}". The local capture records the console channel, so it is one of: ${LEVEL_CHOICES}.`;
    }

    // The parser turns a non-number into NaN rather than rejecting it.
    if (options.limit !== undefined && (!Number.isFinite(options.limit) || options.limit <= 0)) {
        return "logs --local: --limit must be a positive number";
    }

    for (const [flag, raw] of [
        ["--since", options.since],
        ["--until", options.until],
    ] as const) {
        if (raw !== undefined && parseTimeBound(raw) === undefined) {
            return `logs --local: ${flag} "${raw}" is neither epoch-millis nor a date this runtime can parse`;
        }
    }

    return undefined;
};

/** Build the read filters, including only the flags the caller actually set. */
const toQuery = (options: LocalLogsCommandOptions): LocalLogQuery => {
    const sinceMs = parseTimeBound(options.since);
    const untilMs = parseTimeBound(options.until);

    return {
        ...(options.level === undefined ? {} : { level: options.level }),
        ...(options.limit === undefined ? {} : { limit: options.limit }),
        ...(options.search === undefined ? {} : { search: options.search }),
        ...(options.traceId === undefined ? {} : { traceId: options.traceId }),
        ...(sinceMs === undefined ? {} : { sinceMs }),
        ...(untilMs === undefined ? {} : { untilMs }),
    };
};

/** `lunora logs --local` — testable body over an injected `fetch`. */
const runLocalLogsCommand = async (options: LocalLogsCommandOptions): Promise<LocalLogsCommandResult> => {
    const { logger } = options;
    const invalid = validate(options);

    if (invalid !== undefined) {
        logger.error(invalid);

        return { code: 1, lines: 0 };
    }

    // The recorded URL first: a standalone `lunora dev` serves the worker on wrangler's port (8787), not
    // Vite's, and `wrangler dev` exposes the same capture endpoint there.
    const url = options.url ?? (options.cwd === undefined ? undefined : readLiveDevServerState(options.cwd)?.url) ?? DEFAULT_DEV_SERVER_URL;
    let lines: LocalLogLine[];

    try {
        lines = await readLocalLogs(toQuery(options), { ...(options.fetch ? { fetch: options.fetch } : {}), url });
    } catch (error) {
        // A `LocalObservabilityError` already names the fix; anything else gets the
        // command prefix so it is obvious which of the three sources failed.
        if (error instanceof LocalObservabilityError) {
            logger.error(error.message);
        } else {
            logger.error(`logs --local: ${error instanceof Error ? error.message : String(error)}`);
        }

        return { code: 1, lines: 0 };
    }

    if (lines.length === 0) {
        logger.info(
            `No captured lines at ${url}. The capture starts when the dev server does and holds what it has seen since — exercise your app, then read again.`,
        );

        return { code: 0, lines: 0 };
    }

    if (options.ndjson === true) {
        for (const line of lines) {
            logger.info(displaySafeJson(line));
        }

        return { code: 0, lines: lines.length };
    }

    for (const line of lines) {
        printLine(logger, line);
    }

    return { code: 0, lines: lines.length };
};

export { runLocalLogsCommand };
export type { LocalLogsCommandOptions, LocalLogsCommandResult };
