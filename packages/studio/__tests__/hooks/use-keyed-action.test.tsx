import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import useKeyedAction from "../../src/hooks/use-keyed-action";

type Run = ReturnType<typeof useKeyedAction>["run"];

/** A promise the test settles by hand, so two actions can be in flight at once. */
const deferred = (): { reject: (reason: unknown) => void; resolve: () => void; settle: Promise<void> } => {
    const handles = {} as { reject: (reason: unknown) => void; resolve: () => void };
    const settle = new Promise<void>((resolve, reject) => {
        handles.resolve = resolve;
        handles.reject = reject;
    });

    return { ...handles, settle };
};

describe("useKeyedAction", () => {
    const mount = (): { run: () => Run } => {
        let current: Run | undefined;

        const Probe = (): React.ReactElement => {
            const { busyKeys, errors, run } = useKeyedAction();

            current = run;

            return (
                <>
                    <span data-testid="busy">{[...busyKeys].toSorted((a, b) => a.localeCompare(b)).join(",")}</span>
                    <span data-testid="errors">{[...errors].map(([key, message]) => `${key}=${message}`).join(",")}</span>
                </>
            );
        };

        render(<Probe />);

        return {
            run: () => {
                if (current === undefined) {
                    throw new Error("the probe has not rendered");
                }

                return current;
            },
        };
    };

    const busy = (): string | null => screen.getByTestId("busy").textContent;
    const errors = (): string | null => screen.getByTestId("errors").textContent;

    it("marks only its own key busy, and the first action to settle leaves the other busy", async () => {
        expect.assertions(4);

        const { run } = mount();
        const first = deferred();
        const second = deferred();
        let firstDone: Promise<void> | undefined;
        let secondDone: Promise<void> | undefined;

        act(() => {
            firstDone = run()("a", async () => first.settle);
            secondDone = run()("b", async () => second.settle);
        });

        expect(busy()).toBe("a,b");

        await act(async () => {
            first.resolve();
            await firstDone;
        });

        expect(busy()).toBe("b");

        await act(async () => {
            second.resolve();
            await secondDone;
        });

        expect(busy()).toBe("");
        expect(errors()).toBe("");
    });

    it("keeps a rejection as that key's error, without throwing and without touching another key", async () => {
        expect.assertions(3);

        const { run } = mount();
        const failing = deferred();
        const passing = deferred();
        let failedDone: Promise<void> | undefined;
        let passedDone: Promise<void> | undefined;

        act(() => {
            failedDone = run()("a", async () => failing.settle);
            passedDone = run()("b", async () => passing.settle);
        });

        await act(async () => {
            failing.reject(new Error("refused"));
            await failedDone;
        });

        expect(errors()).toBe("a=refused");

        await act(async () => {
            passing.resolve();
            await passedDone;
        });

        // The success of one key does not clear the error of another.
        expect(errors()).toBe("a=refused");
        expect(busy()).toBe("");
    });

    it("clears a key's earlier error when it runs again", async () => {
        expect.assertions(2);

        const { run } = mount();

        await act(async () => {
            await run()("a", async () => {
                throw new Error("refused");
            });
        });

        expect(errors()).toBe("a=refused");

        await act(async () => {
            await run()("a", async () => {});
        });

        expect(errors()).toBe("");
    });

    it("runs `settled` once the action is over, even when it was refused, and leaves the key idle", async () => {
        expect.assertions(3);

        const { run } = mount();
        const order: string[] = [];

        await act(async () => {
            await run()(
                "a",
                async () => {
                    order.push("action");

                    throw new Error("refused");
                },
                () => {
                    order.push("settled");
                },
            );
        });

        expect(order).toStrictEqual(["action", "settled"]);
        expect(busy()).toBe("");
        expect(errors()).toBe("a=refused");
    });
});
