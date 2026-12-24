import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
    claimDevServerState,
    clearDevServerState,
    DEV_STATE_DIR,
    DEV_STATE_FILE,
    isProcessAlive,
    isRecordedProcessCurrent,
    processStartedAt,
    readDevServerState,
    readLiveDevServerState,
    updateDevServerState,
    writeDevServerState,
} from "../src/dev-server-state";

/** Every `writeFileSync` the module under test makes, so a test can tell an exclusive create from an overwrite. */
const fileWrites: { flag: string | undefined; path: string }[] = [];

/** When set, the next write lands half its content and then fails, as an interrupted process would leave it. */
let tearNextWrite: true | undefined;

/** When set, every exclusive create first finds a record of a server that has already died, as racing starts would leave it. */
let contendExclusiveCreates: true | undefined;

vi.mock(import("node:fs"), async (importOriginal) => {
    const actual = await importOriginal();

    return {
        ...actual,
        writeFileSync: (...arguments_: Parameters<typeof actual.writeFileSync>) => {
            const options = arguments_[2];

            fileWrites.push({ flag: typeof options === "object" && options !== null ? options.flag?.toString() : undefined, path: String(arguments_[0]) });

            if (
                contendExclusiveCreates === true &&
                String(arguments_[0]).endsWith("dev.json") &&
                options !== null &&
                typeof options === "object" &&
                options.flag === "wx"
            ) {
                // A pid above every platform's pid_max, so the record reads as dead.
                actual.writeFileSync(arguments_[0], `${JSON.stringify({ background: true, mode: "cli", pid: 2 ** 30, url: "http://localhost:8790" })}\n`);
            }

            if (tearNextWrite === true) {
                tearNextWrite = undefined;
                actual.writeFileSync(arguments_[0], typeof arguments_[1] === "string" ? arguments_[1].slice(0, 10) : "");

                throw new Error("EIO: write interrupted");
            }

            actual.writeFileSync(...arguments_);
        },
    };
});

/** A PID that is effectively never alive: beyond every platform's pid_max. */
const DEAD_PID = 2 ** 30;

