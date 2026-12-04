import type { FunctionReference } from "@lunora/client";
import { LunoraClient } from "@lunora/client";
import { onlineManager, QueryClient } from "@tanstack/react-query";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactElement, ReactNode, Ref } from "react";
import { createRef, useImperativeHandle } from "react";
import { describe, expect, it, vi } from "vitest";

import { LunoraProvider } from "../src/lunora-provider";
import type { MutationHook } from "../src/use-mutation";
import { useMutation } from "../src/use-mutation";
import useQuery from "../src/use-query";
import { createMockClient } from "./mock-client";
import type { MockSocket } from "./mock-socket";
import { createMockWebSocket } from "./mock-socket";

const makeRef = (ref: string): FunctionReference => {
    return { __lunoraRef: ref };
};

/** A reference to a function with a `v.sensitive` argument, as codegen emits it. */
const makeSensitiveRef = (ref: string): FunctionReference => ({ __lunoraRef: ref, sensitive: true }) as FunctionReference;

/**
 * Waits out the delivery of cache updates already batched. Query-core's notifyManager delivers a
 * batch to observers on a `setTimeout(0)` queued when the batch closed, and a timer queued after
 * that one fires after the delivery.
 */
const afterCacheDelivery = (): Promise<void> =>
    new Promise((resolve) => {
        setTimeout(resolve, 0);
    });

interface WriterHandle {
    send: () => Promise<unknown>;
}

/** Mounts `useMutation(reference)` and exposes one write of `apiKey` through its ref, so a test can start and await it. */
const MutationWriter = ({
    apiKey,
    options,
    reference,
    ref,
}: {
    apiKey: string;
    options?: { onlineOnly?: boolean };
    ref: Ref<WriterHandle>;
    reference: FunctionReference;
}): ReactElement => {
    const { mutate } = useMutation(reference);

    useImperativeHandle(ref, () => {
        return { send: () => mutate({ apiKey }, options) };
    }, [apiKey, mutate, options]);

    return <div />;
};

interface HarnessProps {
    onCall: (call: () => Promise<unknown>, pending: () => boolean) => void;
}

const Harness = ({ onCall }: HarnessProps): ReactElement => {
    const { mutate, pending } = useMutation(makeRef("posts:create"));

    onCall(
        () => mutate({ title: "hello" }),
        () => pending,
    );

    return <div data-testid="pending">{pending ? "yes" : "no"}</div>;
};

