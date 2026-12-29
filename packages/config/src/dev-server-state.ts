/**
 * `.lunora/dev.json` — the running dev server's state record.
 *
 * Written when a dev server starts (by `lunora dev` for the wrangler
 * orchestration, or by `@lunora/vite`'s dev-state plugin when the project runs
 * through Vite) and removed on shutdown. `readyAt` lands separately, once the
 * server actually answers — see {@link DevServerState.readyAt}. It doubles as a lockfile: a second
 * `lunora dev` finds a live record and reports the existing instance instead of
 * spawning a conflicting server, and `lunora dev stop|status|logs` resolve the
 * running instance from it. This is what lets AI agents manage a long-running
 * dev server without parsing terminal output or tracking PIDs themselves.
 *
 * Lives next to `.lunora/project.json` (see `linked-project.ts`) — per-checkout,
 * machine-specific, gitignored by convention, and secret-free.
 *
 * Every read is best-effort: a missing file, malformed JSON, or unexpected
 * shape collapses to `undefined`. A record whose PID is no longer alive is
 * stale: `readLiveDevServerState` reports "not running" for it, so a crashed or
 * SIGKILLed server never wedges the next start. A dead background server's
 * record is kept, stamped {@link DevServerState.exitedAt}, until a command that
 * can report the crash reads it; any other record is removed.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { atomicWrite } from "./atomic-write";

/** Directory holding per-checkout Lunora state (gitignored by convention). */
const DEV_STATE_DIR = ".lunora";

/** The dev-server state filename, relative to the project root. */
const DEV_STATE_FILE: string = join(DEV_STATE_DIR, "dev.json");

/** Log file a backgrounded dev server's output is captured to, relative to the project root. */
const DEV_LOG_FILE: string = join(DEV_STATE_DIR, "dev.log");

/**
 * Where `lunora dev` writes the binding manifest by default, relative to the
 * project root.
 *
 * A fixed path so a supervisor can read it without being told one, and next to
 * the state record because the two are read together: this says what the Worker
 * needs and where it will serve, `dev.json` says whether it is serving yet.
 */
const DEV_BINDINGS_FILE: string = join(DEV_STATE_DIR, "dev-bindings.json");

/**
 * Marker env `lunora dev --background` sets on the detached server process
 * (the daemon `lunora dev` or `vite dev`), so it records itself as
 * `background: true` — and, for the CLI daemon, never re-detects an agent and
 * recurses into background mode again.
 */
const DEV_DAEMON_ENV = "LUNORA_DEV_DAEMON";

/** Env carrying the capture-log path into the detached server, recorded in the state file. */
const DEV_LOG_FILE_ENV = "LUNORA_DEV_LOG_FILE";

/**
 * Env carrying the PID of a parent that holds a *provisional* state record it
 * expects the child dev server to supersede. The CLI claims `.lunora/dev.json`
 * with its own PID before spawning the real server (closing the duplicate-start
 * race for the vite flavor and the wrangler daemon), then hands its PID down
 * via this variable; the child's claim (see {@link claimDevServerState}'s
 * `supersedePid`) may replace exactly that record with the authoritative
 * URL + PID.
 */
const DEV_HANDOFF_ENV = "LUNORA_DEV_HANDOFF_PID";

/**
 * Env carrying the PID of the background launcher (`lunora dev --background`) down
 * to every server process it starts, through a daemon if there is one, unlike
 * {@link DEV_HANDOFF_ENV}, which names only the direct parent. A server records it
 * as {@link DevServerState.launcherPid}, so the launcher can tell its own server's
 * record from another launch's when it cleans up after a failed start.
 */
const DEV_LAUNCHER_ENV = "LUNORA_DEV_LAUNCHER_PID";

/** How the recorded dev server runs. */
type DevServerMode = "cli" | "vite";

/** See {@link DevServerState.devVariables}. */
interface DevServerDevVariables {
    directory: string;
    environment?: string;
}

/** The state record persisted to `.lunora/dev.json`. */
interface DevServerState {
    /** Whether the server was detached into the background (`lunora dev --background`). */
    background?: boolean;

