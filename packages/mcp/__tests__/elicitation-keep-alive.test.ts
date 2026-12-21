import { afterEach, describe, expect, it, vi } from "vitest";

import type { CallExtra, ElicitingServer } from "../src/elicitation";
import { humanApprovalFor } from "../src/elicitation";

/**
 * The ten-minute review window is capped by the client's own tool-call timeout (60 seconds in the SDK by default),
 * which the server cannot raise. A call that carries a `progressToken` tells the client it is alive while the person
 * reads, so a client that resets its timeout on progress keeps waiting. The clock is faked: what is asserted is what is
 * sent and when it stops, not how long a real wait takes.
 */
const KEEP_ALIVE_MS = 20_000;

type Action = "accept" | "cancel" | "decline";

/** An elicit request that stays open until the test answers it. */
const pendingElicitation = () => {
    let answer!: (action: Action) => void;
    const answered = new Promise<{ action: Action }>((resolve) => {
        answer = (action) => {
            resolve({ action });
        };
    });
    const server: ElicitingServer = {
        elicitInput: async () => answered,
        getClientCapabilities: () => {
            return { elicitation: { form: {} } };
        },
    };

    return { answer, server };
};

const progressSender = () =>
    vi.fn<NonNullable<CallExtra["sendNotification"]>>(async () => {
        // The transport accepts the notification.
    });

describe("a write waiting on a person keeps its call alive", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("sends a progress notification on the caller's token each interval, and stops once the person answers", async () => {
        expect.assertions(4);

        vi.useFakeTimers();

        const { answer, server } = pendingElicitation();
        const sendNotification = progressSender();
        const approval = humanApprovalFor(server, { _meta: { progressToken: "tok" }, sendNotification }, true)?.("the message");

        await vi.advanceTimersByTimeAsync(KEEP_ALIVE_MS * 3);

        expect(sendNotification.mock.calls.map(([notification]) => notification.params.progress)).toEqual([1, 2, 3]);
        expect(sendNotification.mock.calls[0]?.[0]).toMatchObject({ method: "notifications/progress", params: { progressToken: "tok" } });

        answer("accept");

        await expect(approval).resolves.toBe("accept");

        await vi.advanceTimersByTimeAsync(KEEP_ALIVE_MS * 3);

        expect(sendNotification).toHaveBeenCalledTimes(3);
    });

    it("stops when the prompt fails as well", async () => {
        expect.assertions(2);

        vi.useFakeTimers();

        const sendNotification = progressSender();
        const server: ElicitingServer = {
            elicitInput: async () => {
                throw new Error("client gone");
            },
            getClientCapabilities: () => {
                return { elicitation: { form: {} } };
            },
        };

        await expect(humanApprovalFor(server, { _meta: { progressToken: 1 }, sendNotification }, true)?.("m")).rejects.toThrow("client gone");

        await vi.advanceTimersByTimeAsync(KEEP_ALIVE_MS * 3);

        expect(sendNotification).not.toHaveBeenCalled();
    });

    it("sends nothing when the caller asked for no progress", async () => {
        expect.assertions(2);

        vi.useFakeTimers();

        const { answer, server } = pendingElicitation();
        const sendNotification = progressSender();
        const approval = humanApprovalFor(server, { sendNotification }, true)?.("m");

        await vi.advanceTimersByTimeAsync(KEEP_ALIVE_MS * 3);
        answer("decline");

        await expect(approval).resolves.toBe("decline");
        expect(sendNotification).not.toHaveBeenCalled();
    });

    it("does not let a failing notification break the prompt", async () => {
        expect.assertions(2);

        vi.useFakeTimers();

        const { answer, server } = pendingElicitation();
        const sendNotification = vi.fn<NonNullable<CallExtra["sendNotification"]>>(async () => {
            throw new Error("transport closed");
        });
        const approval = humanApprovalFor(server, { _meta: { progressToken: "t" }, sendNotification }, true)?.("m");

        await vi.advanceTimersByTimeAsync(KEEP_ALIVE_MS);
        answer("accept");

        await expect(approval).resolves.toBe("accept");
        expect(sendNotification).toHaveBeenCalledTimes(1);
    });
});