describe("useMutation", () => {
    it("reports `error` as undefined before a failure, the failure after it, and undefined again after reset", async () => {
        expect.hasAssertions();

        const mock = createMockClient();
        const failure = new Error("boom");

        mock.mutation.mockRejectedValue(failure);

        const wrapper = ({ children }: { children: ReactNode }): ReactElement => <LunoraProvider client={mock.asClient}>{children}</LunoraProvider>;
        const { result } = renderHook((): MutationHook<FunctionReference> => useMutation(makeRef("posts:create")), { wrapper });

        expect(result.current.error).toBeUndefined();

        await act(async () => {
            await result.current.mutate({}).catch(() => undefined);
        });

        expect(result.current.error).toBe(failure);

        act(() => {
            result.current.reset();
        });

        await waitFor(() => {
            expect(result.current.error).toBeUndefined();
        });
    });

    it("invokes client.mutation and flips `pending` while in-flight", async () => {
        expect.hasAssertions();

        let resolvePromise: (value: unknown) => void = (_value) => undefined;
        const promise = new Promise((resolve) => {
            resolvePromise = resolve;
        });
        const mock = createMockClient();

        mock.mutation.mockReturnValue(promise);

        let trigger: () => Promise<unknown> = async () => undefined;

        render(
            <LunoraProvider client={mock.asClient}>
                <Harness
                    // eslint-disable-next-line react-perf/jsx-no-new-function-as-prop -- test harness callback; a stable ref adds no value in a one-shot render.
                    onCall={(call) => {
                        trigger = call;
                    }}
                />
            </LunoraProvider>,
        );

        expect(screen.getByTestId("pending").textContent).toBe("no");

        let resolved: unknown;
        let inFlight: Promise<unknown> | undefined;

        act(() => {
            inFlight = trigger().then((value) => {
                resolved = value;

                return value;
            });
        });

        await waitFor(() => {
            expect(screen.getByTestId("pending").textContent).toBe("yes");
        });

        await act(async () => {
            resolvePromise({ id: "p1" });
            await inFlight;
        });

        expect(resolved).toEqual({ id: "p1" });
        expect(mock.mutation).toHaveBeenCalledWith(expect.objectContaining({ __lunoraRef: "posts:create" }), { title: "hello" }, undefined);
        expect(screen.getByTestId("pending").textContent).toBe("no");
    });

    it("forwards optimistic callback to the client", async () => {
        // hasAssertions (not assertions(1)): the mutation now fires through
        // TanStack's lifecycle a microtask after mutate(), so the waitFor below
        // retries once — the forwarded-args assertion itself is unchanged.
        expect.hasAssertions();

        const mock = createMockClient();

        mock.mutation.mockResolvedValue({ ok: true });

        const optimistic = vi.fn<() => number>(() => 5);
        const Probe = (): ReactElement => {
            const { mutate } = useMutation(makeRef("counter:inc"));

            return (
                <button
                    aria-label="increment"
                    data-testid="btn"
                    // eslint-disable-next-line react-perf/jsx-no-new-function-as-prop -- test-only click handler; stable identity is irrelevant for a single fireEvent.
                    onClick={() => {
                        mutate({}, { optimistic }).catch(() => {});
                    }}
                    type="button"
                />
            );
        };

        render(
            <LunoraProvider client={mock.asClient}>
                <Probe />
            </LunoraProvider>,
        );

        // fireEvent already wraps the dispatch in act(), so no outer act() is needed.
        fireEvent.click(screen.getByTestId("btn"));

        await waitFor(() => {
            expect(mock.mutation).toHaveBeenCalledWith(expect.objectContaining({ __lunoraRef: "counter:inc" }), {}, { optimistic });
        });
    });

    it("withOptimisticUpdate forwards the bound callback as optimisticUpdate", async () => {
        // hasAssertions (not assertions(1)): the mutation now fires through
        // TanStack's lifecycle a microtask after mutate(), so the waitFor below
        // retries once — the forwarded-args assertion itself is unchanged.
        expect.hasAssertions();

        const mock = createMockClient();

        mock.mutation.mockResolvedValue({ ok: true });

        const optimisticUpdate = vi.fn<() => void>();
        const Probe = (): ReactElement => {
            const bound = useMutation(makeRef("counter:inc")).withOptimisticUpdate(optimisticUpdate);

            return (
                <button
                    aria-label="increment"
                    data-testid="btn"
                    // eslint-disable-next-line react-perf/jsx-no-new-function-as-prop -- test-only click handler; stable identity is irrelevant for a single fireEvent.
                    onClick={() => {
                        bound.mutate({}).catch(() => {});
                    }}
                    type="button"
                />
            );
        };

        render(
            <LunoraProvider client={mock.asClient}>
                <Probe />
            </LunoraProvider>,
        );

        fireEvent.click(screen.getByTestId("btn"));

        await waitFor(() => {
            expect(mock.mutation).toHaveBeenCalledWith(expect.objectContaining({ __lunoraRef: "counter:inc" }), {}, { optimisticUpdate });
        });
    });

    it("a per-call optimisticUpdate overrides the bound one", async () => {
        // hasAssertions (not assertions(1)): the mutation now fires through
        // TanStack's lifecycle a microtask after mutate(), so the waitFor below
        // retries once — the forwarded-args assertion itself is unchanged.
        expect.hasAssertions();

        const mock = createMockClient();

        mock.mutation.mockResolvedValue({ ok: true });

        const bound = vi.fn<() => void>();
        const perCall = vi.fn<() => void>();
        const Probe = (): ReactElement => {
            const hook = useMutation(makeRef("counter:inc")).withOptimisticUpdate(bound);

            return (
                <button
                    aria-label="increment"
                    data-testid="btn"
                    // eslint-disable-next-line react-perf/jsx-no-new-function-as-prop -- test-only click handler; stable identity is irrelevant for a single fireEvent.
                    onClick={() => {
                        hook.mutate({}, { optimisticUpdate: perCall }).catch(() => {});
                    }}
                    type="button"
                />
            );
        };

        render(
            <LunoraProvider client={mock.asClient}>
                <Probe />
            </LunoraProvider>,
        );

        fireEvent.click(screen.getByTestId("btn"));

        await waitFor(() => {
            expect(mock.mutation).toHaveBeenCalledWith(expect.objectContaining({ __lunoraRef: "counter:inc" }), {}, { optimisticUpdate: perCall });
        });
    });

    it("reaches client.mutation while offline, so the write queues and its optimistic update paints", async () => {
        expect.assertions(3);

        const sockets: MockSocket[] = [];
        const counter = makeRef("counter:get");
        const client = new LunoraClient({
            fetch: vi.fn<typeof fetch>(async () => {
                throw new TypeError("Failed to fetch");
            }),
            url: "https://app.example",
            WebSocket: createMockWebSocket(sockets),
        });
        const mutation = client.mutation.bind(client);
        const reached = Promise.withResolvers<undefined>();
        const spy = vi.spyOn(client, "mutation").mockImplementation(async (...args) => {
            const result = mutation(...args);

            reached.resolve(undefined);

            return result;
        });

        const Counter = (): ReactElement => {
            const value = useQuery(counter, {}) as { count: number } | undefined;
            const { mutate } = useMutation(makeRef("counter:inc"));

            return (
                <button
                    data-testid="count"
                    // eslint-disable-next-line react-perf/jsx-no-new-function-as-prop -- test-only click handler; stable identity is irrelevant for a single fireEvent.
                    onClick={() => {
                        mutate(
                            {},
                            {
                                optimisticUpdate: (store) => {
                                    store.setQuery(counter, {}, { count: 1 });
                                },
                            },
                        ).catch(() => undefined);
                    }}
                    type="button"
                >
                    {value === undefined ? "-" : String(value.count)}
                </button>
            );
        };

        render(
            <LunoraProvider client={client}>
                <Counter />
            </LunoraProvider>,
        );

        // Connected once, so an offline write is eligible for the queue.
        await act(async () => {
            sockets.at(-1)?.open();
            await Promise.resolve();
        });

        const subscribe = sockets.at(-1)?.sent.find((frame) => frame.type === "subscribe");

        await act(async () => {
            sockets.at(-1)?.receive({ cursor: 1, data: { count: 0 }, id: subscribe?.id, type: "data" });
            await Promise.resolve();
        });

        try {
            await act(async () => {
                sockets.at(-1)?.drop();
                onlineManager.setOnline(false);
                await Promise.resolve();
            });

            fireEvent.click(screen.getByTestId("count"));

            // The write reaches the client, which queues it and applies its optimistic update at once.
            await act(async () => {
                await reached.promise;
                await afterCacheDelivery();
            });

            expect(spy).toHaveBeenCalledTimes(1);
            expect(client.pendingCount()).toBe(1);
            expect(screen.getByTestId("count").textContent).toBe("1");
        } finally {
            onlineManager.setOnline(true);
            client.close();
        }
    });

    it("holds a write made offline before the client ever connected, then sends it once online", async () => {
        expect.assertions(3);

        const sockets: MockSocket[] = [];
        const fetchMock = vi.fn<typeof fetch>(async () => Response.json({ result: "sent" }));
        const client = new LunoraClient({ fetch: fetchMock, url: "https://app.example", WebSocket: createMockWebSocket(sockets) });
        const canQueueOffline = client.canQueueOffline.bind(client);
        // The hook asks this before deciding to hold the write for the network.
        const asked = Promise.withResolvers<undefined>();
        const settled = Promise.withResolvers<undefined>();
        let outcome = "pending";

        vi.spyOn(client, "canQueueOffline").mockImplementation((shardKey) => {
            asked.resolve(undefined);

            return canQueueOffline(shardKey);
        });

        const Writer = (): ReactElement => {
            const { mutate } = useMutation(makeRef("posts:create"));

            return (
                <button
                    data-testid="write"
                    // eslint-disable-next-line react-perf/jsx-no-new-function-as-prop -- test-only click handler; stable identity is irrelevant for a single fireEvent.
                    onClick={() => {
                        mutate({ title: "cold" })
                            .then((value) => {
                                outcome = `resolved:${String(value)}`;
                                settled.resolve(undefined);

                                return undefined;
                            })
                            .catch((error: unknown) => {
                                outcome = `rejected:${String(error)}`;
                                settled.resolve(undefined);
                            });
                    }}
                    type="button"
                >
                    write
                </button>
            );
        };

        render(
            <LunoraProvider client={client}>
                <Writer />
            </LunoraProvider>,
        );

        try {
            await act(async () => {
                onlineManager.setOnline(false);
                await Promise.resolve();
            });

            // No socket has ever opened, so the client cannot queue this write.
            fireEvent.click(screen.getByTestId("write"));

            // Told it cannot queue, the hook holds the write on the network instead of sending it.
            await act(async () => {
                await asked.promise;
            });

            expect(fetchMock).toHaveBeenCalledTimes(0);

            await act(async () => {
                onlineManager.setOnline(true);
                await settled.promise;
            });

            expect(fetchMock).toHaveBeenCalledTimes(1);
            expect(outcome).toBe("resolved:sent");
        } finally {
            onlineManager.setOnline(true);
            client.close();
        }
    });

    describe("online-only writes", () => {
        interface ColdWriter {
            client: LunoraClient;
            fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;
            send: () => Promise<unknown>;
        }

        /**
         * Renders a writer over a client that has never connected and whose network
         * is down: every `fetch` attempt rejects, and no WebSocket ever opens. `send`
         * starts one call and returns its promise, so a test awaits the settled call.
         */
        const renderColdWriter = (reference: FunctionReference, options?: { onlineOnly?: boolean }): ColdWriter => {
            const fetchMock = vi.fn<typeof fetch>(async () => {
                throw new TypeError("Failed to fetch");
            });
            const client = new LunoraClient({ fetch: fetchMock, url: "https://app.example", WebSocket: createMockWebSocket([]) });
            const handle = createRef<WriterHandle>();

            render(
                <LunoraProvider client={client}>
                    <MutationWriter apiKey="sk_live_secret" options={options} ref={handle} reference={reference} />
                </LunoraProvider>,
            );

            return {
                client,
                fetchMock,
                send: () => {
                    let attempt: Promise<unknown> = Promise.resolve();

                    act(() => {
                        attempt = handle.current?.send() ?? Promise.resolve();
                    });

                    return attempt;
                },
            };
        };

        it("rejects a sensitive write made before the client ever connected, and never sends it once online", async () => {
            expect.assertions(2);

            const { client, fetchMock, send } = renderColdWriter(makeSensitiveRef("accounts:linkApiKey"));

            try {
                await act(async () => {
                    onlineManager.setOnline(false);
                    await Promise.resolve();
                });

                await expect(send()).rejects.toMatchObject({ code: "OFFLINE_NOT_QUEUED" });

                await act(async () => {
                    onlineManager.setOnline(true);
                });

                // The one attempt made while offline; the write is not replayed once online.
                expect(fetchMock).toHaveBeenCalledTimes(1);
            } finally {
                onlineManager.setOnline(true);
                client.close();
            }
        });

        it("drops a sensitive or online-only call's arguments from the mutation cache once it settles, where an ordinary call keeps them", async () => {
            expect.hasAssertions();

            /** Run one write through a hook that stays mounted, and hand back the cache that held the call. */
            const writeWhileMounted = async (reference: FunctionReference, options?: { onlineOnly?: boolean }): Promise<QueryClient> => {
                const queryClient = new QueryClient();
                const mock = createMockClient();

                mock.mutation.mockResolvedValue({ ok: true });

                const handle = createRef<WriterHandle>();

                render(
                    <LunoraProvider client={mock.asClient} queryClient={queryClient}>
                        <MutationWriter apiKey="sk-test-1234" options={options} ref={handle} reference={reference} />
                    </LunoraProvider>,
                );

                await act(async () => {
                    await handle.current?.send();
                });

                return queryClient;
            };

            const ordinary = await writeWhileMounted(makeRef("accounts:note"));
            const sensitive = await writeWhileMounted(makeSensitiveRef("accounts:linkApiKey"));
            const perCall = await writeWhileMounted(makeRef("accounts:note"), { onlineOnly: true });

            // Default garbage-collection time: the settled call, with its arguments, stays cached.
            expect(ordinary.getMutationCache().getAll()).toHaveLength(1);

            // A sensitive call, and a per-call online-only write, leave the cache the moment they settle,
            // even though the hook that made them is still mounted and observing.
            expect(sensitive.getMutationCache().getAll()).toHaveLength(0);
            expect(perCall.getMutationCache().getAll()).toHaveLength(0);
        });

        it("rejects an explicit online-only write on a normal reference instead of holding it until online", async () => {
            expect.assertions(2);

            const { client, fetchMock, send } = renderColdWriter(makeRef("posts:create"), { onlineOnly: true });

            try {
                await act(async () => {
                    onlineManager.setOnline(false);
                    await Promise.resolve();
                });

                await expect(send()).rejects.toMatchObject({ code: "OFFLINE_NOT_QUEUED" });

                await act(async () => {
                    onlineManager.setOnline(true);
                });

                expect(fetchMock).toHaveBeenCalledTimes(1);
            } finally {
                onlineManager.setOnline(true);
                client.close();
            }
        });

        it("types onlineOnly per reference: `false` is refused on a sensitive one", () => {
            // Type-level only: the checks compile in the function below, which only
            // has to be defined for `tsc` to read it.
            expect.assertions(1);

            type SensitiveReference = FunctionReference & { readonly sensitive: true };
            const typeChecks = (plainMutate: MutationHook<FunctionReference>["mutate"], sensitiveMutate: MutationHook<SensitiveReference>["mutate"]): void => {
                plainMutate({}, { onlineOnly: false }).catch(() => undefined);
                plainMutate({}, { onlineOnly: true }).catch(() => undefined);
                sensitiveMutate({}, { onlineOnly: true }).catch(() => undefined);
                // @ts-expect-error -- a sensitive write is always online-only; `onlineOnly: false` is a type error
                sensitiveMutate({}, { onlineOnly: false }).catch(() => undefined);
            };

            expect(typeChecks).toBeTypeOf("function");
        });
    });
});