describe("dev-server-state", () => {
    let workdir: string;

    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-dev-state-"));
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("round-trips a written state, creating .lunora/ on demand", () => {
        expect.assertions(2);

        const path = writeDevServerState(workdir, {
            background: true,
            devVariables: { directory: join(workdir, "config"), environment: "staging" },
            exitedAt: "2026-01-01T00:00:05.000Z",
            externalSql: ["DB (D1)"],
            launcherPid: 1234,
            logFile: join(workdir, "dev.log"),
            mode: "cli",
            pid: 4321,
            provisional: true,
            readyAt: "2026-01-01T00:00:02.000Z",
            startedAt: "2026-01-01T00:00:00.000Z",
            studioUrl: "http://127.0.0.1:6173",
            tunnelUrl: "https://quiet-marble-otter.trycloudflare.com",
            url: "http://localhost:8787",
        });

        expect(path).toBe(join(workdir, DEV_STATE_FILE));
        expect(readDevServerState(workdir)).toStrictEqual({
            background: true,
            devVariables: { directory: join(workdir, "config"), environment: "staging" },
            exitedAt: "2026-01-01T00:00:05.000Z",
            externalSql: ["DB (D1)"],
            launcherPid: 1234,
            logFile: join(workdir, "dev.log"),
            mode: "cli",
            pid: 4321,
            provisional: true,
            readyAt: "2026-01-01T00:00:02.000Z",
            startedAt: "2026-01-01T00:00:00.000Z",
            studioUrl: "http://127.0.0.1:6173",
            tunnelUrl: "https://quiet-marble-otter.trycloudflare.com",
            url: "http://localhost:8787",
        });
    });

    it("keeps the previous record when a write is torn halfway", () => {
        expect.assertions(2);

        writeDevServerState(workdir, { background: true, mode: "cli", pid: DEAD_PID, startedAt: processStartedAt(), url: "http://localhost:8787" });
        tearNextWrite = true;

        expect(writeDevServerState(workdir, { mode: "cli", pid: process.pid, startedAt: processStartedAt(), url: "http://localhost:8788" })).toBeUndefined();
        expect(readDevServerState(workdir)).toMatchObject({ pid: DEAD_PID, url: "http://localhost:8787" });
    });

    it("returns undefined for a missing state file", () => {
        expect.assertions(1);

        expect(readDevServerState(workdir)).toBeUndefined();
    });

    it("returns undefined for malformed JSON or a record missing pid/url", () => {
        expect.assertions(2);

        writeDevServerState(workdir, { mode: "vite", pid: 1, startedAt: processStartedAt(), url: "http://localhost:5173" });
        writeFileSync(join(workdir, DEV_STATE_DIR, "dev.json"), "{ not json", "utf8");

        expect(readDevServerState(workdir)).toBeUndefined();

        writeFileSync(join(workdir, DEV_STATE_DIR, "dev.json"), JSON.stringify({ pid: 1 }), "utf8");

        expect(readDevServerState(workdir)).toBeUndefined();
    });

    it("clearDevServerState is idempotent and honours expectedPid", () => {
        expect.assertions(3);

        writeDevServerState(workdir, { mode: "cli", pid: 111, startedAt: processStartedAt(), url: "http://localhost:8787" });

        // A stale server (pid 222) must not clobber the newer record (pid 111).
        clearDevServerState(workdir, 222);

        expect(readDevServerState(workdir)?.pid).toBe(111);

        clearDevServerState(workdir, 111);

        expect(readDevServerState(workdir)).toBeUndefined();

        // Clearing again (nothing on disk) must not throw.
        clearDevServerState(workdir);

        expect(readDevServerState(workdir)).toBeUndefined();
    });

    it("updateDevServerState merges a patch into the existing record", () => {
        expect.assertions(3);

        expect(updateDevServerState(workdir, { background: true })).toBeUndefined();

        writeDevServerState(workdir, { mode: "vite", pid: 7, startedAt: processStartedAt(), url: "http://localhost:5173" });

        const merged = updateDevServerState(workdir, { background: true, logFile: join(workdir, "dev.log") });

        expect(merged?.background).toBe(true);
        expect(readDevServerState(workdir)?.logFile).toBe(join(workdir, "dev.log"));
    });

    it("keeps the recorded tunnel URL when its own owner refreshes the record", () => {
        expect.assertions(2);

        const tunnelUrl = "https://quiet-marble-otter.trycloudflare.com";

        writeDevServerState(workdir, { mode: "vite", pid: process.pid, tunnelUrl, startedAt: processStartedAt(), url: "http://localhost:5173" });

        const claim = claimDevServerState(workdir, { mode: "vite", pid: process.pid, startedAt: processStartedAt(), url: "http://localhost:5174" });

        expect(claim.ok).toBe(true);
        expect(readDevServerState(workdir)).toMatchObject({ tunnelUrl, url: "http://localhost:5174" });
    });

    it("isProcessAlive: own pid is alive, an impossible pid is not", () => {
        expect.assertions(3);

        expect(isProcessAlive(process.pid)).toBe(true);
        expect(isProcessAlive(DEAD_PID)).toBe(false);
        expect(isProcessAlive(-1)).toBe(false);
    });

    it("readLiveDevServerState returns a live record and clears a stale one", () => {
        expect.assertions(3);

        writeDevServerState(workdir, { mode: "cli", pid: process.pid, startedAt: processStartedAt(), url: "http://localhost:8787" });

        expect(readLiveDevServerState(workdir)?.pid).toBe(process.pid);

        writeDevServerState(workdir, { mode: "cli", pid: DEAD_PID, startedAt: processStartedAt(), url: "http://localhost:8787" });

        expect(readLiveDevServerState(workdir)).toBeUndefined();
        // The stale record was removed on the spot.
        expect(readDevServerState(workdir)).toBeUndefined();
    });

    it("readLiveDevServerState keeps a dead background record for the next status, stamped as exited", () => {
        expect.assertions(4);

        writeDevServerState(workdir, { background: true, mode: "cli", pid: DEAD_PID, startedAt: processStartedAt(), url: "http://localhost:8787" });

        expect(readLiveDevServerState(workdir)).toBeUndefined();

        const exitedAt = readDevServerState(workdir)?.exitedAt;

        expect(exitedAt).toBeDefined();
        expect(readLiveDevServerState(workdir)).toBeUndefined();
        // A second read keeps the first stamp rather than rewriting it.
        expect(readDevServerState(workdir)?.exitedAt).toBe(exitedAt);
    });

    it("never reads a record stamped as exited as live, even when its pid is alive again", () => {
        expect.assertions(3);

        const recycled = {
            background: true,
            exitedAt: new Date().toISOString(),
            mode: "cli" as const,
            pid: process.pid,
            startedAt: processStartedAt(),
            url: "http://localhost:8787",
        };

        writeDevServerState(workdir, recycled);

        expect(isRecordedProcessCurrent(recycled)).toBe(false);
        expect(readLiveDevServerState(workdir)).toBeUndefined();
        expect(readDevServerState(workdir)?.exitedAt).toBe(recycled.exitedAt);
    });

    it("claimDevServerState gives up rather than overwrite when every exclusive create loses", () => {
        expect.assertions(2);

        contendExclusiveCreates = true;

        try {
            expect(claimDevServerState(workdir, { mode: "vite", pid: process.pid, startedAt: processStartedAt(), url: "http://localhost:5173" })).toStrictEqual(
                {
                    contended: true,
                    ok: false,
                },
            );
            // Nothing was written over the record on this claim's behalf.
            expect(readDevServerState(workdir)?.pid).not.toBe(process.pid);
        } finally {
            contendExclusiveCreates = undefined;
        }
    });

    it("claimDevServerState replaces a record kept for a dead background server", () => {
        expect.assertions(3);

        writeDevServerState(workdir, {
            background: true,
            exitedAt: new Date().toISOString(),
            mode: "cli",
            pid: process.ppid,
            startedAt: processStartedAt(),
            url: "http://localhost:8787",
        });
        fileWrites.length = 0;

        expect(claimDevServerState(workdir, { mode: "vite", pid: process.pid, startedAt: processStartedAt(), url: "http://localhost:5173" })).toStrictEqual({
            ok: true,
        });
        expect(readDevServerState(workdir)).toMatchObject({ exitedAt: undefined, pid: process.pid });
        // The record that won was an exclusive create; a plain overwrite would also replace a server that claimed in between.
        expect(fileWrites.findLast((write) => write.path.endsWith("dev.json"))?.flag).toBe("wx");
    });

    it("treats a recycled PID as stale (record predates the process's start)", () => {
        expect.assertions(2);

        // A record claiming this very process started before 1970-01-02 can
        // only be a recycled PID: this process verifiably started later. The
        // start-time guard only runs where /proc exposes it (Linux) — on other
        // platforms liveness alone decides, so assert conditionally.
        const impossiblyOld = { mode: "cli" as const, pid: process.pid, startedAt: "1970-01-02T00:00:00.000Z", url: "http://localhost:8787" };
        const expectStale = process.platform === "linux";

        expect(isRecordedProcessCurrent(impossiblyOld)).toBe(!expectStale);

        writeDevServerState(workdir, impossiblyOld);

        expect(readLiveDevServerState(workdir)?.pid).toBe(expectStale ? undefined : process.pid);
    });

    it("never reads a record without startedAt as live, and lets a new server claim over it", () => {
        expect.assertions(4);

        mkdirSync(join(workdir, DEV_STATE_DIR));
        writeFileSync(join(workdir, DEV_STATE_DIR, "dev.json"), JSON.stringify({ mode: "cli", pid: process.pid, url: "http://localhost:8787" }), "utf8");

        const unstamped = readDevServerState(workdir);

        expect(unstamped === undefined ? undefined : isRecordedProcessCurrent(unstamped)).toBe(false);
        expect(readLiveDevServerState(workdir)).toBeUndefined();

        writeFileSync(join(workdir, DEV_STATE_DIR, "dev.json"), JSON.stringify({ mode: "cli", pid: process.pid, url: "http://localhost:8787" }), "utf8");

        expect(claimDevServerState(workdir, { mode: "vite", pid: process.pid, startedAt: processStartedAt(), url: "http://localhost:5173" })).toStrictEqual({
            ok: true,
        });
        expect(readDevServerState(workdir)?.url).toBe("http://localhost:5173");
    });

    it("never reads a record with an unparseable or future startedAt as live", () => {
        expect.assertions(2);

        const garbled = { mode: "cli" as const, pid: process.pid, startedAt: "yesterday", url: "http://localhost:8787" };
        const future = { mode: "cli" as const, pid: process.pid, startedAt: new Date(Date.now() + 3_600_000).toISOString(), url: "http://localhost:8787" };

        expect(isRecordedProcessCurrent(garbled)).toBe(false);
        expect(isRecordedProcessCurrent(future)).toBe(false);
    });

    it.runIf(process.platform === "linux")("treats a record stamped well after the process started as pointing at another process", () => {
        expect.assertions(2);

        // Half an hour after this process started is in the past once the clock moves an hour on, so only the start
        // time the OS reports for the pid can reject it.
        const lateStamp = {
            mode: "cli" as const,
            pid: process.pid,
            startedAt: new Date(performance.timeOrigin + 1_800_000).toISOString(),
            url: "http://localhost:8787",
        };

        vi.useFakeTimers({ now: performance.timeOrigin + 3_600_000, toFake: ["Date"] });

        try {
            expect(isRecordedProcessCurrent(lateStamp)).toBe(false);
            expect(isRecordedProcessCurrent({ ...lateStamp, startedAt: processStartedAt() })).toBe(true);
        } finally {
            vi.useRealTimers();
        }
    });

    it("claimDevServerState creates exclusively and reports a live incumbent", () => {
        expect.assertions(5);

        const first = claimDevServerState(workdir, { mode: "cli", pid: process.pid, startedAt: processStartedAt(), url: "http://localhost:8787" });

        expect(first.ok).toBe(true);
        expect(readDevServerState(workdir)?.pid).toBe(process.pid);

        // A second claimant loses to the live incumbent and gets its record.
        const second = claimDevServerState(workdir, { mode: "vite", pid: DEAD_PID, startedAt: processStartedAt(), url: "http://localhost:5173" });

        expect(second.ok).toBe(false);
        expect(second.existing?.pid).toBe(process.pid);
        // The incumbent's record is untouched.
        expect(readDevServerState(workdir)?.mode).toBe("cli");
    });

    it("claimDevServerState clears a stale incumbent and claims over it", () => {
        expect.assertions(2);

        writeDevServerState(workdir, { mode: "cli", pid: DEAD_PID, startedAt: processStartedAt(), url: "http://localhost:8787" });

        const claim = claimDevServerState(workdir, { mode: "vite", pid: process.pid, startedAt: processStartedAt(), url: "http://localhost:5173" });

        expect(claim.ok).toBe(true);
        expect(readDevServerState(workdir)?.pid).toBe(process.pid);
    });

    it("claimDevServerState supersedes exactly the named provisional record", () => {
        expect.assertions(4);

        // The parent CLI's provisional record (a live pid — use our own).
        writeDevServerState(workdir, { mode: "cli", pid: process.pid, startedAt: processStartedAt(), url: "http://localhost:5173" });

        // The spawned server may replace the record it was handed (supersedePid).
        const takeover = claimDevServerState(
            workdir,
            { mode: "vite", pid: 99_999, startedAt: processStartedAt(), url: "http://localhost:5199" },
            { supersedePid: process.pid },
        );

        expect(takeover.ok).toBe(true);
        expect(readDevServerState(workdir)?.url).toBe("http://localhost:5199");

        // A supersedePid that does NOT match the live record still loses.
        writeDevServerState(workdir, { mode: "cli", pid: process.pid, startedAt: processStartedAt(), url: "http://localhost:5173" });

        const stranger = claimDevServerState(
            workdir,
            { mode: "vite", pid: 99_999, startedAt: processStartedAt(), url: "http://localhost:5199" },
            { supersedePid: 12_345 },
        );

        expect(stranger.ok).toBe(false);
        expect(readDevServerState(workdir)?.url).toBe("http://localhost:5173");
    });

    it("claimDevServerState supersedes a launcher placeholder re-pointed at another pid", () => {
        expect.assertions(5);

        // After the ready wait times out, the launcher re-points its placeholder at the
        // child it spawned, which is not the process that claims later.
        writeDevServerState(workdir, {
            background: true,
            launcherPid: 12_345,
            mode: "cli",
            pid: process.pid,
            provisional: true,
            startedAt: processStartedAt(),
            url: "http://localhost:5173",
        });

        const unhanded = claimDevServerState(workdir, { mode: "vite", pid: 99_999, startedAt: processStartedAt(), url: "http://localhost:5199" });

        expect(unhanded.ok).toBe(false);

        // A child of another launch carries that launch's pid, and must not take this one's placeholder.
        const otherLaunch = claimDevServerState(
            workdir,
            { mode: "vite", pid: 99_999, startedAt: processStartedAt(), url: "http://localhost:5199" },
            { supersedePid: 54_321 },
        );

        expect(otherLaunch.ok).toBe(false);

        const handed = claimDevServerState(
            workdir,
            { mode: "vite", pid: 99_999, startedAt: processStartedAt(), url: "http://localhost:5199" },
            { supersedePid: 12_345 },
        );

        expect(handed.ok).toBe(true);
        expect(readDevServerState(workdir)?.url).toBe("http://localhost:5199");
        expect(readDevServerState(workdir)?.provisional).toBeUndefined();
    });
});