    /**
     * Where this session's worker loads its dev vars: the directory beside the wrangler config it runs, and the
     * wrangler environment whose `.dev.vars.<env>` shadows `.dev.vars` there. Written by the process that starts the
     * worker, so `lunora pull` sends the worker the admin token from the file the worker itself reads.
     */
    devVariables?: DevServerDevVariables;

    /**
     * ISO-8601 stamp set when a reader found this background server's process gone.
     * Its crash and log are only reported by `lunora dev status`, a start, `stop` and
     * the MCP status tool, so a reader that cannot report it (`view`, `logs`, the
     * MCP server's URL lookup) keeps the record for them instead of deleting it. A
     * stamped record never reads as live again, even once its pid is recycled.
     */
    exitedAt?: string;

    /**
     * The SQL bindings (`DB (D1)`, `PG (Hyperdrive)`) through which this session's worker reaches a database off
     * this machine, where `.global()` tables live, and the remote ones its triggers can write deployed data through
     * (`FILES (R2)`, `JOBS (Queue)`); `[]` when it reaches none. Written only by the process that
     * starts the worker and knows the config it runs, so it is absent under `--no-worker`, for a worker the
     * project's own Cloudflare plugin or a framework sidecar runs, and while the session is starting:
     * `lunora pull` reads absent as "unknown" and refuses to write.
     */
    externalSql?: string[];

    /**
     * PID of the background launcher behind this record: the one that wrote a
     * provisional record, kept when it re-points `pid` at its child, so only that
     * launcher's handoff (see {@link DEV_HANDOFF_ENV}) replaces the record, never
     * another launch's child. A server that launcher started records it too (see
     * {@link DEV_LAUNCHER_ENV}), so a failed start removes only its own server's record.
     */
    launcherPid?: number;
    /** Absolute path of the log file capturing the server's output, when captured. */
    logFile?: string;
    /** `"cli"` for the `lunora dev` wrangler orchestration, `"vite"` for a Vite dev server. */
    mode: DevServerMode;
    /** PID of the process to signal for shutdown (the orchestrating CLI or the Vite process). */
    pid: number;

    /**
     * `true` while the record is the background launcher's placeholder: `pid` is
     * the launcher (or, after the launcher stopped waiting, the detached child it
     * spawned) and `url` is the origin it guessed before anything listened. The
     * server replaces the whole record with its own pid and resolved URL once it
     * starts, which drops this flag. A provisional record never means a server
     * is serving.
     */
    provisional?: boolean;

    /**
     * ISO-8601 stamp marking when the server at {@link DevServerState.url} was
     * first observed accepting requests — absent until then.
     *
     * The rest of this record exists as soon as the server is STARTING: `url` is
     * the origin it intends to serve on and `pid` is a process that exists, both
     * written before anything is listening. That is enough to find and stop a
     * server, and not enough for a task runner deciding when to start the next
     * thing — which is what this field is for. Poll it rather than sleeping.
     *
     * Deliberately a claim about `url` and nothing else. `lunora dev` observes it
     * by probing; `@lunora/vite` observes it from the listen callback, since its
     * record is only written once Vite has resolved that URL. Both are honest
     * about the one origin this record advertises — neither says anything about a
     * sidecar on another port.
     *
     * Absent forever is a legitimate outcome: a server that never binds, or one
     * slower than the probe was willing to wait. Treat missing as "not ready
     * yet", never as "will never be ready".
     */
    readyAt?: string;

    /**
     * ISO-8601 start time of the process at `pid` — see {@link processStartedAt}. `status` shows uptime from
     * it, and {@link isRecordedProcessCurrent} compares it with the start time the OS reports for `pid`, so it
     * must be when that process started, not when the record was written: a Vite server re-records itself on
     * every in-process restart, hours after its process started. Every writer sets it (a claim requires it);
     * absent only in a record this module did not write, which is never current.
     */
    startedAt?: string;
    /** The embedded studio server's URL, when it runs. */
    studioUrl?: string;

