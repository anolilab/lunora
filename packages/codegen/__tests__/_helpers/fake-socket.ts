/** The hibernatable-socket double the emitted shard's subscription path talks to. */
export interface FakeSocket {
    attachment: unknown;
    close: () => void;
    deserializeAttachment: () => unknown;
    send: (data: string) => void;
    sent: string[];
    serializeAttachment: (value: unknown) => void;
}

/** The data of the last `{type:"data"}` frame a socket received. */
export const lastData = (ws: FakeSocket): unknown =>
    ws.sent.map((line) => JSON.parse(line) as { data?: unknown; type: string }).findLast((frame) => frame.type === "data")?.data;
