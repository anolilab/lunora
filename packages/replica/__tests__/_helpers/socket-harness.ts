import type { FunctionReference } from "@lunora/client";

/** A scriptable WebSocket double: the test decides when it opens, what it receives and when it drops. */
export interface HarnessSocket {
    close: () => void;
    /** Parsed control frames sent on this socket, minus `connect` and keepalive pings. */
    frames: () => { id?: string; type: string }[];
    open: () => void;
    readyState: number;
    receive: (payload: unknown) => void;
    sent: string[];
    triggerClose: (event?: { code?: number; reason?: string }) => void;
    url: string;
}

export const fnRef = (reference: string): FunctionReference => {
    return { __lunoraRef: reference };
};

export const jsonResponse = (body: unknown, init: ResponseInit = {}): Response =>
    Response.json(body, { headers: { "content-type": "application/json" }, status: 200, ...init });

export const createSocketHarness = (): { sockets: HarnessSocket[]; WebSocket: typeof WebSocket } => {
    const sockets: HarnessSocket[] = [];

    class WS {
        public readyState = 0;

        public sent: string[] = [];

        public onclose: ((event?: unknown) => void) | null = null;

        public onerror: ((event?: unknown) => void) | null = null;

        public onmessage: ((event: { data: unknown }) => void) | null = null;

        public onopen: ((event?: unknown) => void) | null = null;

        public readonly url: string;

        private readonly listeners = new Map<string, ((event?: unknown) => void)[]>();

        public constructor(url: string) {
            this.url = url;
            sockets.push(this);
        }

        public addEventListener(type: string, listener: (event?: unknown) => void): void {
            const existing = this.listeners.get(type) ?? [];

            existing.push(listener);
            this.listeners.set(type, existing);
        }

        public removeEventListener(type: string): void {
            this.listeners.delete(type);
        }

        public close(): void {
            this.readyState = 3;
        }

        public frames(): { id?: string; type: string }[] {
            return this.sent
                .filter((frame) => frame !== "lunora-ping")
                .map((frame) => JSON.parse(frame) as { id?: string; type: string })
                .filter((frame) => frame.type !== "connect");
        }

        public open(): void {
            this.readyState = 1;
            this.onopen?.();
            this.dispatch("open");
        }

        public receive(payload: unknown): void {
            const data = typeof payload === "string" ? payload : JSON.stringify(payload);

            this.onmessage?.({ data });
            this.dispatch("message", { data });
        }

        public send(data: string): void {
            this.sent.push(data);
        }

        public triggerClose(event?: { code?: number; reason?: string }): void {
            this.readyState = 3;
            this.onclose?.(event);
            this.dispatch("close", event);
        }

        private dispatch(type: string, event?: unknown): void {
            for (const listener of this.listeners.get(type) ?? []) {
                listener(event);
            }
        }
    }

    return { sockets, WebSocket: WS as unknown as typeof WebSocket };
};
