/**
 * The frame-replay golden (`protocol/fixtures/frame-replay.json`): each case is a run of steps
 * (subscribe, unsubscribe, a server frame, a reconnect) driven through the client, and the
 * observable result — what each subscriber was told, in order, and which subscription frames
 * went out — is compared with the case's `expect`. The same file drives every `sdks/*` port, so
 * this is the reference's half of a differential run: a port that disagrees with what is
 * asserted here disagrees with the reference.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { encodeWire } from "@lunora/wire";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LunoraClient } from "../src/lunora-client";

type Frame = Record<string, unknown>;

interface GeneratedOps {
    from: number;
    op: "delete" | "insert" | "update";
    step?: number;
    text?: string;
    to: number;
}

interface GeneratedPoke {
    checkpoint?: number;
    epoch?: string;
    ops: GeneratedOps[];
    pokeId: string;
    reset?: boolean;
    shapeId: string;
}

type Step =
    | { elapse: number }
    | { frame: unknown }
    | { generatedPoke: GeneratedPoke }
    | { reconnect: true }
    | { subscribe: { args: Record<string, unknown>; functionPath: string } }
    | { subscribeShape: { args: Record<string, unknown>; name: string } }
    | { unsubscribe: string }
    | { unsubscribeShape: string };

interface ReplayCase {
    compareRowsBy?: "_id";
    expect: { events: unknown[]; sent: Frame[] };
    name: string;
    steps: Step[];
}

interface ReplayFixture {
    cases: ReplayCase[];
    subscriptionFrameTypes: string[];
}

const fixture = JSON.parse(readFileSync(fileURLToPath(new URL("../../../protocol/fixtures/frame-replay.json", import.meta.url)), "utf8")) as ReplayFixture;

interface MockSocket {
    close: () => void;
    open: () => void;
    readyState: number;
    receive: (payload: unknown) => void;
    sent: string[];
}

const createMockWebSocket = (sockets: MockSocket[]): typeof WebSocket => {
    class WS {
        public readyState = 0;

        public sent: string[] = [];

        private readonly listeners = new Map<string, ((event?: unknown) => void)[]>();

        public constructor() {
            sockets.push(this);
        }

        public addEventListener(type: string, listener: (event?: unknown) => void): void {
            this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
        }

        public open(): void {
            this.readyState = 1;
            this.dispatch("open");
        }

        public receive(payload: unknown): void {
            this.dispatch("message", { data: JSON.stringify(payload) });
        }

        public send(data: string): void {
            this.sent.push(data);
        }

        public close(): void {
            this.readyState = 3;
            this.dispatch("close");
        }

        private dispatch(type: string, event?: unknown): void {
            for (const listener of this.listeners.get(type) ?? []) {
                listener(event);
            }
        }
    }

    return WS as unknown as typeof WebSocket;
};

/** The three frames a `generatedPoke` step stands for; every port expands it the same way. */
const expandGeneratedPoke = (poke: GeneratedPoke): Frame[] => {
    const rowsPatch: Frame[] = [];

    for (const ops of poke.ops) {
        for (let index = ops.from; index <= ops.to; index += ops.step ?? 1) {
            const key = `m${String(index)}`;

            rowsPatch.push(
                ops.op === "delete"
                    ? { key, op: "delete", table: "messages" }
                    : { key, op: ops.op, table: "messages", value: { _id: key, n: index, ...(ops.text !== undefined && { text: ops.text }) } },
            );
        }
    }

    return [
        { pokeId: poke.pokeId, type: "pokeStart", ...(poke.epoch !== undefined && { epoch: poke.epoch }) },
        { pokeId: poke.pokeId, rowsPatch, shapeId: poke.shapeId, type: "pokePart", ...(poke.reset === true && { reset: true }) },
        {
            pokeId: poke.pokeId,
            type: "pokeEnd",
            ...(poke.checkpoint !== undefined && { checkpoint: poke.checkpoint }),
            ...(poke.epoch !== undefined && { epoch: poke.epoch }),
        },
    ];
};

