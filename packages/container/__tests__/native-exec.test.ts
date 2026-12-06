import { describe, expect, it, vi } from "vitest";

import runNativeExec from "../src/do/native-exec";

const post = (body: string): Request =>
    new Request("https://container/__lunora/exec", { body, headers: { "content-type": "application/json" }, method: "POST" });

const run = async (body: unknown): Promise<{ exec: ReturnType<typeof vi.fn<(...args: unknown[]) => unknown>>; response: Response }> => {
    const exec = vi.fn<(...args: unknown[]) => unknown>();
    const response = await runNativeExec(exec as never, post(JSON.stringify(body)), {}, "runner");

    return { exec, response };
};

describe("runNativeExec body validation", () => {
    it("answers 400, not a throw, for a body that is not JSON", async () => {
        expect.assertions(3);

        const exec = vi.fn<(...args: unknown[]) => unknown>();
        const response = await runNativeExec(exec as never, post("{ command: ls"), {}, "runner");

        expect(response.status).toBe(400);
        await expect(response.text()).resolves.toBe('container "runner": exec body must be JSON');
        expect(exec).toHaveBeenCalledTimes(0);
    });

    it.each([
        ["null", null, /exec body must be a JSON object/u],
        ["an array", [{ command: "ls" }], /exec body must be a JSON object/u],
        ["a string", "ls", /exec body must be a JSON object/u],
        ["a number", 5, /exec body must be a JSON object/u],
    ])("answers 400, not a throw, for %s as the body", async (_name, body, message) => {
        expect.assertions(3);

        const { exec, response } = await run(body);

        expect(response.status).toBe(400);
        await expect(response.text()).resolves.toMatch(message);
        expect(exec).toHaveBeenCalledTimes(0);
    });

    it.each([
        ["args as a string", { args: "ls" }, /`args` must be an array of strings/u],
        ["args holding a non-string", { args: ["a", 1] }, /`args` must be an array of strings/u],
        ["a non-string cwd", { cwd: 5 }, /`cwd` must be a string/u],
        ["a null cwd", { cwd: null }, /`cwd` must be a string/u],
        ["an env with a number value", { env: { A: 1 } }, /`env` must be an object of string values/u],
        ["an env array", { env: ["A=1"] }, /`env` must be an object of string values/u],
        ["a null env", { env: null }, /`env` must be an object of string values/u],
        ["a negative timeoutMs", { timeoutMs: -1 }, /`timeoutMs` must be a finite positive number/u],
        ["a zero timeoutMs", { timeoutMs: 0 }, /`timeoutMs` must be a finite positive number/u],
        ["a string timeoutMs", { timeoutMs: "5" }, /`timeoutMs` must be a finite positive number/u],
        ["a null timeoutMs (what JSON makes of NaN or Infinity)", { timeoutMs: null }, /`timeoutMs` must be a finite positive number/u],
        ["a timeoutMs past the largest timer delay", { timeoutMs: 2 ** 31 }, /no greater than 2147483647/u],
        ["a zero maxOutputBytes", { maxOutputBytes: 0 }, /`maxOutputBytes` must be a positive whole number/u],
        ["a negative maxOutputBytes", { maxOutputBytes: -5 }, /`maxOutputBytes` must be a positive whole number/u],
        ["a fractional maxOutputBytes", { maxOutputBytes: 1.5 }, /`maxOutputBytes` must be a positive whole number/u],
        ["a string maxOutputBytes", { maxOutputBytes: "10" }, /`maxOutputBytes` must be a positive whole number/u],
    ])("answers 400 naming the field for %s", async (_name, fields, message) => {
        expect.assertions(3);

        const { exec, response } = await run({ command: "ls", ...fields });

        expect(response.status).toBe(400);
        await expect(response.text()).resolves.toMatch(message);
        expect(exec).toHaveBeenCalledTimes(0);
    });

    it("still runs a well-formed body", async () => {
        expect.assertions(2);

        const exec = vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => {
            return { exitCode: Promise.resolve(0), kill: () => {}, stderr: null, stdout: null };
        });
        const body = { args: ["-la"], command: "ls", cwd: "/app", env: { A: "1" }, maxOutputBytes: 100, timeoutMs: 1000 };
        const response = await runNativeExec(exec as never, post(JSON.stringify(body)), {}, "runner");

        expect(exec).toHaveBeenCalledTimes(1);
        expect(response.status).toBe(200);
    });
});
