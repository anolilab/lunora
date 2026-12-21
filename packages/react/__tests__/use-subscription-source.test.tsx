import type { FunctionReference } from "@lunora/client";
import type { QuerySource } from "@lunora/client/query";
import { act, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { Activity } from "react";
import { describe, expect, it } from "vitest";

import { LunoraProvider } from "../src/lunora-provider";
import useSubscription from "../src/use-subscription";
import { createReplicaMock } from "./mock-replica-client";

const LIST: FunctionReference = { __lunoraRef: "todos:list" };
const NO_ARGS: Record<string, unknown> = {};
const PAGE_TWO: Record<string, unknown> = { page: 2 };

// What the server pushes, and what the replica holds for the same rows: a boolean is `0`/`1` and a nested object JSON text,
// so a fixture of flat strings would pass for the wrong reason.
const SERVER_ROWS = [{ done: true, id: "a", meta: { tag: "x" }, title: "network" }];
const LOCAL_ROWS = [{ done: 1, id: "a", meta: '{"tag":"x"}', title: "local" }];

const Display = ({ args = NO_ARGS, source }: { args?: Record<string, unknown> | "skip"; source?: QuerySource }): ReactElement => {
    const { data, error } = useSubscription(LIST, args, { source });

    if (error) {
        return <div data-testid="display">error: {error.message}</div>;
    }

    return <div data-testid="display">{data === undefined ? "pending" : JSON.stringify(data)}</div>;
};

const text = (): string | null => screen.getByTestId("display").textContent;

/** The options of the `subscribe` that opted a query into the replica, if one has been made. */
const mirroredOptions = (mock: ReturnType<typeof createReplicaMock>): { keepWarmMs?: number } | undefined =>
    mock.subscribe.mock.calls.map((call) => call[3] as { keepWarmMs?: number; mirror?: boolean } | undefined).find((options) => options?.mirror === true);

describe("useSubscription source", () => {
    it.each([undefined, "network"] as const)("with source %s never opts into the replica or touches it", (source) => {
        expect.hasAssertions();

        const mock = createReplicaMock();

        render(
            <LunoraProvider client={mock.asClient}>
                <Display source={source} />
            </LunoraProvider>,
        );

        act(() => {
            mock.emit("todos:list", SERVER_ROWS);
        });

        expect(text()).toBe(JSON.stringify(SERVER_ROWS));
        expect(mock.localRows).not.toHaveBeenCalled();
        expect(mock.subscribeLocal).not.toHaveBeenCalled();
        expect(mock.replica.optIns).toHaveLength(0);
    });

    it('"local" shows the local rows and never the pushed value, and opts the query into the replica', () => {
        expect.hasAssertions();

        const mock = createReplicaMock();

        mock.replica.open();
        mock.replica.setRows("todos:list", LOCAL_ROWS);

        render(
            <LunoraProvider client={mock.asClient}>
                <Display source="local" />
            </LunoraProvider>,
        );

        expect(text()).toBe(JSON.stringify(LOCAL_ROWS));

        act(() => {
            mock.emit("todos:list", SERVER_ROWS);
        });

        expect(text()).toBe(JSON.stringify(LOCAL_ROWS));
        expect(mock.replica.optIns.map((entry) => entry.ref)).toStrictEqual(["todos:list"]);
    });

    it('"local" still reports an error the server pushes', async () => {
        expect.hasAssertions();

        const mock = createReplicaMock();

        mock.replica.open();
        mock.replica.setRows("todos:list", LOCAL_ROWS);

        render(
            <LunoraProvider client={mock.asClient}>
                <Display source="local" />
            </LunoraProvider>,
        );

        await act(async () => {
            mock.emitError("todos:list", { code: "FORBIDDEN", message: "denied" });
        });

        expect(text()).toBe("error: denied");
    });

    it('"local-then-network" shows the local rows until the pushed value arrives, then that value', () => {
        expect.hasAssertions();

        const mock = createReplicaMock();

        mock.replica.open();
        mock.replica.setRows("todos:list", LOCAL_ROWS);

        render(
            <LunoraProvider client={mock.asClient}>
                <Display source="local-then-network" />
            </LunoraProvider>,
        );

        expect(text()).toBe(JSON.stringify(LOCAL_ROWS));

        act(() => {
            mock.emit("todos:list", SERVER_ROWS);
        });

        expect(text()).toBe(JSON.stringify(SERVER_ROWS));
    });

    it("gives the replica the window the reader asked for, and none it did not", () => {
        expect.assertions(2);

        const mock = createReplicaMock();

        mock.replica.open();
        mock.replica.setRows("todos:list", LOCAL_ROWS);

        const Windowed = ({ keepWarmMs }: { keepWarmMs?: number }): ReactElement => {
            useSubscription(LIST, NO_ARGS, { keepWarmMs, source: "local" });

            return <div />;
        };

        const { unmount } = render(
            <LunoraProvider client={mock.asClient}>
                <Windowed keepWarmMs={0} />
            </LunoraProvider>,
        );

        // The mirror is the reader's own attachment: a reader that asked for no window must not be given the client's by it.
        expect(mirroredOptions(mock)?.keepWarmMs).toBe(0);

        unmount();
        mock.subscribe.mockClear();

        render(
            <LunoraProvider client={mock.asClient}>
                <Windowed />
            </LunoraProvider>,
        );

        // A reader that named none counts as the client's own: the option is left out, and the client applies its default.
        expect(mirroredOptions(mock)?.keepWarmMs).toBeUndefined();
    });

    it("keeps the window a reader attached with when it later switches to a replica source and names none", () => {
        expect.assertions(2);

        const mock = createReplicaMock();

        mock.replica.open();
        mock.replica.setRows("todos:list", LOCAL_ROWS);

        const Switching = ({ source }: { source: QuerySource }): ReactElement => {
            // `keepWarmMs` is named while attached to the network and left out after: the reader's window is the one it attached with.
            useSubscription(LIST, NO_ARGS, source === "network" ? { keepWarmMs: 0, source } : { source });

            return <div />;
        };

        const view = render(
            <LunoraProvider client={mock.asClient}>
                <Switching source="network" />
            </LunoraProvider>,
        );

        expect(mirroredOptions(mock)).toBeUndefined();

        view.rerender(
            <LunoraProvider client={mock.asClient}>
                <Switching source="local" />
            </LunoraProvider>,
        );

        // The network attachment still holds the `0` it was given, and the mirror, which is the same reader's, must not widen it.
        expect(mirroredOptions(mock)?.keepWarmMs).toBe(0);
    });

    it('"local-then-network" stays on the network once it pushed, an error included, and starts over with new args', async () => {
        expect.assertions(5);

        const mock = createReplicaMock();

        mock.replica.open();
        mock.replica.setRows("todos:list", LOCAL_ROWS);

        const Detail = ({ args }: { args: Record<string, unknown> }): ReactElement => {
            const { data, error } = useSubscription(LIST, args, { source: "local-then-network" });

            return <div data-testid="display">{`${data === undefined ? "pending" : JSON.stringify(data)}|${error === undefined ? "ok" : error.message}`}</div>;
        };

        const view = render(
            <LunoraProvider client={mock.asClient}>
                <Detail args={NO_ARGS} />
            </LunoraProvider>,
        );

        expect(text()).toBe(`${JSON.stringify(LOCAL_ROWS)}|ok`);

        act(() => {
            mock.emit("todos:list", SERVER_ROWS);
        });

        expect(text()).toBe(`${JSON.stringify(SERVER_ROWS)}|ok`);

        // The error clears the pushed value; the replica's rows, which are in another shape, must not come back in its place.
        await act(async () => {
            mock.emitError("todos:list", { code: "FORBIDDEN", message: "denied" });
        });

        expect(text()).toBe("pending|denied");

        view.rerender(
            <LunoraProvider client={mock.asClient}>
                <Detail args={PAGE_TWO} />
            </LunoraProvider>,
        );

        // Other args are a subscription of their own, which has pushed nothing yet.
        expect(text()).toBe(`${JSON.stringify(LOCAL_ROWS)}|ok`);

        act(() => {
            mock.emit("todos:list", SERVER_ROWS);
        });

        expect(text()).toBe(`${JSON.stringify(SERVER_ROWS)}|ok`);
    });

    it('"local" reads nothing for a skipped subscription', () => {
        expect.hasAssertions();

        const mock = createReplicaMock();

        mock.replica.open();
        mock.replica.setRows("todos:list", LOCAL_ROWS);

        render(
            <LunoraProvider client={mock.asClient}>
                <Display args="skip" source="local" />
            </LunoraProvider>,
        );

        expect(text()).toBe("pending");
        expect(mock.replica.optIns).toHaveLength(0);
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
            useSubscription(LIST, args, { keepWarmMs, shardKey, source });

            return <div />;
        };

        const openMock = (): ReturnType<typeof createReplicaMock> => {
            const mock = createReplicaMock();

            mock.replica.open();
            mock.replica.setRows("todos:list", LOCAL_ROWS);

            return mock;
        };

        const within = (client: ReturnType<typeof createReplicaMock>["asClient"], props: Props): ReactElement => (
            <LunoraProvider client={client}>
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

        it("is the one named when the subscription leaves skip, and taken again at every attach after one", () => {
            expect.assertions(1);

            const mock = openMock();
            const view = render(within(mock.asClient, { args: "skip", source: "local" }));

            // A skipped subscription is keyed apart from `{}`, so its window is not the one the attachment is given.
            view.rerender(within(mock.asClient, { args: NO_ARGS, keepWarmMs: 0, source: "local" }));
            view.rerender(within(mock.asClient, { args: "skip", keepWarmMs: 0, source: "local" }));
            view.rerender(within(mock.asClient, { args: NO_ARGS, keepWarmMs: 5, source: "local" }));

            expect(mirrorWindows(mock)).toStrictEqual([0, 5]);
        });

        it("is the one named on attach when a skipped reader later switches to a replica source and names none", () => {
            expect.assertions(1);

            const mock = openMock();
            const view = render(within(mock.asClient, { args: "skip", source: "network" }));

            view.rerender(within(mock.asClient, { args: NO_ARGS, keepWarmMs: 0, source: "network" }));
            view.rerender(within(mock.asClient, { args: NO_ARGS, source: "local" }));

            expect(mirrorWindows(mock)).toStrictEqual([0]);
        });

        it("is taken again with new args, and not when they are rebuilt with the same content", () => {
            expect.assertions(1);

            const mock = openMock();
            const view = render(within(mock.asClient, { args: { page: 1 }, keepWarmMs: 0, source: "local" }));

            view.rerender(within(mock.asClient, { args: { page: 1 }, keepWarmMs: 3, source: "local" }));
            view.rerender(within(mock.asClient, { args: PAGE_TWO, keepWarmMs: 7, source: "local" }));

            expect(mirrorWindows(mock)).toStrictEqual([0, 7]);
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
    });
});
