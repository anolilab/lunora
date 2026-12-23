import type { TestSyncDO } from "./test-worker";

interface OpenSocket<Frame> {
    frames: Frame[];
    /** Resolves with the frames that match, once there are `count` of them. */
    until: (match: (frame: Frame) => boolean, count: number) => Promise<Frame[]>;
    ws: WebSocket;
}

/** Open a socket on a sync shard, as `userId` when given, and let a test wait for a frame rather than for time to pass. */
const openSocket = async <Frame>(target: DurableObjectStub<TestSyncDO>, userId?: string): Promise<OpenSocket<Frame>> => {
    const upgrade = await target.fetch("https://relay.internal/_ws", {
        headers: { Upgrade: "websocket", "x-lunora-shard-binding": "SYNC", ...(userId === undefined ? {} : { "x-lunora-userid": userId }) },
    });
    const ws = upgrade.webSocket;

    if (!ws) {
        throw new Error(`expected ws upgrade, got ${String(upgrade.status)}`);
    }

    const frames: Frame[] = [];
    const waiters = new Set<() => void>();

    ws.addEventListener("message", (event) => {
        if (typeof event.data !== "string" || !event.data.startsWith("{")) {
            return;
        }

        frames.push(JSON.parse(event.data) as Frame);

        for (const waiter of waiters) {
            waiter();
        }
    });
    ws.accept();

    const until: OpenSocket<Frame>["until"] = async (match, count) => {
        const found = (): Frame[] => frames.filter((frame) => match(frame));

        if (found().length < count) {
            await new Promise<void>((resolve) => {
                const check = (): void => {
                    if (found().length >= count) {
                        waiters.delete(check);
                        resolve();
                    }
                };

                waiters.add(check);
            });
        }

        return found();
    };

    return { frames, until, ws };
};

export type { OpenSocket };
export default openSocket;
