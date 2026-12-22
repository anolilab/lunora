import type { FunctionReference } from "@lunora/client";
import { LunoraClient } from "@lunora/client";
import { beforeAll, describe, test } from "vitest";
import { createRenderer, defineComponent, h, nextTick } from "vue";

import { LUNORA_INJECTION_KEY } from "../src/lunora-provider";
import { useQuery } from "../src/use-query";

/**
 * A full `data` frame for a 1000-row live query (a resnapshot, a reconnect without resume, an aggregate that
 * re-sends its result), from the socket to a committed Vue render of a keyed list of `Row` components. The client
 * keeps the identity of every row a snapshot did not change, so Vue skips their `Row`s, and an identical
 * snapshot does not notify at all. Without that every row of every snapshot is a new object and all 1000 `Row`s
 * render again on each frame, several times the cost of the frame itself.
 *
 * - **2 rows changed** — consecutive frames differ in two of the 1000 rows.
 * - **identical re-sent snapshot** — nothing changed; nothing should render.
 *
 * The renderer has no DOM: it exists so component updates run for real.
 */

const ROWS = 1000;
const FRAMES = 64;

interface Node {
    children: Node[];
    parent?: Node;
    text?: string;
}

const { createApp } = createRenderer<Node, Node>({
    createComment: () => {
        return { children: [] };
    },
    createElement: () => {
        return { children: [] };
    },
    createText: (text) => {
        return { children: [], text };
    },
    insert: (child, parent, anchor) => {
        const index = anchor ? parent.children.indexOf(anchor) : -1;

        // eslint-disable-next-line no-param-reassign -- the renderer's node tree is mutable by contract
        child.parent = parent;

        if (index === -1) {
            parent.children.push(child);
        } else {
            parent.children.splice(index, 0, child);
        }
    },
    nextSibling: (node) => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    parentNode: (node) => node.parent ?? null,
    patchProp: () => undefined,
    remove: (child) => {
        child.parent?.children.splice(child.parent.children.indexOf(child), 1);
    },
    setElementText: (node, text) => {
        // eslint-disable-next-line no-param-reassign -- the renderer's node tree is mutable by contract
        node.text = text;
    },
    setText: (node, text) => {
        // eslint-disable-next-line no-param-reassign -- the renderer's node tree is mutable by contract
        node.text = text;
    },
});

/** A server socket the bench drives: `receive` hands the client a pre-serialised frame, skipping a `JSON.stringify` per call. */
class BenchSocket {
    public static readonly opened: BenchSocket[] = [];

    public readyState = 0;

    public readonly sent: { id?: string; type?: string }[] = [];

    private readonly listeners = new Map<string, ((event?: unknown) => void)[]>();

    public constructor() {
        BenchSocket.opened.push(this);
    }

    public addEventListener(type: string, listener: (event?: unknown) => void): void {
        this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
    }

    public close(): void {
        this.readyState = 3;
    }

    public open(): void {
        this.readyState = 1;
        this.dispatch("open");
    }

    public receive(raw: string): void {
        this.dispatch("message", { data: raw });
    }

    public removeEventListener(type: string): void {
        this.listeners.delete(type);
    }

    public send(raw: string): void {
        this.sent.push(JSON.parse(raw) as { id?: string; type?: string });
    }

    private dispatch(type: string, event?: unknown): void {
        for (const listener of this.listeners.get(type) ?? []) {
            listener(event);
        }
    }
}

const row = (index: number, version = 0): Record<string, unknown> => {
    return { _creationTime: index, _id: `row_${index.toString().padStart(6, "0")}`, done: index % 2 === 0, text: `todo ${index.toString()}`, version };
};

const baseRows = Array.from({ length: ROWS }, (_v, index) => row(index));
const listReference = { __lunoraRef: "todos:list" } as unknown as FunctionReference;

const Row = defineComponent({
    props: { row: { required: true, type: Object } },
    setup: (properties) => () => {
        const entry = properties.row as Record<string, unknown>;

        return h("li", { class: entry["done"] === true ? "todo done" : "todo" }, String(entry["text"]));
    },
});

/** Mount a list on its own client and socket; returns a function that delivers a raw frame and waits for the render. */
const mountList = async (): Promise<{ frame: (rows: ReadonlyArray<Record<string, unknown>>) => string; receive: (raw: string) => Promise<void> }> => {
    const client = new LunoraClient({
        fetch: async () => Response.json({ result: [] }),
        heartbeatIntervalMs: 0,
        url: "https://app.example",
        WebSocket: BenchSocket as unknown as typeof WebSocket,
    });
    const app = createApp(
        defineComponent({
            setup() {
                const data = useQuery(listReference, {});

                return () =>
                    h(
                        "ul",
                        ((data.value ?? []) as Record<string, unknown>[]).map((entry) => h(Row, { key: String(entry["_id"]), row: entry })),
                    );
            },
        }),
    );

    app.provide(LUNORA_INJECTION_KEY, client);
    app.mount({ children: [] });

    const socket = BenchSocket.opened.at(-1)!;

    socket.open();

    const { id } = socket.sent.find((sent) => sent.type === "subscribe") as { id: string };
    // Same cursor each time: a re-sent snapshot at the current position is applied, not dropped as stale.
    const frame = (rows: ReadonlyArray<Record<string, unknown>>): string => JSON.stringify({ cursor: 1, data: rows, epoch: "e", id, type: "data" });
    const receive = async (raw: string): Promise<void> => {
        socket.receive(raw);
        await nextTick();
    };

    await receive(JSON.stringify({ id, type: "ack" }));
    await receive(frame(baseRows));

    return { frame, receive };
};

let changing: Awaited<ReturnType<typeof mountList>>;
let steady: Awaited<ReturnType<typeof mountList>>;
let frames: string[] = [];
let identical = "";

beforeAll(async () => {
    // `useQuery` only subscribes in a browser-like environment.
    Object.defineProperty(globalThis, "window", { configurable: true, value: globalThis });

    changing = await mountList();
    steady = await mountList();
    // Frame n changes row n (and so restores row n - 1): two rows differ between consecutive frames.
    frames = Array.from({ length: FRAMES }, (_v, frame) => changing.frame(baseRows.map((entry, index) => (index === frame ? row(index, frame + 1) : entry))));
    identical = steady.frame(baseRows);
});

let next = 0;

describe("full data frame → Vue keyed list (1,000 rows)", () => {
    test("2 rows changed", async ({ bench }) => {
        await bench("2 rows changed", async () => {
            await changing.receive(frames[next % FRAMES] as string);
            next += 1;
        }).run();
    });

    test("identical re-sent snapshot", async ({ bench }) => {
        await bench("identical re-sent snapshot", async () => {
            await steady.receive(identical);
        }).run();
    });
});