    /**
     * The public quick-tunnel URL `lunora dev --tunnel` was assigned, once
     * cloudflared reports it — absent without `--tunnel`, before the URL
     * arrives, and after the tunnel closes. Lets a `--background` start and
     * `lunora dev status` show a URL that otherwise only reaches the log.
     */
    tunnelUrl?: string;
    /** The primary URL serving the worker/app. */
    url: string;
}

/** What a starting server claims: a record it writes for itself always carries its start time. */
type StampedDevServerState = DevServerState & { startedAt: string };

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object";

/** Read a string field, returning `undefined` for absent/empty/non-string. */
const stringField = (record: Record<string, unknown>, key: string): string | undefined => {
    const value = record[key];

    return typeof value === "string" && value.length > 0 ? value : undefined;
};

/** Read a list of strings, returning `undefined` for an absent field or one holding anything else. */
const stringListField = (record: Record<string, unknown>, key: string): string[] | undefined => {
    const value = record[key];

    return Array.isArray(value) && value.every((entry) => typeof entry === "string") ? value : undefined;
};

/** Read {@link DevServerState.devVariables}, `undefined` for an absent or malformed field. */
const devVariablesField = (record: Record<string, unknown>): DevServerDevVariables | undefined => {
    const value = record["devVariables"];
    const directory = isObject(value) ? stringField(value, "directory") : undefined;

    if (!isObject(value) || directory === undefined) {
        return undefined;
    }

    const environment = stringField(value, "environment");

    return environment === undefined ? { directory } : { directory, environment };
};

/**
 * True when a process with `pid` is currently alive AND signalable by this
 * user. Signal `0` performs the existence check without delivering anything.
 *
 * `EPERM` ("alive but another user's process") deliberately counts as NOT
 * alive here: every dev server this module tracks was spawned by the current
 * user, so a PID we cannot signal is by definition a recycled PID — treating
 * it as running would wedge the lockfile permanently and aim `dev stop`'s
 * kill escalation at an innocent process.
 */
const isProcessAlive = (pid: number): boolean => {
    if (!Number.isInteger(pid) || pid <= 0) {
        return false;
    }

    try {
        process.kill(pid, 0);

        return true;
    } catch {
        return false;
    }
};

/** Tolerated skew between {@link DevServerState.startedAt} and the start time the OS reports for the pid. */
const START_TIME_SKEW_MS = 10_000;

/**
 * Kernel clock-tick rate backing `/proc/<pid>/stat`'s `starttime` field.
 * Linux fixes `USER_HZ` at 100 for userspace on every mainstream platform,
 * independent of the kernel's internal HZ.
 */
const LINUX_CLOCK_TICKS_PER_SECOND = 100;

/**
 * Wall-clock start time of `pid` in epoch ms, or `undefined` where the
 * platform doesn't expose it cheaply (non-Linux) or the read fails. Combines
 * `/proc/<pid>/stat` field 22 (`starttime`, in clock ticks since boot) with
 * `/proc/stat`'s `btime` (boot time, epoch seconds).
 */
const processStartTimeMs = (pid: number): number | undefined => {
    if (process.platform !== "linux") {
        return undefined;
    }

    try {
        const stat = readFileSync(`/proc/${String(pid)}/stat`, "utf8");
        // The comm field is parenthesized and may itself contain spaces or
        // parens — split after the LAST `)`, then `starttime` (field 22
        // overall) is the 20th of the remaining space-separated fields.
        const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
        const startTicks = Number(fields[19]);
        const bootLine = readFileSync("/proc/stat", "utf8")
            .split("\n")
            .find((line) => line.startsWith("btime "));
        const bootSeconds = Number(bootLine?.slice("btime ".length));

        if (!Number.isFinite(startTicks) || !Number.isFinite(bootSeconds)) {
            return undefined;
        }

        return bootSeconds * 1000 + (startTicks / LINUX_CLOCK_TICKS_PER_SECOND) * 1000;
    } catch {
        return undefined;
    }
};

/**
 * The {@link DevServerState.startedAt} stamp for a record naming this process's own pid. Read from the same source
 * {@link isRecordedProcessCurrent} compares against where there is one: Node's own start time trails it by however
 * long the process ran before it exec'd into node (`sh -c "slow-step && exec vite"`).
 */
