/**
 * Dev-only plugin that says what ended the process when a SIGTERM does.
 *
 * `vite dev` exits on SIGTERM with code 143 (128 + 15) and prints nothing, so a
 * shutdown under load reads as the dev server vanishing. Nothing in this plugin
 * or its codegen ever signals the dev process; the only Lunora sender is
 * `lunora dev stop`, which targets the pid recorded in `.lunora/dev.json`. Node
 * does not report which process sent a signal, so the line names the parent
 * process as context, not as the sender.
 *
 * The listener must not change whether the process exits. It is prepended and
 * removes itself before anything else, so the listeners that decide the exit
 * (Vite's own, `signal-exit`'s, which counts listeners) see the same set they
 * would without it. When no listener is left, it re-raises the signal so the
 * default terminate action still runs.
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeSync } from "node:fs";

import { LUNORA_TAG } from "@lunora/config";
import type { Plugin } from "vite";

import type { PendingCloseMap } from "./server-close";
import { registerDevServerClose, runPendingClose } from "./server-close";

const WHITESPACE_RE = /\s+/u;

/**
 * The parent process's program and first argument, so the log names what started
 * the dev server. Only those two: a wrapper that takes a token on its command line
 * would otherwise print it. Linux exposes the arguments NUL-separated in
 * `/proc/<ppid>/cmdline`; macOS/BSD fall back to `ps`. Best-effort only — a missing
 * answer must not block the diagnostic.
 */
const parentCommand = (): string | undefined => {
    let parts: string[];

    try {
        if (process.platform === "linux") {
            parts = readFileSync(`/proc/${String(process.ppid)}/cmdline`, "utf8").split("\0");
        } else {
            // Absolute path: a PATH lookup inside a signal handler is avoidable.
            const result = spawnSync("/bin/ps", ["-o", "command=", "-p", String(process.ppid)], { encoding: "utf8", timeout: 500 });

            parts = result.stdout.trim().split(WHITESPACE_RE);
        }
    } catch {
        return undefined;
    }

    const command = parts
        .filter((part) => part !== "")
        .slice(0, 2)
        .join(" ");

    return command === "" ? undefined : command;
};

/** The diagnostic printed on SIGTERM. */
const formatSignalDiagnostic = (): string => {
    const parent = parentCommand();
    const parentText = parent === undefined ? "" : `, parent: ${parent}`;

    return [
        `${LUNORA_TAG} received SIGTERM after ${String(Math.round(process.uptime()))}s — pid ${String(process.pid)}, ppid ${String(process.ppid)}${parentText}.`,
        `${LUNORA_TAG} The dev server does not stop itself; another process sent this signal (\`lunora dev stop\` does, for the server recorded in .lunora/dev.json). Node does not report the sender. Exit code 143 is this signal, not a workerd crash.`,
    ].join("\n");
};

/** Write the diagnostic synchronously: the process may exit right after this handler, dropping an async stream write. */
const writeSignalDiagnostic = (): void => {
    try {
        writeSync(process.stderr.fd, `${formatSignalDiagnostic()}\n`);
    } catch {
        // A closed/broken stderr must not turn a signal into an uncaught throw.
    }
};

/** The part of `process` the listener touches; a test passes an emitter so no real signal is involved. */
type SignalHost = Pick<NodeJS.Process, "kill" | "listenerCount" | "pid" | "prependListener" | "removeListener">;

/**
 * Install the listener and return its removal. A restart configures the new
 * server before closing the old one, so both are briefly installed; each removal
 * takes only its own listener.
 */
const installSignalDiagnostics = (host: SignalHost = process): (() => void) => {
    const handler = (): void => {
        // First, so every listener that runs after this one counts the same set
        // it would without it. `signal-exit` re-raises only when the listener
        // count equals its own; an extra listener here would stop it.
        host.removeListener("SIGTERM", handler);

        writeSignalDiagnostic();

        // Node has already suppressed the default action for this signal, so
        // with no listener left (a programmatic server) re-raise it to exit.
        if (host.listenerCount("SIGTERM") === 0) {
            host.kill(host.pid, "SIGTERM");
        }
    };

    host.prependListener("SIGTERM", handler);

    return (): void => {
        host.removeListener("SIGTERM", handler);
    };
};

/**
 * Vite plugin (serve-only) that reports a SIGTERM shutdown. See the file header
 * for why the listener removes itself first and when it re-raises.
 */
const signalDiagnosticsPlugin = (): Plugin => {
    const pendingMiddlewareTeardowns: PendingCloseMap = new Map();

    return {
        apply: "serve",
        buildEnd() {
            runPendingClose(pendingMiddlewareTeardowns, this.environment);
        },
        configureServer(server) {
            const cleanup = installSignalDiagnostics();

            registerDevServerClose(server, pendingMiddlewareTeardowns, cleanup);
        },
        name: "lunora:signal-diagnostics",
    };
};

export { formatSignalDiagnostic, installSignalDiagnostics, signalDiagnosticsPlugin };
