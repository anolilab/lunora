/**
 * The `@cloudflare/containers` base class is inlined into `@lunora/container/do`
 * with a `pnpm patch` (see `patches/@cloudflare__containers@0.3.7.patch`). These
 * tests drive the patched base against a fake runtime, through `LunoraContainer`
 * except where a test says otherwise. Each group is named after the upstream
 * issues its hunk fixes and fails on the unpatched 0.3.7 release, so a hunk that
 * is dropped when upstream ships the fix takes its group with it. Tests marked
 * "guard" pin behaviour that also holds on the unpatched release.
 */
import { Container } from "@cloudflare/containers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LunoraContainer } from "../src/do/index";
import type { ContainerConfigBase } from "../src/index";
import { defineContainer } from "../src/index";

const STATE_KEY = "__CF_CONTAINER_STATE";

// eslint-disable-next-line sonarjs/no-clear-text-protocols -- the literal URL the base class probes before it checks any port
const HEALTH_PROBE_URL = "http://containerstarthealthcheck";

interface FakeRuntime {
    container: Record<string, unknown>;
    ctx: Record<string, unknown>;
    stored: Map<string, unknown>;
}

/** The members of the base class these tests reach, which are protected or inherited. */
interface TestContainer {
    containerFetch: (request: Request) => Promise<Response>;
    inflightRequests: number;
    sleepAfterMs: number;
    start: (options: undefined, waitOptions: { portToCheck: number; retries: number; waitInterval: number }) => Promise<void>;
    startAndWaitForPorts: (options: { ports: number }) => Promise<void>;
}

/**
 * A Durable Object context whose `blockConcurrencyWhile` really runs its
 * callback (the base's monitor callbacks and constructor depend on it), over an
 * in-memory storage.
 */
const fakeRuntime = (container: Record<string, unknown> = {}): FakeRuntime => {
    const stored = new Map<string, unknown>();
    const runtimeContainer: Record<string, unknown> = { monitor: async () => new Promise<void>(() => {}), running: false, ...container };

    return {
        container: runtimeContainer,
        ctx: {
            blockConcurrencyWhile: async (callback: () => Promise<unknown>) => callback(),
            container: runtimeContainer,
            exports: {
                ContainerProxy: () => {
                    return {};
                },
            },
            id: { toString: () => "do-1" },
            storage: {
                delete: async (key: string) => stored.delete(key),
                deleteAlarm: async () => {},
                get: async (key: string) => stored.get(key),
                getAlarm: async () => null,
                kv: { delete: () => {}, get: () => undefined, put: () => {} },
                put: async (key: string, value: unknown) => {
                    stored.set(key, value);
                },
                setAlarm: async () => {},
                sql: { exec: () => Object.assign([], { one: () => undefined, raw: () => [], toArray: () => [] }) },
                sync: async () => {},
            },
        },
        stored,
    };
};

const build = (runtime: FakeRuntime, definition: Pick<ContainerConfigBase, "allowedHosts"> = {}): TestContainer =>
    new LunoraContainer(
        runtime.ctx as never,
        {},
        defineContainer({ defaultPort: 8080, image: "./app", ...definition }),
        "transcoder",
    ) as unknown as TestContainer;

const healthy = (runtime: FakeRuntime): void => {
    Object.assign(runtime.container, { running: true });
    runtime.stored.set(STATE_KEY, { lastChange: Date.now(), status: "healthy" });
};

/** A byte stream the test feeds by hand, as the runtime's fetch bodies are byte streams. */
const controlledBody = (): { close: () => void; push: (bytes: number[]) => void; stream: ReadableStream<Uint8Array> } => {
    let controller: ReadableByteStreamController | undefined;
    const stream = new ReadableStream({
        start(source) {
            controller = source;
        },
        type: "bytes",
    } satisfies UnderlyingByteSource);

    return {
        close: () => {
            controller?.close();
        },
        push: (bytes) => {
            controller?.enqueue(new Uint8Array(bytes));
        },
        stream,
    };
};

/** Make every port the base opens answer with `response`. */
const answerWith = (runtime: FakeRuntime, response: () => Promise<unknown>): void => {
    Object.assign(runtime.container, {
        getTcpPort: () => {
            return { fetch: vi.fn<() => Promise<unknown>>(response) };
        },
    });
};

const answer =
    (body: ReadableStream<Uint8Array> | null, status = 200): (() => Promise<unknown>) =>
    async () => {
        return { body, headers: new Headers(), status, webSocket: null };
    };

/** Let the event loop turn once, so a rejection nobody handled is reported. */
const turn = async (): Promise<void> => {
    await new Promise<void>((resolve) => {
        setImmediate(resolve);
    });
};