const processStartedAt = (): string => new Date(processStartTimeMs(process.pid) ?? performance.timeOrigin).toISOString();

/**
 * True when the record's PID verifiably still refers to the dev server that
 * wrote the record — not merely "some process exists with that number". `dev
 * stop` signals this pid, so a record that cannot prove it is rejected: one
 * without a parseable `startedAt` (every writer sets it) or with one in the
 * future. Where the platform exposes a process's start time (Linux), it must
 * also match `startedAt` within the skew: a process that started later is a
 * recycled PID wearing the corpse's number, and one that started earlier is
 * some other process the record was pointed at.
 * A record stamped {@link DevServerState.exitedAt} is never current.
 */
const isRecordedProcessCurrent = (state: DevServerState): boolean => {
    if (state.exitedAt !== undefined || !isProcessAlive(state.pid)) {
        return false;
    }

    const recordedAtMs = state.startedAt === undefined ? Number.NaN : Date.parse(state.startedAt);

    if (Number.isNaN(recordedAtMs) || recordedAtMs > Date.now() + START_TIME_SKEW_MS) {
        return false;
    }

    const actualStartMs = processStartTimeMs(state.pid);

    return actualStartMs === undefined || Math.abs(actualStartMs - recordedAtMs) <= START_TIME_SKEW_MS;
};

/**
 * Read the state record from `.lunora/dev.json`, or `undefined` when there is
 * no usable record. Best-effort; performs NO liveness check — use
 * {@link readLiveDevServerState} for "is a dev server actually running".
 */
const readDevServerState = (projectRoot: string): DevServerState | undefined => {
    const path = join(projectRoot, DEV_STATE_FILE);

    if (!existsSync(path)) {
        return undefined;
    }

    let parsed: unknown;

    try {
        parsed = JSON.parse(readFileSync(path, "utf8"));
    } catch {
        return undefined;
    }

    if (!isObject(parsed) || typeof parsed["pid"] !== "number") {
        return undefined;
    }

    const url = stringField(parsed, "url");

    if (url === undefined) {
        return undefined;
    }

    return {
        background: parsed["background"] === true,
        devVariables: devVariablesField(parsed),
        exitedAt: stringField(parsed, "exitedAt"),
        externalSql: stringListField(parsed, "externalSql"),
        launcherPid: typeof parsed["launcherPid"] === "number" ? parsed["launcherPid"] : undefined,
        logFile: stringField(parsed, "logFile"),
        mode: parsed["mode"] === "vite" ? "vite" : "cli",
        pid: parsed["pid"],
        provisional: parsed["provisional"] === true ? true : undefined,
        readyAt: stringField(parsed, "readyAt"),
        startedAt: stringField(parsed, "startedAt"),
        studioUrl: stringField(parsed, "studioUrl"),
        tunnelUrl: stringField(parsed, "tunnelUrl"),
        url,
    };
};

/**
 * Write the state record to `.lunora/dev.json`, creating the `.lunora/`
 * directory when absent. Returns the absolute path written, or `undefined`
 * when the write failed (state is convenience metadata — a read-only checkout
 * must never crash dev startup). The write goes through a temp file and a
 * rename: `status` polls this file while servers write it, and an in-place
 * write could be read half-done or, interrupted, lose a crash record.
 */
const writeDevServerState = (projectRoot: string, state: DevServerState): string | undefined => {
    try {
        mkdirSync(join(projectRoot, DEV_STATE_DIR), { recursive: true });

        const path = join(projectRoot, DEV_STATE_FILE);

        atomicWrite(path, `${JSON.stringify(state, undefined, 2)}\n`);

        return path;
    } catch {
        return undefined;
    }
};

/**
 * Merge `patch` into the existing state record, when one exists. Used by the
 * CLI to stamp `background`/`logFile` onto the record the Vite plugin wrote.
 * Returns the merged record, or `undefined` when there was nothing to update.
 *
 * Pass `expectedPid` to patch only while the record still belongs to that
 * process — the counterpart to {@link clearDevServerState}'s guard, and needed
 * by any patch that can land LATE. A readiness stamp is the case in point: this
 * process's server can answer after a newer one has replaced the record, and an
 * unguarded merge would mark that newer server ready on the old one's behalf.
 */
