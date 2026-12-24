/** `lunora dev stop`: signal the server `.lunora/dev.json` records, escalate when it stalls, and clear the record. */
import { spawnSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

import type { DevServerState } from "@lunora/config";
import { clearDevServerState, isRecordedProcessCurrent, readDevServerState } from "@lunora/config";

import { POLL_INTERVAL_MS } from "../../util/dev-probe";
import type { Logger } from "../../util/logger";
import { printJson } from "../../util/output-format";
import { reportNotRunning } from "./existing-server";

/** Grace period `dev stop` allows for a clean SIGTERM shutdown before SIGKILL. */
const STOP_GRACE_MS = 10_000;

/**
 * Process-group id of `pid` via `ps` (POSIX only), or `undefined`. The
 * recorded PID is not necessarily a group leader — a Vite background record
 * holds Vite's PID while the detached group is led by the package-manager
 * wrapper — so the group must be looked up, never assumed to equal the PID.
 */
const processGroupId = (pid: number): number | undefined => {
    try {
        // eslint-disable-next-line sonarjs/no-os-command-from-path -- `ps` must resolve from PATH (POSIX standard tool); args are fixed and no shell is involved
        const result = spawnSync("ps", ["-o", "pgid=", "-p", String(pid)], { encoding: "utf8" });
        const pgid = Number.parseInt(result.stdout.trim(), 10);

        return Number.isInteger(pgid) && pgid > 0 ? pgid : undefined;
    } catch {
        return undefined;
    }
};

/** The signal seam `dev stop` drives — `process.kill` in production, recorded in tests. */
type SignalFunction = (pid: number, signal: NodeJS.Signals) => void;

/** The `spawnSync` seam the win32 `taskkill` escalation drives — the real `spawnSync` in production, recorded in tests. */
type SpawnSyncFunction = (command: string, args: ReadonlyArray<string>, options: { stdio: "ignore" }) => unknown;

/**
 * Force-kill escalation after a stalled graceful shutdown, scoped by platform
 * and by how the server was started.
 *
 * Windows has no POSIX process groups, so `taskkill /T /F` fells the whole
 * child tree (wrangler/workerd/vite children would otherwise be orphaned
 * holding the port). On POSIX, a BACKGROUND record was detached into its own
 * process group containing only our children, so the group is killed
 * (resolved via {@link processGroupId} — the recorded PID may not be its
 * leader). A FOREGROUND record gets a single-PID kill only: the foreground
 * CLI may share a process group with the user's shell job (no job control
 * under `sh -c`), so a group kill could fell innocent processes.
 *
 * `platform` and `spawnSyncImpl` are injection seams (defaulting to the real
 * `process.platform` / `spawnSync`), following the same convention as the
 * `signal` parameter — they let tests drive the win32 `taskkill` branch
 * without a Windows host.
 */
const forceKillRecordedServer = (
    state: DevServerState,
    signal: SignalFunction,
    platform: NodeJS.Platform = process.platform,
    spawnSyncImpl: SpawnSyncFunction = spawnSync,
): void => {
    if (platform === "win32") {
        try {
            spawnSyncImpl("taskkill", ["/pid", String(state.pid), "/T", "/F"], { stdio: "ignore" });
        } catch {
            /* already gone */
        }

        return;
    }

    if (state.background === true) {
        try {
            signal(-(processGroupId(state.pid) ?? state.pid), "SIGKILL");

            return;
        } catch {
            /* group gone or unkillable — fall through to the single PID */
        }
    }

    try {
        signal(state.pid, "SIGKILL");
    } catch {
        /* already gone */
    }
};

/** The `stop` output when another dev server claimed the record while this stop was clearing a dead one. */
const reportStartedDuringStop = (options: { json: boolean; logger: Logger }, replacement: DevServerState): void => {
    if (options.json) {
        printJson({ pid: replacement.pid, running: true, stopped: false, url: replacement.url });

        return;
    }

    options.logger.warn(
        `A dev server started at ${replacement.url} (pid ${String(replacement.pid)}) while this stop ran; run \`lunora dev stop\` again to stop it.`,
    );
};

/**
 * `stop` with no live server recorded. The stale record is dropped only while it is
 * still the one read: unguarded, the clear would race a concurrent `lunora dev` that
 * claimed a fresh record in between, orphaning that server from `stop`/`status`/`logs`.
 */
const stopWithoutLiveServer = (options: { cwd: string; json: boolean; logger: Logger }, state: DevServerState | undefined): void => {
    if (state !== undefined) {
        clearDevServerState(options.cwd, state.pid);

        // The guarded clear kept a record another start claimed in between: that server runs.
        const replacement = readDevServerState(options.cwd);

        if (replacement !== undefined && replacement.pid !== state.pid && isRecordedProcessCurrent(replacement)) {
            reportStartedDuringStop(options, replacement);

            return;
        }
    }

    reportNotRunning(options, state?.background === true ? state : undefined, { stopped: false });
};

interface StopCommandOptions {
    /** Injection seam for tests — defaults to {@link isRecordedProcessCurrent} against the record. */
    alive?: (pid: number) => boolean;
    cwd: string;
    json: boolean;
    logger: Logger;
    /** Injection seam for tests — defaults to `process.platform`. */
    platform?: NodeJS.Platform;
    /** Injection seam for tests — defaults to {@link POLL_INTERVAL_MS} / {@link STOP_GRACE_MS}. */
    pollIntervalMs?: number;
    /** Injection seam for tests — defaults to `process.kill`. */
    signal?: SignalFunction;
    /** Injection seam for tests — defaults to the real `spawnSync` (used by the win32 `taskkill` escalation). */
    spawnSyncImpl?: SpawnSyncFunction;
    stopGraceMs?: number;
}

/**
 * Report a force-kill that did not land (e.g. win32 `taskkill` exiting
 * non-zero, or an EPERM'd SIGKILL): the stop must not read as success — keep
 * the record so a retry can still target the server, and fail the command.
 */
const reportSurvivedForceKill = (state: DevServerState, options: StopCommandOptions): { code: number } => {
    if (options.json) {
        printJson({ pid: state.pid, stopped: false });
    } else {
        options.logger.error(
            `dev server (pid ${String(state.pid)}) survived the force-kill — record kept; retry \`lunora dev stop\` or kill the process manually.`,
        );
    }

    return { code: 1 };
};

/**
 * `lunora dev stop` — SIGTERM the recorded dev server, escalate after a grace
 * period (see {@link forceKillRecordedServer}), verify the kill landed, and
 * clear the state record. Idempotent: stopping when nothing runs succeeds
 * silently. The record's PID is verified to still be the process that wrote it
 * (PID-reuse guard) before anything is signalled.
 */
const runDevStop = async (options: StopCommandOptions): Promise<{ code: number }> => {
    const { cwd, logger } = options;
    const state = readDevServerState(cwd);
    const alive = options.alive ?? ((pid: number): boolean => pid === state?.pid && isRecordedProcessCurrent(state));
    const signal =
        options.signal ??
        ((pid: number, sig: NodeJS.Signals): void => {
            process.kill(pid, sig);
        });
    const pollInterval = options.pollIntervalMs ?? POLL_INTERVAL_MS;
    const grace = options.stopGraceMs ?? STOP_GRACE_MS;
    const platform = options.platform ?? process.platform;
    const spawnSyncImpl = options.spawnSyncImpl ?? spawnSync;

    if (state === undefined || !alive(state.pid)) {
        stopWithoutLiveServer({ cwd, json: options.json, logger }, state);

        return { code: 0 };
    }

    if (!options.json) {
        logger.info(`Stopping dev server at ${state.url} (pid ${String(state.pid)})…`);
    }

    try {
        signal(state.pid, "SIGTERM");
    } catch {
        /* died between the alive check and the signal — that's a stop */
    }

    const deadline = Date.now() + grace;

    while (alive(state.pid) && Date.now() < deadline) {
        // eslint-disable-next-line no-await-in-loop -- graceful-shutdown polling: re-check liveness each tick.
        await sleep(pollInterval);
    }

    if (alive(state.pid)) {
        forceKillRecordedServer(state, signal, platform, spawnSyncImpl);
        await sleep(pollInterval);

        if (alive(state.pid)) {
            return reportSurvivedForceKill(state, options);
        }
    }

    // The server clears its own record on clean shutdown; this covers the
    // SIGKILL path (and is a no-op when the record is already gone).
    clearDevServerState(cwd, state.pid);

    if (options.json) {
        printJson({ pid: state.pid, stopped: true });
    } else {
        logger.success(`Stopped dev server (pid ${String(state.pid)}).`);
    }

    return { code: 0 };
};

export default runDevStop;