const readAll = async (response: Response): Promise<number[]> => [...new Uint8Array(await response.arrayBuffer())];

describe("patched @cloudflare/containers base", () => {
    const unhandled = vi.fn<(reason: unknown) => void>();

    beforeEach(() => {
        unhandled.mockClear();
        process.on("unhandledRejection", unhandled);
        // workerd's IdentityTransformStream is not available in Node.
        vi.stubGlobal("IdentityTransformStream", TransformStream);
        vi.spyOn(console, "log").mockImplementation(() => {});
        vi.spyOn(console, "error").mockImplementation(() => {});
    });

    afterEach(() => {
        process.off("unhandledRejection", unhandled);
        vi.useRealTimers();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    describe("cloudflare/containers#241, #242, #258: a proxied response no longer pins the in-flight count", () => {
        it("releases the count once the container has answered, without waiting for the body to be read", async () => {
            expect.assertions(2);

            const runtime = fakeRuntime();
            const container = build(runtime);

            healthy(runtime);
            // A body that is never read, which is what a client that hung up looks like.
            answerWith(runtime, answer(controlledBody().stream));

            const response = await container.containerFetch(new Request("https://example.com/api"));

            expect(response.status).toBe(200);
            expect(container.inflightRequests).toBe(0);
        });

        it("releases the count when the client aborts while the container is still working", async () => {
            expect.assertions(4);

            const runtime = fakeRuntime();
            const container = build(runtime);
            let reachedContainer: () => void = () => {};
            const reached = new Promise<void>((resolve) => {
                reachedContainer = resolve;
            });

            healthy(runtime);
            answerWith(runtime, async () => {
                reachedContainer();

                return new Promise<never>(() => {});
            });

            const controller = new AbortController();
            // Held in locals to the end: Node tracks a Request's abort only weakly, so an unreferenced request
            // could be collected before the abort reaches it. The runtime holds the real one.
            const request = new Request("https://example.com/api", { signal: controller.signal });
            const pending = container.containerFetch(request);

            await reached;

            expect(container.inflightRequests).toBe(1);

            controller.abort();

            expect(container.inflightRequests).toBe(0);
            expect(request.signal.aborted).toBe(true);
            // The container never answered, so the request is still pending: it was released, not completed.
            await expect(Promise.race([pending, Promise.resolve("pending")])).resolves.toBe("pending");
        });

        it("does not raise an unhandled rejection when the client cancels the body with a reason", async () => {
            expect.assertions(1);

            const runtime = fakeRuntime();
            const container = build(runtime);

            healthy(runtime);
            answerWith(runtime, answer(controlledBody().stream));

            const response = await container.containerFetch(new Request("https://example.com/api"));

            await response.body?.cancel(new Error("client went away"));
            await turn();

            expect(unhandled).not.toHaveBeenCalled();
        });

        it("renews the sleepAfter timer each time a chunk moves, and passes the bytes through intact", async () => {
            expect.assertions(6);

            const runtime = fakeRuntime();
            const container = build(runtime);
            const body = controlledBody();

            healthy(runtime);
            answerWith(runtime, answer(body.stream));

            const response = await container.containerFetch(new Request("https://example.com/api"));
            const reader = response.body?.getReader();

            container.sleepAfterMs = 0;
            body.push([1, 2, 3]);

            const first = await reader?.read();

            expect(container.sleepAfterMs).toBeGreaterThan(Date.now());
            expect([...(first?.value ?? [])]).toStrictEqual([1, 2, 3]);

            container.sleepAfterMs = 0;
            body.push([4, 5]);

            const second = await reader?.read();

            expect(container.sleepAfterMs).toBeGreaterThan(Date.now());
            expect([...(second?.value ?? [])]).toStrictEqual([4, 5]);

            body.close();

            const end = await reader?.read();

            expect(end?.done).toBe(true);
            expect(container.inflightRequests).toBe(0);
        });

        it("guard: proxies a body that is not a byte stream through the default reader", async () => {
            expect.assertions(1);

            const runtime = fakeRuntime();
            const container = build(runtime);
            const plain = new ReadableStream<Uint8Array>({
                start(controller) {
                    controller.enqueue(new Uint8Array([9, 8]));
                    controller.close();
                },
            });

            healthy(runtime);
            answerWith(runtime, answer(plain));

            const response = await container.containerFetch(new Request("https://example.com/api"));

            await expect(readAll(response)).resolves.toStrictEqual([9, 8]);
        });
    });

    describe("cloudflare/containers#268: a null-body status is proxied without a body wrapper", () => {
        it.each([204, 205, 304])("proxies a %i response whose body stream is empty instead of throwing", async (status) => {
            expect.assertions(3);

            const runtime = fakeRuntime();
            const container = build(runtime);
            const body = controlledBody();

            body.close();
            healthy(runtime);
            answerWith(runtime, answer(body.stream, status));

            const response = await container.containerFetch(new Request("https://example.com/api"));

            expect(response.status).toBe(status);
            expect(response.body).toBeNull();
            expect(container.inflightRequests).toBe(0);
        });
    });

    describe("cloudflare/containers#253: a deploy rollout is a runtime-signalled exit", () => {
        const stateAfterExit = async (message: string): Promise<unknown> => {
            const runtime = fakeRuntime({ running: true });
            const rejection: { reject: (error: Error) => void } = { reject: () => {} };

            runtime.container.monitor = async () =>
                new Promise((_resolve, reject) => {
                    rejection.reject = reject;
                });
            build(runtime);
            runtime.container.running = false;
            rejection.reject(new Error(message));
            await turn();

            return runtime.stored.get(STATE_KEY);
        };

        it("records the exit code of a rollout, so a later onStop is delivered with it", async () => {
            expect.assertions(1);

            vi.spyOn(Container.prototype, "onError").mockImplementation(() => undefined);

            await expect(stateAfterExit("Runtime signalled the container to exit due to a new version rollout: 0")).resolves.toMatchObject({
                exitCode: 0,
                status: "stopped_with_code",
            });
        });

        it("guard: still records the exit code of a plain runtime signal", async () => {
            expect.assertions(1);

            vi.spyOn(Container.prototype, "onError").mockImplementation(() => undefined);

            await expect(stateAfterExit("Runtime signalled the container to exit: 143")).resolves.toMatchObject({
                exitCode: 143,
                status: "stopped_with_code",
            });
        });
    });

    describe("start-up", () => {
        it("cloudflare/containers#273: a start whose first health probe times out goes on to the port checks instead of waiting for the container to exit", async () => {
            expect.assertions(2);

            vi.useFakeTimers();

            const runtime = fakeRuntime();
            const probed: string[] = [];

            runtime.container.start = () => {
                runtime.container.running = true;
            };
            runtime.container.getTcpPort = () => {
                return {
                    fetch: async (url: string, init?: { signal?: AbortSignal }) => {
                        probed.push(url);

                        if (url === HEALTH_PROBE_URL) {
                            return new Promise((_resolve, reject) => {
                                init?.signal?.addEventListener("abort", () => {
                                    const reason: unknown = init.signal?.reason;

                                    reject(reason instanceof Error ? reason : new Error("probe aborted"));
                                });
                            });
                        }

                        return new Response("ok");
                    },
                };
            };

            const container = build(runtime);
            const started = container.startAndWaitForPorts({ ports: 8080 }).then(
                () => "settled",
                () => "settled",
            );

            await vi.advanceTimersByTimeAsync(30_000);

            // The monitor never settles here, so a start that waits for the container
            // to exit would still be pending.
            await expect(Promise.race([started, Promise.resolve("pending")])).resolves.toBe("settled");
            expect(probed.some((url) => url !== HEALTH_PROBE_URL)).toBe(true);
        });

        it("cloudflare/containers#262: a monitor rejection while a start waits to retry is observed, not left unhandled", async () => {
            expect.assertions(2);

            const runtime = fakeRuntime();
            let attempts = 0;

            runtime.container.start = () => {
                attempts += 1;
                runtime.container.running = attempts > 1;
            };
            runtime.container.monitor = async () => {
                throw new Error("there is no container instance that can be provided to this durable object");
            };
            runtime.container.getTcpPort = () => {
                // The first probe fails and the container is not running, so the start waits for the
                // retry interval, a macrotask, while the rejected monitor has no other handler.
                return { fetch: async () => (attempts > 1 ? new Response("ok") : Promise.reject(new Error("probe failed"))) };
            };

            const container = build(runtime);

            await container.start(undefined, { portToCheck: 8080, retries: 3, waitInterval: 1 });
            await turn();

            expect(attempts).toBe(2);
            expect(unhandled).not.toHaveBeenCalled();
        });

        it("cloudflare/containers#259: a failed interception when a running container is re-attached is logged, not left unhandled", async () => {
            expect.assertions(2);

            const runtime = fakeRuntime({
                interceptAllOutboundHttp: async () => {
                    throw new Error("intercept failed");
                },
                running: true,
            });
            const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

            build(runtime, { allowedHosts: ["example.com"] });
            await turn();

            expect(unhandled).not.toHaveBeenCalled();
            expect(
                errorSpy.mock.calls.some(
                    ([message, error]) => String(message).includes("outbound interception") && error instanceof Error && error.message === "intercept failed",
                ),
            ).toBe(true);
        });
    });
});