const updateDevServerState = (projectRoot: string, patch: Partial<DevServerState>, options?: { expectedPid?: number }): DevServerState | undefined => {
    const existing = readDevServerState(projectRoot);

    if (existing === undefined) {
        return undefined;
    }

    if (options?.expectedPid !== undefined && existing.pid !== options.expectedPid) {
        return undefined;
    }

    const merged = { ...existing, ...patch };

    writeDevServerState(projectRoot, merged);

    return merged;
};

/**
 * Whether a record reports a server that is accepting requests, as opposed to
 * one that has merely started. Lives here so the CLI's `status`, its JSON
 * output, and any future reader cannot each invent their own answer.
 */
const isDevServerReady = (state: Pick<DevServerState, "readyAt"> | undefined): boolean => state?.readyAt !== undefined;

/** Where a recorded dev server is in its start, as {@link devServerPhase} names it. */
type DevServerPhase = "launching" | "ready" | "starting";

/**
 * `launching` while the record is still the background launcher's placeholder
 * (its pid and URL change once the server starts), `starting` once the server
 * recorded itself but has not answered, `ready` once it has.
 */
const devServerPhase = (state: Pick<DevServerState, "provisional" | "readyAt">): DevServerPhase => {
    if (state.provisional === true) {
        return "launching";
    }

    return isDevServerReady(state) ? "ready" : "starting";
};

/**
 * Remove `.lunora/dev.json`. Idempotent and never throws. When `expectedPid`
 * is given, the file is only removed while it still records that PID — so a
 * shutting-down server can't clobber the record a newer server just wrote.
 */
const clearDevServerState = (projectRoot: string, expectedPid?: number): void => {
    try {
        if (expectedPid !== undefined) {
            const current = readDevServerState(projectRoot);

            if (current !== undefined && current.pid !== expectedPid) {
                return;
            }
        }

        rmSync(join(projectRoot, DEV_STATE_FILE), { force: true });
    } catch {
        /* best-effort */
    }
};

/**
 * The state record of a dev server that is verifiably running right now, or
 * `undefined`. A record whose PID is dead, or recycled onto a different process
 * (see {@link isRecordedProcessCurrent}), is stale. A stale background record is
 * stamped {@link DevServerState.exitedAt} and kept, so the crash still reaches the
 * next `status` or start; any other stale record is removed.
 */
const readLiveDevServerState = (projectRoot: string): DevServerState | undefined => {
    const state = readDevServerState(projectRoot);

    if (state === undefined) {
        return undefined;
    }

    if (isRecordedProcessCurrent(state)) {
        return state;
    }

    if (state.background !== true) {
        clearDevServerState(projectRoot, state.pid);
    } else if (state.exitedAt === undefined) {
        updateDevServerState(projectRoot, { exitedAt: new Date().toISOString() }, { expectedPid: state.pid });
    }

    return undefined;
};

/** Result of {@link claimDevServerState}: claimed, or lost to the live server already recorded. */
interface ClaimDevServerStateResult {
    /**
     * `true` when both exclusive creates lost to records that died as fast as they
     * appeared: other starts are racing for the file. Absent when the file merely
     * could not be written, which a read-only checkout must be able to live with.
     */
    contended?: boolean;
    /** The live record that won the race, when `ok` is `false`; absent when the file could not be claimed at all. */
    existing?: DevServerState;
    /** Whether this process now owns the record. */
    ok: boolean;
}

/**
 * Resolve an exclusive-create conflict for {@link claimDevServerState}:
 * someone holds the file. Live (and not us) → they won — unless it is the
 * provisional record this claim was spawned to supersede. `undefined` means
 * the incumbent was gone or dead (and is now removed), so the exclusive create
 * should be retried.
 */
