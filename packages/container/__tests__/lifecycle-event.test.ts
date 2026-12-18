import { afterEach, describe, expect, it, vi } from "vitest";

import { classifyContainerStop, emitContainerLifecycle } from "../src/lifecycle-event";

describe(emitContainerLifecycle, () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("prints a lunora container event to console.log for non-error transitions", () => {
        expect.assertions(2);

        const spy = vi.spyOn(console, "log").mockImplementation(() => {});

        emitContainerLifecycle("transcoder", "abc123", "start");

        expect(spy).toHaveBeenCalledTimes(1);
        expect(JSON.parse(spy.mock.calls[0]![0] as string)).toMatchObject({
            container: "transcoder",
            event: "start",
            instance: "abc123",
            level: "info",
            source: "lunora",
            type: "container",
        });
    });

    it("routes errors to console.error with the message and level", () => {
        expect.assertions(2);

        const spy = vi.spyOn(console, "error").mockImplementation(() => {});

        emitContainerLifecycle("transcoder", "abc123", "error", "boom");

        expect(spy).toHaveBeenCalledTimes(1);
        expect(JSON.parse(spy.mock.calls[0]![0] as string)).toMatchObject({ event: "error", level: "error", message: "boom" });
    });

    it("keeps the error transition at error level whatever level the caller passes", () => {
        expect.assertions(2);

        const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

        const envelope = emitContainerLifecycle("transcoder", "abc123", "error", "boom", "info");

        expect(envelope.level).toBe("error");
        expect(errorSpy).toHaveBeenCalledTimes(1);
    });

    it("lets a stop carry an explicit error level and routes it to console.error", () => {
        expect.assertions(3);

        const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
        const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

        emitContainerLifecycle("transcoder", "abc123", "stop", "exit (exit 1)", "error");

        expect(errorSpy).toHaveBeenCalledTimes(1);
        expect(logSpy).not.toHaveBeenCalled();
        expect(JSON.parse(errorSpy.mock.calls[0]![0] as string)).toMatchObject({ event: "stop", level: "error" });
    });
});

describe(classifyContainerStop, () => {
    it.each([
        { exitCode: 0, level: "info", message: "exit (exit 0)", name: "a clean exit", reason: "exit" },
        { exitCode: 143, level: "info", message: "SIGTERM (exit 143)", name: "a SIGTERM with no recorded cause", reason: "exit" },
        { exitCode: 137, level: "error", message: "exit (exit 137)", name: "a SIGKILL", reason: "exit" },
        { exitCode: 1, level: "error", message: "exit (exit 1)", name: "a non-zero app exit", reason: "exit" },
    ])("classifies $name", ({ exitCode, level, message, reason }) => {
        expect.assertions(1);

        expect(classifyContainerStop({ exitCode, reason })).toStrictEqual({ level, message });
    });

    it("names a routine exit after the recorded cause", () => {
        expect.assertions(2);

        expect(classifyContainerStop({ exitCode: 143, reason: "exit" }, "idle timeout")).toStrictEqual({ level: "info", message: "idle timeout (exit 143)" });
        expect(classifyContainerStop({ exitCode: 0, reason: "exit" }, "stop requested")).toStrictEqual({ level: "info", message: "stop requested (exit 0)" });
    });

    it("keeps a crash an error and does not blame the recorded cause for it", () => {
        expect.assertions(1);

        expect(classifyContainerStop({ exitCode: 137, reason: "exit" }, "idle timeout")).toStrictEqual({ level: "error", message: "exit (exit 137)" });
    });
});
