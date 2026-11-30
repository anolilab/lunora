/**
 * The local-only tools `lunora mcp serve` adds on top of the docs and
 * deployment surfaces: what the dev server is doing, and what it has logged.
 *
 * They live in the CLI rather than in `@lunora/mcp` because they read the
 * project directory — `.lunora/dev.json` and the captured log file — and
 * `@lunora/mcp` is deliberately free of Node built-ins so its docs surface can
 * run on Workers.
 *
 * What they buy an agent is the thing it otherwise has to ask the user for: is
 * the server up, on which port, and what did it print when the last mutation
 * threw.
 */
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";

import { DEV_STATE_DIR, devServerPhase, isDevServerReady, readLiveDevServerState } from "@lunora/config/cli";
import type { McpTool, ToolResult } from "@lunora/mcp";

import isInsideDirectory from "../../util/path-containment";
import { exitedLogTail, readLiveOrExited } from "../dev/existing-server";

/** Log lines returned when the caller doesn't ask for a specific number. */
const DEFAULT_LOG_LINES = 100;

/** Ceiling on log lines per call — the output is pasted into the model's context verbatim. */
const MAX_LOG_LINES = 1000;

const ok = (value: unknown): ToolResult => {
    return { content: [{ text: JSON.stringify(value, undefined, 2), type: "text" }] };
};

const text = (value: string): ToolResult => {
    return { content: [{ text: value, type: "text" }] };
};

/** Clamp a requested line count, falling back to the default for anything unusable. */
const readLineCount = (raw: unknown): number => {
    const parsed = typeof raw === "string" ? Number(raw) : raw;

    if (typeof parsed !== "number" || !Number.isFinite(parsed)) {
        return DEFAULT_LOG_LINES;
    }

    return Math.min(MAX_LOG_LINES, Math.max(1, Math.floor(parsed)));
};

/**
 * The `logFile` recorded in `.lunora/dev.json`, but only when it is the
 * project's own `.lunora/` log.
 *
 * The record is data read off disk, not an argument this command was given: it
 * is written by whatever last ran in the checkout and travels with a copied
 * project directory. An absolute path there otherwise names any file on the
 * machine, and `lunora_dev_logs` would read it back into the model's context
 * verbatim (`~/.ssh/id_ed25519`, `.dev.vars`, another project's secrets). The
 * only path a dev server legitimately records is one `@lunora/config` itself
 * puts in `.lunora/`, so anything else is refused. `undefined` reads to the
 * caller exactly like "no log file recorded".
 */
const containedLogFile = (projectRoot: string, logFile: string | undefined): string | undefined => {
    if (logFile === undefined) {
        return undefined;
    }

    const candidate = resolve(projectRoot, logFile);

    if (!isInsideDirectory(resolve(projectRoot, DEV_STATE_DIR), candidate)) {
        return undefined;
    }

    // The path text is not enough: a log that is a symlink, or a `.lunora/` that is one,
    // reaches outside the project, and the readers follow links. Compare where they lead.
    try {
        const stateDirectory = realpathSync(resolve(projectRoot, DEV_STATE_DIR));
        const real = realpathSync(candidate);

        return isInsideDirectory(realpathSync(projectRoot), stateDirectory) && isInsideDirectory(stateDirectory, real) ? real : undefined;
    } catch {
        return undefined;
    }
};

/** The last `count` lines of `path`. */
const tailLines = (path: string, count: number): string => {
    const lines = readFileSync(path, "utf8").split("\n");

    // A trailing newline yields a final empty element; drop it so `count` lines
    // means `count` lines of output.
    if (lines.at(-1) === "") {
        lines.pop();
    }

    return lines.slice(-count).join("\n");
};

/**
 * Build the dev tools for `projectRoot`.
 *
 * State is read per call, never captured at startup: an MCP client keeps this
 * process alive for the whole session, across dev-server restarts, so a cached
 * answer would go stale the first time the user hits Ctrl-C.
 */
const devTools = (projectRoot: string): ReadonlyArray<McpTool> => [
    {
        definition: {
            annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false, readOnlyHint: true, title: "Check the local dev server" },
            description:
                "Report whether a `lunora dev` server is running for this project, whether it answers yet (`phase`: launching, starting or ready), and its URL, studio URL and mode. Call this first when a query or mutation tool fails to connect.",
            inputSchema: { properties: {}, type: "object" },
            name: "lunora_dev_status",
        },
        // eslint-disable-next-line @typescript-eslint/require-await -- the McpTool contract is Promise-returning; this surface happens to be synchronous, and dropping `async` would only move the wrapping to the return sites.
        handle: async (): Promise<ToolResult> => {
            const { exited, live: state } = readLiveOrExited(projectRoot);

            if (state === undefined) {
                // The record is cleared by this read, so `lunora_dev_logs` cannot find the log afterwards: the tail
                // comes back here, from a log inside the project only (see `containedLogFile`).
                const logFile = containedLogFile(projectRoot, exited?.logFile);
                const logTail = exited === undefined || logFile === undefined ? undefined : exitedLogTail(projectRoot, { ...exited, logFile });

                return ok({
                    ...(exited === undefined ? {} : { exited: { logTail, pid: exited.pid, url: exited.url } }),
                    hint:
                        exited === undefined
                            ? "Start it with `lunora dev` in the project directory."
                            : "The background dev server exited; `lunora dev logs` shows how it ended. Start it again with `lunora dev`.",
                    running: false,
                });
            }

            return ok({
                background: state.background === true,
                logFile: containedLogFile(projectRoot, state.logFile),
                mode: state.mode,
                phase: devServerPhase(state),
                pid: state.pid,
                ready: isDevServerReady(state),
                running: true,
                startedAt: state.startedAt,
                studioUrl: state.studioUrl,
                url: state.url,
            });
        },
    },
    {
        definition: {
            annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false, readOnlyHint: true, title: "Read the local dev server log" },
            description:
                "Return the tail of the running dev server's captured log — worker output, request errors, and stack traces. Only available when the server was started in the background (`lunora dev --background`); a foreground server prints to its own terminal.",
            inputSchema: {
                properties: {
                    lines: {
                        description: `How many trailing lines to return (default ${String(DEFAULT_LOG_LINES)}, max ${String(MAX_LOG_LINES)})`,
                        type: "number",
                    },
                },
                type: "object",
            },
            name: "lunora_dev_logs",
        },
        // eslint-disable-next-line @typescript-eslint/require-await -- the McpTool contract is Promise-returning; this surface happens to be synchronous, and dropping `async` would only move the wrapping to the return sites.
        handle: async (input: Record<string, unknown>): Promise<ToolResult> => {
            const state = readLiveDevServerState(projectRoot);

            if (state === undefined) {
                return { content: [{ text: "no dev server is running — start one with `lunora dev`", type: "text" }], isError: true };
            }

            const logFile = containedLogFile(projectRoot, state.logFile);

            if (logFile === undefined || !existsSync(logFile)) {
                return {
                    content: [
                        {
                            text: "this dev server is not capturing its output to a file (it runs in the foreground) — restart it with `lunora dev --background` to make its logs readable here",
                            type: "text",
                        },
                    ],
                    isError: true,
                };
            }

            const lines = readLineCount(input.lines);
            const body = tailLines(logFile, lines);

            return text(body.length === 0 ? "(the dev server log is empty)" : body);
        },
    },
];

export { devTools, MAX_LOG_LINES };