const resolveClaimConflict = (projectRoot: string, state: StampedDevServerState, supersedePid: number | undefined): ClaimDevServerStateResult | undefined => {
    const existing = readDevServerState(projectRoot);

    if (existing === undefined) {
        return undefined;
    }

    // A dead record, kept or not, loses to a new server; removing it lets the retried exclusive create win.
    if (!isRecordedProcessCurrent(existing)) {
        clearDevServerState(projectRoot, existing.pid);

        return undefined;
    }

    // The handed-down placeholder is matched by its launcher, not its pid: when the
    // launcher stops waiting it re-points the placeholder at the child it spawned,
    // which for a Vite project is the package-manager wrapper, not the server that
    // claims here. Losing that race left the placeholder in place for good.
    if (supersedePid !== undefined && (existing.pid === supersedePid || (existing.provisional === true && existing.launcherPid === supersedePid))) {
        return { ok: writeDevServerState(projectRoot, state) !== undefined };
    }

    if (existing.pid !== state.pid) {
        return { existing, ok: false };
    }

    // Our own pid already owns the record (restart in-process) — refresh it,
    // keeping the tunnel URL another process (`lunora dev --tunnel`) wrote into
    // it: the tunnel outlives the restart, and the refreshed record must not
    // stop advertising it.
    return { ok: writeDevServerState(projectRoot, { ...state, tunnelUrl: state.tunnelUrl ?? existing.tunnelUrl }) !== undefined };
};

/**
 * Atomically claim `.lunora/dev.json` for a starting dev server. Unlike
 * {@link writeDevServerState}, the create is exclusive (`wx`), which closes
 * the check-then-write race where two near-simultaneous starts both read "no
 * server", both spawn, and the second silently clobbers the first's record —
 * leaving `dev stop` blind to the survivor. On losing the race to a LIVE
 * server the claim fails with that record; a stale incumbent is cleared and
 * the claim retried. Still best-effort on I/O errors: an unwritable checkout
 * degrades to the plain (non-exclusive) write, never a crash.
 *
 * `supersedePid` names ONE live record this claim may replace instead of
 * losing to: the provisional record a parent CLI wrote before spawning this
 * server (handed down via {@link DEV_HANDOFF_ENV}). A provisional record whose
 * `launcherPid` is that parent is replaced too, whichever pid it carries now.
 * Any other live record still wins.
 */
const claimDevServerState = (projectRoot: string, state: StampedDevServerState, options?: { supersedePid?: number }): ClaimDevServerStateResult => {
    const path = join(projectRoot, DEV_STATE_FILE);
    const payload = `${JSON.stringify(state, undefined, 2)}\n`;

    for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
            mkdirSync(join(projectRoot, DEV_STATE_DIR), { recursive: true });
            writeFileSync(path, payload, { encoding: "utf8", flag: "wx" });

            return { ok: true };
        } catch (error: unknown) {
            if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
                // Permission/IO problem, not a race — fall back to the
                // best-effort write so a read-only checkout behaves as before.
                return { ok: writeDevServerState(projectRoot, state) !== undefined };
            }

            const resolved = resolveClaimConflict(projectRoot, state, options?.supersedePid);

            if (resolved !== undefined) {
                return resolved;
            }
        }
    }

    // Both exclusive creates lost to records that died as fast as they appeared. An
    // unguarded write now could replace a server that claimed in the meantime.
    return { contended: true, ok: false };
};

export type { ClaimDevServerStateResult, DevServerDevVariables, DevServerMode, DevServerPhase, DevServerState, StampedDevServerState };
export {
    claimDevServerState,
    clearDevServerState,
    DEV_BINDINGS_FILE,
    DEV_DAEMON_ENV,
    DEV_HANDOFF_ENV,
    DEV_LAUNCHER_ENV,
    DEV_LOG_FILE,
    DEV_LOG_FILE_ENV,
    DEV_STATE_DIR,
    DEV_STATE_FILE,
    devServerPhase,
    isDevServerReady,
    isProcessAlive,
    isRecordedProcessCurrent,
    processStartedAt,
    readDevServerState,
    readLiveDevServerState,
    updateDevServerState,
    writeDevServerState,
};
