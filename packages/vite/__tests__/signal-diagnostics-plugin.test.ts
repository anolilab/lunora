import { EventEmitter } from "node:events";
import { writeSync } from "node:fs";

import type { ViteDevServer } from "vite";
import { afterEach, describe, expect, it, vi } from "vitest";

import { formatSignalDiagnostic, installSignalDiagnostics, signalDiagnosticsPlugin } from "../src/signal-diagnostics";

// Keeps the diagnostic out of the test output and lets a test see that it was written.
vi.mock(import("node:fs"), async (importOriginal) => {
    const actual = await importOriginal();

    return { ...actual, writeSync: vi.fn<() => number>(() => 0) };
});

/** An emitter standing in for `process`, so emitting SIGTERM reaches no real listener. */
const fakeProcess = (): EventEmitter & { kill: ReturnType<typeof vi.fn>; pid: number } =>
    // eslint-disable-next-line unicorn/prefer-event-target -- stands in for `process`, whose signal API is the EventEmitter one
    Object.assign(new EventEmitter(), { kill: vi.fn<(pid: number, signal: string) => true>(() => true), pid: 4242 });

/** Run the plugin's `configureServer` against a fake server that records its close handler. */
const configure = (): { close: () => void } => {
    const closeHandlers: (() => void)[] = [];
    const server = {
        httpServer: {
            once: (_event: string, callback: () => void) => closeHandlers.push(callback),
        },
    } as unknown as ViteDevServer;
    const plugin = signalDiagnosticsPlugin();
    const hook = plugin.configureServer;
    const configureServer = typeof hook === "function" ? hook : hook?.handler;

    // eslint-disable-next-line @typescript-eslint/no-floating-promises -- synchronous hook; no promise is returned.
    configureServer?.call(plugin as never, server);

    return {
        close: () => {
            for (const callback of closeHandlers) {
                callback();
            }
        },
    };
};

describe("signalDiagnosticsPlugin", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("only applies in serve mode", () => {
        expect.assertions(1);

        expect(signalDiagnosticsPlugin().apply).toBe("serve");
    });

    it("names the signal, pid and ppid, and explains exit code 143", () => {
        expect.assertions(5);

        const line = formatSignalDiagnostic();

        expect(line).toContain("received SIGTERM");
        expect(line).toContain(`pid ${String(process.pid)}`);
        expect(line).toContain(`ppid ${String(process.ppid)}`);
        // The one Lunora command that does send it is named, not denied.
        expect(line).toContain("lunora dev stop");
        expect(line).toContain("Exit code 143 is this signal");
    });

    it("installs one SIGTERM listener and removes it when the server closes", () => {
        expect.assertions(2);

        const before = process.listenerCount("SIGTERM");
        const { close } = configure();

        expect(process.listenerCount("SIGTERM")).toBe(before + 1);

        close();

        expect(process.listenerCount("SIGTERM")).toBe(before);
    });

    it("is invisible to a listener that decides the exit by counting listeners", () => {
        expect.assertions(2);

        const host = fakeProcess();
        const counted: number[] = [];

        // `signal-exit` (loaded by the Cloudflare plugin) re-raises only when it
        // is the sole listener; with an extra one it suppresses the exit.
        host.on("SIGTERM", () => {
            counted.push(host.listenerCount("SIGTERM"));
        });

        const cleanup = installSignalDiagnostics(host as never);

        host.emit("SIGTERM");

        expect(counted).toStrictEqual([1]);
        // Another listener owns the exit, so this one does not re-raise.
        expect(host.kill).not.toHaveBeenCalled();

        cleanup();
    });

    it("re-raises SIGTERM when it is the only listener, so the process still exits", () => {
        expect.assertions(3);

        const host = fakeProcess();

        installSignalDiagnostics(host as never);
        host.emit("SIGTERM");

        expect(vi.mocked(writeSync).mock.calls.at(-1)?.[1]).toContain("received SIGTERM");
        expect(host.kill).toHaveBeenCalledWith(4242, "SIGTERM");
        expect(host.listenerCount("SIGTERM")).toBe(0);
    });

    it("leaves the exit to a `once` listener that removes itself as it runs", () => {
        expect.assertions(2);

        const host = fakeProcess();
        const viteHandler = vi.fn<() => void>();

        // Vite registers its SIGTERM handler with `process.once`.
        host.once("SIGTERM", viteHandler);
        installSignalDiagnostics(host as never);
        host.emit("SIGTERM");

        expect(viteHandler).toHaveBeenCalledTimes(1);
        expect(host.kill).not.toHaveBeenCalled();
    });
});
