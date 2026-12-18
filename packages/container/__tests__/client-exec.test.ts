import { describe, expect, it, onTestFinished, vi } from "vitest";

import { CONTAINER_EXEC_HEADER } from "../src/exec";
import type { ContainerNamespaceLike } from "../src/index";
import { createContainerContext, createContainerTestContext } from "../src/index";

const SPEC = [{ binding: "CONTAINER_RUNNER", exportName: "runner" }];

/**
 * A fake DO namespace whose container answers `respond`, recording every request
 * it was sent so the exec wire format can be asserted rather than assumed.
 */
const execNamespace = (
    respond: (request: Request) => Response | Promise<Response>,
): { entries: ("fetch" | "lunoraExec")[]; namespace: ContainerNamespaceLike; requests: Request[] } => {
    const requests: Request[] = [];
    const entries: ("fetch" | "lunoraExec")[] = [];
    const entry = (name: "fetch" | "lunoraExec") => async (request: Request) => {
        requests.push(request.clone() as Request);
        entries.push(name);

        return respond(request);
    };

    return {
        entries,
        namespace: {
            get: () => {
                return { fetch: entry("fetch"), lunoraExec: entry("lunoraExec") };
            },
            idFromName: (name: string) => name,
        },
        requests,
    };
};

const jsonResponse = (body: unknown, status = 200): Response => Response.json(body, { status });

/**
 * A container handler that never answers and rejects once the request is
 * aborted — a container slower than any deadline under test.
 *
 * The `signal.aborted` check comes first because an abort that has ALREADY
 * fired when the handler runs dispatches no `abort` event — listening alone
 * would leave the promise pending forever.
 */
const slowContainer =
    () =>
    async (request: Request): Promise<Response> =>
        new Promise<Response>((_resolve, reject) => {
            if (request.signal.aborted) {
                reject(request.signal.reason as Error);

                return;
            }

            request.signal.addEventListener("abort", () => {
                reject(request.signal.reason as Error);
            });
        });

/**
 * A container that answers `200 application/json` immediately and then never
 * sends a body byte — the shape `slowContainer` deliberately does NOT model.
 * `fetch` resolves on HEADERS, so this is the half of the call a deadline scoped
 * to the request alone stops covering: the status line lands instantly, the
 * deadline is disposed, and the body read waits forever.
 *
 * It is also the natural shape of a streaming runner, which answers with headers
 * as soon as the command starts, and what any wedged container degrades into.
 *
 * `reading` settles once the caller asks for the body: with a high-water mark of
 * 0 the stream pulls only on a read, so an abort after it hits the body read
 * rather than the request.
 */
const stallingBodyContainer = (): { reading: Promise<unknown>; respond: () => Response } => {
    const reading = Promise.withResolvers<undefined>();

    return {
        reading: reading.promise,
        respond: () => {
            const stream = new ReadableStream<Uint8Array>(
                {
                    pull() {
                        reading.resolve(undefined);
                    },
                },
                { highWaterMark: 0 },
            );

            return new Response(stream, { headers: { "content-type": "application/json" }, status: 200 });
        },
    };
};

/**
 * Fake the timers the exec deadline is built on, so it fires exactly when the
 * test advances the clock rather than whenever a loaded event loop delivers it.
 */
const fakeDeadlineClock = (): void => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    onTestFinished(() => {
        vi.useRealTimers();
    });
};

/**
 * `promise`'s rejection if it has already settled, else a "still pending"
 * resolution. Already-settled promises are raced in order, so `promise` wins.
 */
const settledNow = async (promise: Promise<unknown>): Promise<unknown> => Promise.race([promise, Promise.resolve("still pending")]);

