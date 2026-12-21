import type { FunctionReference } from "@lunora/client";
import type { QuerySource } from "@lunora/client/query";
import { QueryClient } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { Activity, startTransition, StrictMode, useDeferredValue } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { LunoraProvider } from "../src/lunora-provider";
import useQuery from "../src/use-query";
import { createReplicaMock } from "./mock-replica-client";

const LIST: FunctionReference = { __lunoraRef: "todos:list" };
const NO_ARGS: Record<string, unknown> = {};
const LIST_ONE: Record<string, unknown> = { list: 1 };
const LIST_TWO: Record<string, unknown> = { list: 2 };
// Two distinct objects with the same content: what a re-render that rebuilds its args produces.
const LIST_ONE_AGAIN: Record<string, unknown> = { list: 1 };

// What the server returns, and what the replica holds for the same rows: a boolean is `0`/`1` and a nested object JSON text,
// so a fixture of flat strings would pass for the wrong reason.
const SERVER_ROWS = [{ done: true, id: "a", meta: { tag: "x" }, title: "network" }];
const LOCAL_ROWS = [{ done: 1, id: "a", meta: '{"tag":"x"}', title: "local" }];

const Display = ({
    args = NO_ARGS,
    onError,
    shardKey,
    source,
}: {
    args?: Record<string, unknown> | "skip";
    onError?: (error: { message: string }) => void;
    shardKey?: string;
    source?: QuerySource;
}): ReactElement => {
    const data = useQuery(LIST, args, { onError, shardKey, source });

    return <div data-testid="display">{data === undefined ? "loading" : JSON.stringify(data)}</div>;
};

const text = (): string | null => screen.getByTestId("display").textContent;

// A default-mode reader of the same query in the same provider: once it shows the server's value the cache holds it, which is
// the milestone a "never the network value" assertion on the local reader has to wait for.
const Probe = (): ReactElement => {
    const data = useQuery(LIST, NO_ARGS);

    return <div data-testid="probe">{data === undefined ? "loading" : JSON.stringify(data)}</div>;
};

const probe = (): string | null => screen.getByTestId("probe").textContent;