const replay = (testCase: ReplayCase): { events: unknown[]; sent: Frame[] } => {
    const sockets: MockSocket[] = [];
    const client = new LunoraClient({
        clientId: "client-test",
        fetch: vi.fn<typeof fetch>(async () => Response.json({ result: null })),
        url: "https://app.example",
        WebSocket: createMockWebSocket(sockets),
    });
    const events: unknown[] = [];
    const handles = new Map<string, () => void>();

    const socket = (): MockSocket => {
        const last = sockets.at(-1);

        if (last === undefined) {
            throw new Error("no socket");
        }

        if (last.readyState === 0) {
            last.open();
        }

        return last;
    };

    const sentFrames = (): Frame[] =>
        sockets
            .flatMap((each) => each.sent)
            .filter((raw) => raw.startsWith("{"))
            .map((raw) => JSON.parse(raw) as Frame)
            .filter((frame) => fixture.subscriptionFrameTypes.includes(frame["type"] as string));

    /** The id the client minted is the one on the subscription frame it just sent. */
    const lastSentId = (type: string): string => {
        const id = sentFrames().findLast((frame) => frame["type"] === type)?.["id"];

        if (typeof id !== "string") {
            throw new TypeError(`no ${type} frame was sent`);
        }

        return id;
    };

    const rowsOf = (rows: Record<string, unknown>[]): unknown => (testCase.compareRowsBy === "_id" ? rows.map((row) => row["_id"]) : encodeWire(rows));

    const subscribe = (step: { subscribe: { args: Record<string, unknown>; functionPath: string } }): void => {
        const holder = { id: "" };
        const unsubscribe = client.subscribe(
            { __lunoraRef: step.subscribe.functionPath },
            step.subscribe.args,
            (value: unknown) => events.push({ id: holder.id, value: encodeWire(value) }),
            { onError: (error) => events.push({ error: error.code, id: holder.id }) },
        );

        socket();
        holder.id = lastSentId("subscribe");
        handles.set(holder.id, unsubscribe);
    };

    const subscribeShape = (step: { subscribeShape: { args: Record<string, unknown>; name: string } }): void => {
        const holder = { id: "" };
        const unsubscribe = client.subscribeShape(step.subscribeShape, (rows) => events.push({ id: holder.id, rows: rowsOf(rows) }), {
            onError: (error) => events.push({ error: error.code, id: holder.id }),
        });

        socket();
        holder.id = lastSentId("shape_subscribe");
        handles.set(holder.id, unsubscribe);
    };

    const reconnect = (): void => {
        const count = sockets.length;

        socket().close();

        // The reconnect is armed on a jittered backoff timer: run timers until it opens the next socket.
        for (let guard = 0; sockets.length === count && guard < 100; guard += 1) {
            vi.advanceTimersToNextTimer();
        }

        socket();
    };

    for (const step of testCase.steps) {
        if ("subscribe" in step) {
            subscribe(step);
        } else if ("subscribeShape" in step) {
            subscribeShape(step);
        } else if ("unsubscribe" in step) {
            handles.get(step.unsubscribe)?.();
        } else if ("unsubscribeShape" in step) {
            handles.get(step.unsubscribeShape)?.();
        } else if ("frame" in step) {
            socket().receive(step.frame);
        } else if ("elapse" in step) {
            vi.advanceTimersByTime(step.elapse);
        } else if ("generatedPoke" in step) {
            for (const frame of expandGeneratedPoke(step.generatedPoke)) {
                socket().receive(frame);
            }
        } else {
            reconnect();
        }
    }

    client.close();

    return { events, sent: sentFrames() };
};

describe("frame-replay fixture", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("carries cases", () => {
        expect.hasAssertions();
        expect(fixture.cases.length).toBeGreaterThan(0);
    });

    it.each(fixture.cases.map((testCase) => [testCase.name, testCase] as const))("%s", (_name, testCase) => {
        expect.hasAssertions();
        expect(replay(testCase)).toStrictEqual(testCase.expect);
    });
});