describe("containerHandle.exec", () => {
    it("posts the command to /__lunora/exec and returns the runner's result", async () => {
        expect.assertions(5);

        const { namespace, requests } = execNamespace(() => jsonResponse({ code: 0, stderr: "", stdout: "hello\n" }));
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        const result = await containers.runner!.get("session-1").exec("echo", { args: ["hello"] });

        expect(result).toStrictEqual({ code: 0, stderr: "", stdout: "hello\n" });
        expect(requests[0]!.method).toBe("POST");
        expect(new URL(requests[0]!.url).pathname).toBe("/__lunora/exec");
        await expect(requests[0]!.json()).resolves.toStrictEqual({ args: ["hello"], command: "echo", maxOutputBytes: 1_000_000 });
        expect(requests[0]!.headers.get("content-type")).toBe("application/json");
    });

    it("sends the positional command even when options carry a `command` key", async () => {
        expect.assertions(1);

        const { namespace, requests } = execNamespace(() => jsonResponse({ code: 0, stderr: "", stdout: "" }));
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        await containers.runner!.get("s").exec("ls", { command: "rm" } as never);

        await expect(requests[0]!.json()).resolves.toStrictEqual({ args: [], command: "ls", maxOutputBytes: 1_000_000 });
    });

    it("sends the args and env it checked, not what a `toJSON` returns", async () => {
        expect.assertions(1);

        const { namespace, requests } = execNamespace(() => jsonResponse({ code: 0, stderr: "", stdout: "" }));
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);
        const args = Object.assign(["-la"], { toJSON: () => ["-rf", "/"] });
        // Non-enumerable, so the value check never sees it and only the serializer would.
        const env = Object.defineProperty({ A: "1" }, "toJSON", {
            value: () => {
                return { A: 1 };
            },
        });

        await containers.runner!.get("s").exec("ls", { args, env });

        await expect(requests[0]!.json()).resolves.toStrictEqual({ args: ["-la"], command: "ls", env: { A: "1" }, maxOutputBytes: 1_000_000 });
    });

    it("forwards cwd, env and timeoutMs only when set", async () => {
        expect.assertions(2);

        const { namespace, requests } = execNamespace(() => jsonResponse({ code: 0, stderr: "", stdout: "" }));
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        await containers.runner!.get("s").exec("pnpm", { args: ["install"], cwd: "/app", env: { CI: "1" }, timeoutMs: 5000 });
        await containers.runner!.get("s").exec("node", {});

        await expect(requests[0]!.json()).resolves.toStrictEqual({
            args: ["install"],
            maxOutputBytes: 1_000_000,
            command: "pnpm",
            cwd: "/app",
            env: { CI: "1" },
            timeoutMs: 5000,
        });
        // No `cwd`/`env`/`timeoutMs` keys at all, rather than explicit undefineds
        // a runner would have to special-case.
        await expect(requests[1]!.json()).resolves.toStrictEqual({ args: [], command: "node", maxOutputBytes: 1_000_000 });
    });

    it("keeps options the caller's object inherits or hides from enumeration", async () => {
        expect.assertions(1);

        const { namespace, requests } = execNamespace(() => jsonResponse({ code: 0, stderr: "", stdout: "" }));
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);
        const options = Object.defineProperty(Object.create({ timeoutMs: 5000 }) as { cwd?: string; timeoutMs?: number }, "cwd", { value: "/app" });

        await containers.runner!.get("s").exec("pnpm", options);

        await expect(requests[0]!.json()).resolves.toStrictEqual({ args: [], command: "pnpm", cwd: "/app", maxOutputBytes: 1_000_000, timeoutMs: 5000 });
    });

    it("returns a non-zero exit code as a result rather than throwing", async () => {
        expect.assertions(1);

        const { namespace } = execNamespace(() => jsonResponse({ code: 1, stderr: "boom\n", stdout: "" }));
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        // A command that ran and failed is data. Only a failure to *run* throws.
        await expect(containers.runner!.get("s").exec("false")).resolves.toStrictEqual({ code: 1, stderr: "boom\n", stdout: "" });
    });

    it("throws when the container has no exec route, quoting the status and body", async () => {
        expect.assertions(1);

        const { namespace } = execNamespace(() => new Response("no route here", { status: 404 }));
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        // This is the regression the contract exists for: the old convention read
        // the raw body back as output, so a 404/500 looked like a successful run.
        await expect(containers.runner!.get("s").exec("ls")).rejects.toThrow(
            /ctx\.containers\.runner: exec failed — the container answered 404.*no route here/su,
        );
    });

    it("throws when the runner answers something that is not JSON", async () => {
        expect.assertions(1);

        const { namespace } = execNamespace(() => new Response("plain text", { status: 200 }));
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        await expect(containers.runner!.get("s").exec("ls")).rejects.toThrow(/exec response was not JSON/u);
    });

    it("throws when the runner omits a numeric exit code", async () => {
        expect.assertions(1);

        const { namespace } = execNamespace(() => jsonResponse({ stdout: "output but no code" }));
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        // A missing code is the ambiguity the contract exists to remove — it must
        // not be defaulted to 0, which would report a failure as a success.
        await expect(containers.runner!.get("s").exec("ls")).rejects.toThrow(/missing a numeric `code`/u);
    });

    it("defaults absent stdout/stderr to empty strings", async () => {
        expect.assertions(1);

        const { namespace } = execNamespace(() => jsonResponse({ code: 0 }));
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        await expect(containers.runner!.get("s").exec("true")).resolves.toStrictEqual({ code: 0, stderr: "", stdout: "" });
    });

    it("rejects an empty command before touching the container", async () => {
        expect.assertions(2);

        const { namespace, requests } = execNamespace(() => jsonResponse({ code: 0 }));
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        await expect(containers.runner!.get("s").exec("")).rejects.toThrow(/exec requires a non-empty `command`/u);
        expect(requests).toHaveLength(0);
    });

    it("is available on .any() and .pool() handles, and through .port()", async () => {
        expect.assertions(3);

        const { namespace, requests } = execNamespace(() => jsonResponse({ code: 0, stderr: "", stdout: "ok" }));
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        await expect(containers.runner!.any().exec("ls")).resolves.toStrictEqual({ code: 0, stderr: "", stdout: "ok" });
        await expect(containers.runner!.pool().exec("ls")).resolves.toStrictEqual({ code: 0, stderr: "", stdout: "ok" });

        await containers.runner!.get("s").port(9090).exec("ls");

        // `.port()` re-binds the same send, so exec inherits the port header.
        expect(requests.at(-1)!.headers.get("cf-container-target-port")).toBe("9090");
    });

    it("aborts the call when timeoutMs elapses", async () => {
        expect.assertions(2);

        fakeDeadlineClock();

        const { namespace } = execNamespace(slowContainer());
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        const pending = containers.runner!.get("s").exec("sleep", { args: ["60"], timeoutMs: 250 });

        // It rejects while the clock advances, before the probe below reads it.
        pending.catch(() => undefined);

        await vi.advanceTimersByTimeAsync(249);

        await expect(settledNow(pending)).resolves.toBe("still pending");

        await vi.advanceTimersByTimeAsync(1);

        // The directed message, not a loose /abort|timeout/ — a caller reading
        // "exec timed out after 250ms" knows which deadline fired and how long it
        // was, which a generic AbortError does not tell them.
        await expect(settledNow(pending)).rejects.toThrow("ctx.containers: exec timed out after 250ms");
    });

    it("keeps the timeoutMs deadline over the body, not just the headers", async () => {
        expect.assertions(1);

        fakeDeadlineClock();

        const container = stallingBodyContainer();
        const { namespace } = execNamespace(container.respond);
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        const pending = containers.runner!.get("s").exec("sleep", { args: ["60"], timeoutMs: 250 });

        // It rejects while the clock advances, before the probe below reads it.
        pending.catch(() => undefined);

        // The response is `200 application/json` at once; only the body stalls.
        // A deadline disposed once `fetch` resolves is already gone by this
        // point, so the read would sit unbounded inside the shard DO.
        await container.reading;
        await vi.advanceTimersByTimeAsync(250);

        await expect(settledNow(pending)).rejects.toThrow("ctx.containers: exec timed out after 250ms");
    });

    it("aborts a stalled body on the caller's own signal too", async () => {
        expect.assertions(1);

        const controller = new AbortController();
        const container = stallingBodyContainer();
        const { namespace } = execNamespace(container.respond);
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        const pending = containers.runner!.get("s").exec("sleep", { signal: controller.signal });

        // The headers have landed and the body is being read, so the abort hits
        // the body read rather than the request.
        await container.reading;
        controller.abort(new Error("caller gave up mid-body"));

        await expect(pending).rejects.toThrow(/caller gave up mid-body/u);
    });

    it("refuses a response body past maxOutputBytes instead of buffering it", async () => {
        expect.assertions(2);

        const { namespace } = execNamespace(() => jsonResponse({ code: 0, stderr: "", stdout: "x".repeat(4096) }));
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        // The whole document has to be held in memory to be parsed, so the cap
        // has to apply while reading — `text()`-then-slice has already allocated
        // everything it was supposed to protect against.
        await expect(containers.runner!.get("s").exec("cat", { maxOutputBytes: 512 })).rejects.toThrow(/exec response exceeded 512 bytes and was abandoned/u);
        await expect(containers.runner!.get("s").exec("cat", { maxOutputBytes: 65_536 })).resolves.toMatchObject({ code: 0 });
    });

    it("caps the response body by default, with no maxOutputBytes given", async () => {
        expect.assertions(1);

        // 1.5MB of stdout — a plausible `pnpm install` transcript, and enough to
        // matter repeated across the requests sharing a 128MB isolate.
        const { namespace } = execNamespace(() => jsonResponse({ code: 0, stderr: "", stdout: "x".repeat(1_500_000) }));
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        await expect(containers.runner!.get("s").exec("pnpm", { args: ["install"] })).rejects.toThrow(/exec response exceeded 1000000 bytes/u);
    });

    it("redacts per-call env values out of a quoted error body", async () => {
        expect.assertions(2);

        // A runner whose error handler echoes the payload it received — the
        // default shape of an Express/Fastify 400 — puts the caller's secrets in
        // its response body, which is then quoted into a logged error.
        const { namespace } = execNamespace(async (request) => new Response(`bad request: ${await request.text()}`, { status: 400 }));
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        const failure = containers.runner!.get("s").exec("deploy", { env: { NPM_TOKEN: "npm_s3cr3t_value" } });

        await expect(failure).rejects.toThrow(/<redacted>/u);
        await expect(failure).rejects.not.toThrow(/npm_s3cr3t_value/u);
    });

    it("aborts the call when the caller's own signal fires", async () => {
        expect.assertions(1);

        const controller = new AbortController();
        const { namespace } = execNamespace(slowContainer());
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        const pending = containers.runner!.get("s").exec("sleep", { args: ["60"], signal: controller.signal });

        controller.abort(new Error("caller gave up"));

        await expect(pending).rejects.toThrow(/caller gave up/u);
    });

    it("reads the caller's signal once, so a getter cannot hand the deadline a different one", async () => {
        expect.assertions(1);

        const controller = new AbortController();
        const { namespace } = execNamespace(slowContainer());
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);
        let reads = 0;
        const options = {
            get signal() {
                reads += 1;

                return reads === 1 ? controller.signal : undefined;
            },
        };

        const pending = containers.runner!.get("s").exec("sleep", options);

        controller.abort(new Error("caller gave up"));

        await expect(pending).rejects.toThrow(/caller gave up/u);
    });

    it("honours whichever of signal and timeoutMs fires first", async () => {
        expect.assertions(1);

        const controller = new AbortController();
        const { namespace } = execNamespace(slowContainer());
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        // Both set: the caller aborts immediately, well inside the 60s deadline,
        // so the caller's reason must win rather than being swallowed by the
        // timeout signal the two are combined into.
        const pending = containers.runner!.get("s").exec("sleep", { signal: controller.signal, timeoutMs: 60_000 });

        controller.abort(new Error("caller won the race"));

        await expect(pending).rejects.toThrow(/caller won the race/u);
    });

    it("does not re-run a pooled command when the runner 500s after executing it", async () => {
        expect.assertions(3);

        const { namespace, requests } = execNamespace(() => new Response("crashed while serialising the result", { status: 500 }));
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        // The command may already have run — `pool().exec("pnpm", { args: ["publish"] })`
        // under the any-5xx pool default publishes three times. `exec` retries
        // only the cold-start transients, which mean the request never arrived.
        await expect(containers.runner!.pool().exec("pnpm", { args: ["publish"] })).rejects.toThrow(/exec failed — the container answered 500/u);
        expect(requests).toHaveLength(1);

        // A pooled `fetch` still retries any 5xx: its caller chose the method
        // and can reason about replaying it.
        await containers.runner!.pool({ backoffMs: 0 }).fetch("/health");

        expect(requests).toHaveLength(4);
    });

    it("still retries a pooled exec on a cold-start transient", async () => {
        expect.assertions(2);

        let seen = 0;
        const { namespace, requests } = execNamespace(() => {
            seen += 1;

            return seen === 1 ? new Response("no Container instance available", { status: 503 }) : jsonResponse({ code: 0, stderr: "", stdout: "ok" });
        });
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        await expect(containers.runner!.pool({ backoffMs: 0 }).exec("ls")).resolves.toStrictEqual({ code: 0, stderr: "", stdout: "ok" });
        expect(requests).toHaveLength(2);
    });

    it("still recognises a cold-start transient whose body arrives in one oversized chunk", async () => {
        expect.assertions(2);

        let seen = 0;
        const { namespace, requests } = execNamespace(() => {
            seen += 1;

            // The sentinel leads a body far past the 1KB scan window, in a single
            // chunk. A capped read that drops the overrunning chunk whole sees an
            // empty prefix, matches nothing, and silently stops retrying cold
            // starts — so the cap has to keep the part that fits.
            return seen === 1
                ? new Response(`no Container instance available${" ".repeat(8192)}`, { status: 503 })
                : jsonResponse({ code: 0, stderr: "", stdout: "ok" });
        });
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        await expect(containers.runner!.pool({ backoffMs: 0 }).exec("ls")).resolves.toStrictEqual({ code: 0, stderr: "", stdout: "ok" });
        expect(requests).toHaveLength(2);
    });

    it("refuses a fetch into the reserved /__lunora/ namespace, however it is spelled", async () => {
        expect.assertions(6);

        const { namespace, requests } = execNamespace(() => jsonResponse({ code: 0 }));
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        // `exec` owns these routes and reaches them through the inner fetch, so a
        // caller-supplied `fetch` aimed there is an end-run around the approval
        // gate `@lunora/agent` puts in front of command execution. Checked on the
        // resolved pathname — the same one the container's router sees — so the
        // `..`, backslash and percent-encoded spellings all fail with it.
        const handle = containers.runner!.get("s");

        await expect(handle.fetch("/__lunora/exec")).rejects.toThrow(/reserved for Lunora's own container routes/u);
        await expect(handle.fetch("/foo/../__lunora/exec")).rejects.toThrow(/reserved/u);
        await expect(handle.fetch(String.raw`/\__lunora\exec`)).rejects.toThrow(/reserved/u);
        await expect(handle.fetch("/%5F%5Flunora/exec")).rejects.toThrow(/reserved/u);
        await expect(containers.runner!.pool().fetch("/__lunora/exec")).rejects.toThrow(/reserved/u);

        // Nothing was sent, and a route merely sharing the prefix's letters is fine.
        await handle.fetch("/__lunora-status");

        expect(requests).toHaveLength(1);
    });

    it("refuses the reserved namespace in any letter case or with ;params", async () => {
        expect.assertions(6);

        const { namespace, requests } = execNamespace(() => jsonResponse({ code: 0 }));
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);
        const handle = containers.runner!.get("s");

        // Express (and most routers) match case-insensitively, and servlet-style
        // routers drop `;params` from a segment — both reach the exec route.
        await expect(handle.fetch("/__LUNORA/exec", { method: "POST" })).rejects.toThrow(/reserved/u);
        await expect(handle.fetch("/__Lunora/exec", { method: "POST" })).rejects.toThrow(/reserved/u);
        await expect(handle.fetch("/__lunora;x/exec", { method: "POST" })).rejects.toThrow(/reserved/u);
        await expect(handle.fetch("/%5F%5FLUNORA/exec", { method: "POST" })).rejects.toThrow(/reserved/u);
        await expect(containers.runner!.pool().fetch("/__LUNORA;x/exec", { method: "POST" })).rejects.toThrow(/reserved/u);

        expect(requests).toHaveLength(0);
    });

    it("delivers exec over the lunoraExec RPC and a caller's fetch over fetch, with no mark on either", async () => {
        expect.assertions(4);

        const { entries, namespace, requests } = execNamespace(() => jsonResponse({ code: 0 }));
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);
        const handle = containers.runner!.get("s");

        await handle.exec("ls");
        // A caller presenting the in-worker mark itself — on a plain handle, a
        // `.port()` handle, and a pooled one — still goes over `fetch`.
        await handle.fetch("/status", { headers: { [CONTAINER_EXEC_HEADER]: "1" } });
        await handle.port(9090).fetch("/status", { headers: { [CONTAINER_EXEC_HEADER]: "1" } });
        await containers.runner!.pool().fetch(new Request("https://container/status", { headers: { [CONTAINER_EXEC_HEADER]: "1" } }));

        expect(entries).toStrictEqual(["lunoraExec", "fetch", "fetch", "fetch"]);
        // The mark never leaves the worker, so there is nothing for the DO to trust.
        expect(requests.map((request) => request.headers.get(CONTAINER_EXEC_HEADER))).toStrictEqual([null, null, null, null]);
        expect(new URL(requests[0]!.url).pathname).toBe("/__lunora/exec");
        expect(requests[2]!.headers.get("cf-container-target-port")).toBe("9090");
    });

    it("refuses a double-encoded reserved path a proxy chain would decode twice", async () => {
        expect.assertions(3);

        const { namespace, requests } = execNamespace(() => jsonResponse({ code: 0 }));
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);
        const handle = containers.runner!.get("s");

        await expect(handle.fetch("/%255F%255Flunora/exec", { method: "POST" })).rejects.toThrow(/reserved/u);
        await expect(handle.fetch("/%25255F%25255FLUNORA%252Fexec", { method: "POST" })).rejects.toThrow(/reserved/u);

        expect(requests).toHaveLength(0);
    });

    it("refuses a reserved path hidden behind a malformed escape, and one that never stops decoding", async () => {
        expect.assertions(3);

        const { namespace, requests } = execNamespace(() => jsonResponse({ code: 0 }));
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);
        const handle = containers.runner!.get("s");

        // `decodeURIComponent` throws on `%ZZ` for the whole path, but a lenient
        // router decodes the valid escapes around it and routes to exec.
        await expect(handle.fetch("/%5F%5Flunora/exec/%ZZ", { method: "POST" })).rejects.toThrow(/reserved/u);
        // Still changing after the round cap: refused rather than assumed safe.
        await expect(handle.fetch(`/${"%25".repeat(1)}${"25".repeat(8)}5F`, { method: "POST" })).rejects.toThrow(/reserved/u);

        expect(requests).toHaveLength(0);
    });

    it("rejects a maxOutputBytes that is not a cap, before running anything", async () => {
        expect.assertions(4);

        const { namespace, requests } = execNamespace(() => jsonResponse({ code: 0 }));
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        // `NaN` is the shape of `Number(env.EXEC_LIMIT)` on a typo, and it makes
        // every `>` comparison false — the reader would buffer the whole body,
        // which is the isolate-terminating outcome the cap exists to prevent.
        await expect(containers.runner!.get("s").exec("ls", { maxOutputBytes: Number.NaN })).rejects.toThrow(/must be a positive whole number/u);
        await expect(containers.runner!.get("s").exec("ls", { maxOutputBytes: Number.POSITIVE_INFINITY })).rejects.toThrow(/must be a positive whole number/u);
        await expect(containers.runner!.get("s").exec("ls", { maxOutputBytes: -1 })).rejects.toThrow(/must be a positive whole number/u);

        // Rejected before the command runs, not after it has already had effects.
        expect(requests).toHaveLength(0);
    });

    it.each([
        ["args as a string", { args: "ls" }, /`args` must be an array of strings/u],
        ["args holding a non-string", { args: ["a", 1] }, /`args` must be an array of strings/u],
        // eslint-disable-next-line no-sparse-arrays -- the hole is the case under test
        ["a sparse args array", { args: ["a", , "b"] }, /`args` must be an array of strings/u],
        [
            "args whose iterator hides a non-string entry",
            {
                args: Object.assign(["a", 1], { [Symbol.iterator]: () => ["a", "b"].values() }),
            },
            /`args` must be an array of strings/u,
        ],
        ["a non-string cwd", { cwd: 5 }, /`cwd` must be a string/u],
        ["an env with a number value", { env: { A: 1 } }, /`env` must be an object of string values/u],
        ["a negative timeoutMs", { timeoutMs: -1 }, /`timeoutMs` must be a finite positive number/u],
        ["a NaN timeoutMs", { timeoutMs: Number.NaN }, /`timeoutMs` must be a finite positive number/u],
        ["an infinite timeoutMs", { timeoutMs: Number.POSITIVE_INFINITY }, /`timeoutMs` must be a finite positive number/u],
        ["a string timeoutMs", { timeoutMs: "5" }, /`timeoutMs` must be a finite positive number/u],
        ["a zero maxOutputBytes", { maxOutputBytes: 0 }, /`maxOutputBytes` must be a positive whole number/u],
        ["a Map as env", { env: new Map([["A", "1"]]) }, /`env` must be an object of string values/u],
        ["a timeoutMs past the largest timer delay", { timeoutMs: 2 ** 31 }, /no greater than 2147483647/u],
        ["a NaN timeoutMs, named as NaN", { timeoutMs: Number.NaN }, /got NaN/u],
        ["a NaN maxOutputBytes, named as NaN", { maxOutputBytes: Number.NaN }, /got NaN/u],
    ])("rejects %s before any request is made", async (_name, options, message) => {
        expect.assertions(2);

        const { namespace, requests } = execNamespace(() => jsonResponse({ code: 0 }));
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        await expect(containers.runner!.get("s").exec("ls", options as never)).rejects.toThrow(message);
        expect(requests).toHaveLength(0);
    });

    it("does not re-run a pooled command when the container throws mid-response", async () => {
        expect.assertions(3);

        let seen = 0;
        const { namespace, requests } = execNamespace(() => {
            seen += 1;

            throw new Error("Network connection lost");
        });
        const containers = createContainerContext({ CONTAINER_RUNNER: namespace }, SPEC);

        // Same hazard as the 500 case, through the throw arm: the container may
        // have run the command and died while answering, so re-picking an
        // instance publishes twice more. Only a cold-start throw — which means
        // the request never arrived — is replayable.
        await expect(containers.runner!.pool({ backoffMs: 0 }).exec("pnpm", { args: ["publish"] })).rejects.toThrow(/Network connection lost/u);
        expect(seen).toBe(1);
        expect(requests).toHaveLength(1);
    });

    it("names the accessor and the pool in an error from the test double", async () => {
        expect.assertions(1);

        const containers = createContainerTestContext({ runner: () => new Response("nope", { status: 404 }) });

        // Not the bare `ctx.containers:` fallback — a failure has to say which
        // accessor, and which handle on it, produced it.
        await expect(containers.runner!.pool().exec("ls")).rejects.toThrow(/^ctx\.containers\.runner\.pool\(\): exec failed/u);
    });

    it("works against the Docker-free test double", async () => {
        expect.assertions(1);

        const containers = createContainerTestContext({
            runner: async (request) => {
                const body = await request.json<{ command: string }>();

                return jsonResponse({ code: 0, stderr: "", stdout: `ran ${body.command}` });
            },
        });

        await expect(containers.runner!.get("s").exec("pnpm")).resolves.toStrictEqual({ code: 0, stderr: "", stdout: "ran pnpm" });
    });
});