describe("useQuery source", () => {
    describe("default", () => {
        it.each([undefined, "network"] as const)("with source %s never opts into the replica or touches it", async (source) => {
            expect.hasAssertions();

            const mock = createReplicaMock({ queryImpl: () => SERVER_ROWS });

            render(
                <LunoraProvider client={mock.asClient}>
                    <Display source={source} />
                </LunoraProvider>,
            );

            await waitFor(() => {
                expect(text()).toBe(JSON.stringify(SERVER_ROWS));
            });

            expect(mock.localRows).not.toHaveBeenCalled();
            expect(mock.subscribeLocal).not.toHaveBeenCalled();
            expect(mock.replica.optIns).toHaveLength(0);

            for (const call of mock.subscribe.mock.calls) {
                expect((call[3] as { mirror?: boolean } | undefined)?.mirror).toBeUndefined();
            }
        });
    });

    describe("the three modes on one query", () => {
        // The same query, the same rows on both sides, under each mode: the replica is open and holds its rows when the hook mounts.
        const mountWithBoth = (source: QuerySource): ReturnType<typeof render> => {
            const mock = createReplicaMock({ queryImpl: () => SERVER_ROWS });

            mock.replica.open();
            mock.replica.setRows("todos:list", LOCAL_ROWS);

            return render(
                <LunoraProvider client={mock.asClient}>
                    <Display source={source} />
                </LunoraProvider>,
            );
        };

        it('"network" renders the network value', async () => {
            expect.hasAssertions();

            mountWithBoth("network");

            await waitFor(() => {
                expect(text()).toBe(JSON.stringify(SERVER_ROWS));
            });
        });

        it('"local" renders the local rows and never the network value', async () => {
            expect.hasAssertions();

            const mock = createReplicaMock({ queryImpl: () => SERVER_ROWS });

            mock.replica.open();
            mock.replica.setRows("todos:list", LOCAL_ROWS);

            render(
                <LunoraProvider client={mock.asClient}>
                    <Display source="local" />
                    <Probe />
                </LunoraProvider>,
            );

            expect(text()).toBe(JSON.stringify(LOCAL_ROWS));

            // The server confirms a value: it reaches the cache (the probe shows it) and must not reach the local reader.
            act(() => {
                mock.emit("todos:list", SERVER_ROWS);
            });

            await waitFor(() => {
                expect(probe()).toBe(JSON.stringify(SERVER_ROWS));
            });

            expect(text()).toBe(JSON.stringify(LOCAL_ROWS));
        });

        it('"local-then-network" renders the local rows first, then the network value', async () => {
            expect.hasAssertions();

            mountWithBoth("local-then-network");

            expect(text()).toBe(JSON.stringify(LOCAL_ROWS));

            await waitFor(() => {
                expect(text()).toBe(JSON.stringify(SERVER_ROWS));
            });
        });
    });

    describe("the window a reader attached with", () => {
        // Every window the replica was given, in order: a first-match lookup would pass for the wrong attachment.
        const mirrorWindows = (mock: ReturnType<typeof createReplicaMock>): (number | undefined)[] =>
            mock.subscribe.mock.calls
                .map((call) => call[3] as { keepWarmMs?: number; mirror?: boolean } | undefined)
                .filter((options) => options?.mirror === true)
                .map((options) => options?.keepWarmMs);

        // The shard of every mirror attachment, in order.
        const mirrorShards = (mock: ReturnType<typeof createReplicaMock>): (string | undefined)[] =>
            mock.subscribe.mock.calls
                .map((call) => call[3] as { mirror?: boolean; shardKey?: string } | undefined)
                .filter((options) => options?.mirror === true)
                .map((options) => options?.shardKey);

        interface Props {
            args?: Record<string, unknown> | "skip";
            keepWarmMs?: number;
            shardKey?: string;
            source?: QuerySource;
        }

        const Windowed = ({ args = NO_ARGS, keepWarmMs, shardKey, source = "network" }: Props): ReactElement => {
            useQuery(LIST, args, { keepWarmMs, shardKey, source });

            return <div />;
        };

        const openMock = (): ReturnType<typeof createReplicaMock> => {
            const mock = createReplicaMock({ queryImpl: () => SERVER_ROWS });

            mock.replica.open();
            mock.replica.setRows("todos:list", LOCAL_ROWS);

            return mock;
        };

        const within = (client: ReturnType<typeof createReplicaMock>["asClient"], props: Props): ReactElement => (
            <LunoraProvider client={client}>
                <Windowed args={props.args} keepWarmMs={props.keepWarmMs} shardKey={props.shardKey} source={props.source} />
            </LunoraProvider>
        );

        const withQueryClient = (client: ReturnType<typeof createReplicaMock>["asClient"], queryClient: QueryClient, props: Props): ReactElement => (
            <LunoraProvider client={client} queryClient={queryClient}>
                <Windowed args={props.args} keepWarmMs={props.keepWarmMs} shardKey={props.shardKey} source={props.source} />
            </LunoraProvider>
        );

        it("is the one the network attachment is made with again when a hidden reader is revealed", () => {
            expect.assertions(1);

            const mock = openMock();
            const shown = (keepWarmMs: number, mode: "hidden" | "visible"): ReactElement => (
                <LunoraProvider client={mock.asClient}>
                    <Activity mode={mode}>
                        <Windowed keepWarmMs={keepWarmMs} source="local" />
                    </Activity>
                </LunoraProvider>
            );
            const view = render(shown(5000, "visible"));

            // Changing the option alone attaches nothing; hiding releases both attachments, and revealing makes both again.
            view.rerender(shown(0, "visible"));
            view.rerender(shown(0, "hidden"));
            view.rerender(shown(0, "visible"));

            expect(mirrorWindows(mock)).toStrictEqual([5000, 0]);
        });

        it("keeps a shard apart from an absent one whatever the string that stands for absence in a key", () => {
            expect.assertions(1);

            const mock = openMock();
            const view = render(within(mock.asClient, { source: "local" }));

            view.rerender(within(mock.asClient, { shardKey: "\u0001", source: "local" }));
            view.rerender(within(mock.asClient, { source: "local" }));

            expect(mirrorShards(mock)).toStrictEqual([undefined, "\u0001", undefined]);
        });

        it("is kept when it switches to a replica source and names none", () => {
            expect.assertions(2);

            const mock = openMock();
            // Named while attached to the network and left out after: the reader's window is the one it attached with.
            const view = render(within(mock.asClient, { keepWarmMs: 0, source: "network" }));

            expect(mirrorWindows(mock)).toStrictEqual([]);

            view.rerender(within(mock.asClient, { source: "local" }));

            expect(mirrorWindows(mock)).toStrictEqual([0]);
        });

        it("is the one named when the query leaves skip, whatever it was while skipped", () => {
            expect.assertions(1);

            const mock = openMock();
            const view = render(within(mock.asClient, { args: "skip", source: "local" }));

            // `"skip"` and `{}` share a key, so only the transition tells the window of the skipped render from the attached one's.
            view.rerender(within(mock.asClient, { args: NO_ARGS, keepWarmMs: 0, source: "local" }));

            expect(mirrorWindows(mock)).toStrictEqual([0]);
        });

        it("is the one named on attach when a skipped reader later switches to a replica source and names none", () => {
            expect.assertions(1);

            const mock = openMock();
            const view = render(within(mock.asClient, { args: "skip", source: "network" }));

            view.rerender(within(mock.asClient, { args: NO_ARGS, keepWarmMs: 0, source: "network" }));
            view.rerender(within(mock.asClient, { args: NO_ARGS, source: "local" }));

            expect(mirrorWindows(mock)).toStrictEqual([0]);
        });

        it("is taken again at every attach after a skip", () => {
            expect.assertions(1);

            const mock = openMock();
            const view = render(within(mock.asClient, { keepWarmMs: 0, source: "local" }));

            view.rerender(within(mock.asClient, { args: "skip", keepWarmMs: 0, source: "local" }));
            view.rerender(within(mock.asClient, { args: NO_ARGS, keepWarmMs: 5, source: "local" }));
            view.rerender(within(mock.asClient, { args: "skip", keepWarmMs: 5, source: "local" }));
            view.rerender(within(mock.asClient, { args: NO_ARGS, keepWarmMs: 9, source: "local" }));

            expect(mirrorWindows(mock)).toStrictEqual([0, 5, 9]);
        });

        it("is taken again with new args", () => {
            expect.assertions(1);

            const mock = openMock();
            const view = render(within(mock.asClient, { args: LIST_ONE, keepWarmMs: 0, source: "local" }));

            view.rerender(within(mock.asClient, { args: LIST_TWO, keepWarmMs: 7, source: "local" }));

            expect(mirrorWindows(mock)).toStrictEqual([0, 7]);
        });

        it("is not taken again when args are rebuilt with the same content", () => {
            expect.assertions(2);

            const mock = openMock();
            const view = render(within(mock.asClient, { args: LIST_ONE, keepWarmMs: 0, source: "local" }));

            view.rerender(within(mock.asClient, { args: LIST_ONE_AGAIN, keepWarmMs: 7, source: "local" }));

            expect(mirrorWindows(mock)).toStrictEqual([0]);
            expect(mock.replica.optIns.filter((entry) => entry.active)).toHaveLength(1);
        });

        it("applies a new value at the next attach, and never re-subscribes the live one", () => {
            expect.assertions(3);

            const mock = openMock();
            const view = render(within(mock.asClient, { keepWarmMs: 0, source: "local" }));

            view.rerender(within(mock.asClient, { keepWarmMs: 5, source: "local" }));

            expect(mirrorWindows(mock)).toStrictEqual([0]);
            expect(mock.replica.optIns).toHaveLength(1);
            expect(mock.replica.optIns[0]?.active).toBe(true);
        });

        it("starts over when the reader is mounted again", () => {
            expect.assertions(1);

            const mock = openMock();
            const view = render(within(mock.asClient, { keepWarmMs: 0, source: "local" }));

            view.unmount();
            render(within(mock.asClient, { source: "local" }));

            expect(mirrorWindows(mock)).toStrictEqual([0, undefined]);
        });

        it("is taken again when the provider's client is swapped", () => {
            expect.assertions(2);

            const first = openMock();
            const second = openMock();
            const view = render(within(first.asClient, { keepWarmMs: 0, source: "network" }));

            view.rerender(within(second.asClient, { keepWarmMs: 5, source: "network" }));
            view.rerender(within(second.asClient, { keepWarmMs: 5, source: "local" }));

            expect(mirrorWindows(first)).toStrictEqual([]);
            expect(mirrorWindows(second)).toStrictEqual([5]);
        });

        it("moves the replica to the new window when the query client is swapped under a replica source", () => {
            expect.assertions(3);

            const mock = openMock();
            const view = render(withQueryClient(mock.asClient, new QueryClient(), { keepWarmMs: 5, source: "local" }));

            // The network attachment is made again against the new cache with `0`: the mirror is the same reader's, so it follows.
            view.rerender(withQueryClient(mock.asClient, new QueryClient(), { keepWarmMs: 0, source: "local" }));

            expect(mirrorWindows(mock)).toStrictEqual([5, 0]);
            expect(mock.replica.optIns.map((entry) => entry.active)).toStrictEqual([false, true]);
            expect(mock.replica.optIns).toHaveLength(2);
        });

        it("is taken again when the query client is swapped, as the network attachment is", () => {
            expect.assertions(1);

            const mock = openMock();
            const swapped = new QueryClient();
            const view = render(withQueryClient(mock.asClient, new QueryClient(), { keepWarmMs: 0, source: "network" }));

            // The network attachment is made again against the new cache, with the window named now.
            view.rerender(withQueryClient(mock.asClient, swapped, { keepWarmMs: 5, source: "network" }));
            view.rerender(withQueryClient(mock.asClient, swapped, { keepWarmMs: 5, source: "local" }));

            expect(mirrorWindows(mock)).toStrictEqual([5]);
        });
    });

    describe("local", () => {
        it("is undefined until the replica is open and holds the table, then the rows, and ignores the network value", async () => {
            expect.hasAssertions();

            const mock = createReplicaMock({ queryImpl: () => SERVER_ROWS });

            render(
                <LunoraProvider client={mock.asClient}>
                    <Display source="local" />
                </LunoraProvider>,
            );

            expect(text()).toBe("loading");

            act(() => {
                mock.replica.open();
            });

            // Open, but nothing mirrored yet: not an empty table.
            expect(text()).toBe("loading");

            act(() => {
                mock.replica.setRows("todos:list", LOCAL_ROWS);
            });

            expect(text()).toBe(JSON.stringify(LOCAL_ROWS));

            // The network read is off: only the subscription that feeds the replica is open, and it opted in.
            expect(mock.query).not.toHaveBeenCalled();
            expect(mock.replica.optIns.map((entry) => entry.ref)).toStrictEqual(["todos:list"]);
        });

        it("shows an empty table as an empty list, not as loading", () => {
            expect.hasAssertions();

            const mock = createReplicaMock();

            mock.replica.open();
            mock.replica.setRows("todos:list", []);

            render(
                <LunoraProvider client={mock.asClient}>
                    <Display source="local" />
                </LunoraProvider>,
            );

            expect(text()).toBe("[]");
        });

        it("reports a subscription error the server pushes, through the network subscription that stays open", () => {
            expect.hasAssertions();

            const mock = createReplicaMock();
            const onError = vi.fn<(error: { message: string }) => void>();

            render(
                <LunoraProvider client={mock.asClient}>
                    <Display onError={onError} source="local" />
                </LunoraProvider>,
            );

            mock.emitError("todos:list", { message: "denied" });

            expect(onError).toHaveBeenCalledExactlyOnceWith({ message: "denied" });
        });
    });

    describe("local-then-network", () => {
        it("reports a server error once: the network read already does", async () => {
            expect.hasAssertions();

            const mock = createReplicaMock({ queryImpl: () => SERVER_ROWS });
            const onError = vi.fn<(error: { message: string }) => void>();

            render(
                <LunoraProvider client={mock.asClient}>
                    <Display onError={onError} source="local-then-network" />
                </LunoraProvider>,
            );

            await waitFor(() => {
                expect(text()).toBe(JSON.stringify(SERVER_ROWS));
            });

            mock.emitError("todos:list", { message: "denied" });

            expect(onError).toHaveBeenCalledExactlyOnceWith({ message: "denied" });
        });

        it("tells onError when the replica refuses the query and keeps serving the network value", async () => {
            expect.hasAssertions();

            const mock = createReplicaMock({ queryImpl: () => SERVER_ROWS });
            const onError = vi.fn<(error: { message: string }) => void>();
            const original = mock.subscribe.getMockImplementation() as (...input: unknown[]) => () => void;

            // The replica allows one argument set per function: the second `subscribe(..., { mirror: true })` throws.
            mock.subscribe.mockImplementation((reference, args, callback, options) => {
                if ((options as { mirror?: boolean } | undefined)?.mirror) {
                    throw new Error("'todos:list' is already mirrored with other arguments");
                }

                return original(reference, args, callback, options);
            });

            render(
                <LunoraProvider client={mock.asClient}>
                    <Display onError={onError} source="local-then-network" />
                </LunoraProvider>,
            );

            await waitFor(() => {
                expect(text()).toBe(JSON.stringify(SERVER_ROWS));
            });

            expect(onError).toHaveBeenCalledExactlyOnceWith({ message: "'todos:list' is already mirrored with other arguments" });
        });
    });

    describe("a client without a replica", () => {
        it('reads no local rows: "local" stays empty and "local-then-network" falls back to the network value', async () => {
            expect.hasAssertions();

            const mock = createReplicaMock({ queryImpl: () => SERVER_ROWS, withReplica: false });

            const view = render(
                <LunoraProvider client={mock.asClient}>
                    <Display source="local" />
                </LunoraProvider>,
            );

            expect(text()).toBe("loading");

            view.unmount();

            render(
                <LunoraProvider client={mock.asClient}>
                    <Display source="local-then-network" />
                </LunoraProvider>,
            );

            await waitFor(() => {
                expect(text()).toBe(JSON.stringify(SERVER_ROWS));
            });
        });
    });

    describe("server rendering", () => {
        it("never reads the replica during a server render, whatever the mode", () => {
            expect.hasAssertions();

            const mock = createReplicaMock({ queryImpl: () => SERVER_ROWS });

            mock.replica.open();
            mock.replica.setRows("todos:list", LOCAL_ROWS);

            for (const source of ["local", "local-then-network"] as const) {
                const view = renderToString(
                    <LunoraProvider client={mock.asClient}>
                        <Display source={source} />
                    </LunoraProvider>,
                );

                expect(view).toContain("loading");
            }

            expect(mock.localRows).not.toHaveBeenCalled();
            expect(mock.subscribeLocal).not.toHaveBeenCalled();
            expect(mock.replica.optIns).toHaveLength(0);
        });

        it("hydrates over server markup without a mismatch and then shows the local rows", async () => {
            expect.hasAssertions();

            const mock = createReplicaMock();

            mock.replica.open();
            mock.replica.setRows("todos:list", LOCAL_ROWS);

            const tree = (): ReactElement => (
                <LunoraProvider client={mock.asClient}>
                    <Display source="local" />
                </LunoraProvider>
            );
            const container = document.createElement("div");

            document.body.append(container);
            container.innerHTML = renderToString(tree());

            const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);

            await act(async () => {
                hydrateRoot(container, tree());
            });

            expect(errors).not.toHaveBeenCalled();
            expect(container.textContent).toBe(JSON.stringify(LOCAL_ROWS));

            errors.mockRestore();
            container.remove();
        });
    });

    describe("rendering modes", () => {
        it("opts in once under strict mode's double mount and releases on unmount", () => {
            expect.hasAssertions();

            const mock = createReplicaMock();

            const view = render(
                <StrictMode>
                    <LunoraProvider client={mock.asClient}>
                        <Display source="local" />
                    </LunoraProvider>
                </StrictMode>,
            );

            // Strict mode mounts, unmounts and mounts again: whatever it opened first is released, one opt-in is live.
            expect(mock.replica.optIns.filter((entry) => entry.active)).toHaveLength(1);

            view.unmount();

            expect(mock.replica.optIns.filter((entry) => entry.active)).toHaveLength(0);
        });

        it("reads the replica once per change, not once per render, so concurrent re-renders see one snapshot", () => {
            expect.hasAssertions();

            const mock = createReplicaMock();

            mock.replica.open();
            mock.replica.setRows("todos:list", LOCAL_ROWS);

            const Deferred = (): ReactElement => {
                const data = useDeferredValue(useQuery(LIST, NO_ARGS, { source: "local" }));

                return <div data-testid="display">{data === undefined ? "loading" : JSON.stringify(data)}</div>;
            };

            const view = render(
                <LunoraProvider client={mock.asClient}>
                    <Deferred />
                </LunoraProvider>,
            );

            const reads = mock.localRows.mock.calls.length;

            // Unrelated re-renders, one of them a transition: the snapshot is cached until the replica notifies.
            view.rerender(
                <LunoraProvider client={mock.asClient}>
                    <Deferred />
                </LunoraProvider>,
            );

            act(() => {
                startTransition(() => {
                    view.rerender(
                        <LunoraProvider client={mock.asClient}>
                            <Deferred />
                        </LunoraProvider>,
                    );
                });
            });

            expect(mock.localRows).toHaveBeenCalledTimes(reads);

            act(() => {
                mock.replica.setRows("todos:list", [{ ...LOCAL_ROWS[0], title: "later" }]);
            });

            expect(text()).toContain("later");
            expect(mock.localRows).toHaveBeenCalledTimes(reads + 1);
        });

        it("opts the new query in and releases the old one when the args change", () => {
            expect.hasAssertions();

            const mock = createReplicaMock();

            const view = render(
                <LunoraProvider client={mock.asClient}>
                    <Display args={LIST_ONE} source="local" />
                </LunoraProvider>,
            );

            view.rerender(
                <LunoraProvider client={mock.asClient}>
                    <Display args={LIST_TWO} source="local" />
                </LunoraProvider>,
            );

            expect(mock.replica.optIns).toHaveLength(2);
            expect(mock.replica.optIns.map((entry) => entry.active)).toStrictEqual([false, true]);
        });

        // The replica holds one argument set per function: what it is told to mirror is what the rows are. A binding
        // that kept the first args or shard would keep serving (and re-mirroring) the old query's rows.
        it("mirrors the new args and shard key, and only those, after either changes", () => {
            expect.hasAssertions();

            const mock = createReplicaMock();
            const mirrored = (): unknown[] =>
                mock.subscribe.mock.calls
                    .filter((call) => (call[3] as { mirror?: boolean } | undefined)?.mirror === true)
                    .map((call) => [call[1], (call[3] as { shardKey?: string }).shardKey]);
            const tree = (args: Record<string, unknown>, shardKey: string | undefined): ReactElement => (
                <LunoraProvider client={mock.asClient}>
                    <Display args={args} shardKey={shardKey} source="local" />
                </LunoraProvider>
            );

            const view = render(tree(LIST_ONE, "a"));

            view.rerender(tree(LIST_TWO, "a"));
            view.rerender(tree(LIST_TWO, "b"));
            view.rerender(tree(LIST_TWO, undefined));

            expect(mirrored()).toStrictEqual([
                [LIST_ONE, "a"],
                [LIST_TWO, "a"],
                [LIST_TWO, "b"],
                [LIST_TWO, undefined],
            ]);
            expect(mock.replica.optIns.map((entry) => entry.active)).toStrictEqual([false, false, false, true]);
            // The rows are read for the query that is mirrored now, not for the first args or shard.
            expect(mock.localRows).toHaveBeenLastCalledWith(LIST, LIST_TWO, undefined);
        });

        it("reports a refusal to the onError of the render that changed the args, not the first one", () => {
            expect.hasAssertions();

            const mock = createReplicaMock();
            const first = vi.fn<(error: { message: string }) => void>();
            const second = vi.fn<(error: { message: string }) => void>();
            const original = mock.subscribe.getMockImplementation() as (...input: unknown[]) => () => void;

            mock.subscribe.mockImplementation((reference, args, callback, options) => {
                if ((options as { mirror?: boolean } | undefined)?.mirror && (args as { list?: number }).list === 2) {
                    throw new Error("already mirrored with other arguments");
                }

                return original(reference, args, callback, options);
            });

            const view = render(
                <LunoraProvider client={mock.asClient}>
                    <Display args={LIST_ONE} onError={first} source="local" />
                </LunoraProvider>,
            );

            view.rerender(
                <LunoraProvider client={mock.asClient}>
                    <Display args={LIST_TWO} onError={second} source="local" />
                </LunoraProvider>,
            );

            expect(first).not.toHaveBeenCalled();
            expect(second).toHaveBeenCalledExactlyOnceWith({ message: "already mirrored with other arguments" });
        });

        it("does not rebuild the replica binding for an equal args object on every render", () => {
            expect.hasAssertions();

            const mock = createReplicaMock();

            const view = render(
                <LunoraProvider client={mock.asClient}>
                    <Display args={LIST_ONE} source="local" />
                </LunoraProvider>,
            );

            for (let index = 0; index < 3; index += 1) {
                view.rerender(
                    <LunoraProvider client={mock.asClient}>
                        <Display args={LIST_ONE_AGAIN} source="local" />
                    </LunoraProvider>,
                );
            }

            expect(mock.replica.optIns).toHaveLength(1);
        });

        it.each(["local", "local-then-network"] as const)('keeps "skip" as a skip in %s mode', (source) => {
            expect.hasAssertions();

            const mock = createReplicaMock();

            mock.replica.open();
            mock.replica.setRows("todos:list", LOCAL_ROWS);

            render(
                <LunoraProvider client={mock.asClient}>
                    <Display args="skip" source={source} />
                </LunoraProvider>,
            );

            expect(text()).toBe("loading");
            expect(mock.subscribe).not.toHaveBeenCalled();
            expect(mock.localRows).not.toHaveBeenCalled();
        });
    });
});
