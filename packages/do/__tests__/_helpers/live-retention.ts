import { LunoraError } from "@lunora/errors";
import { encodeWire } from "@lunora/wire";
import { vi } from "vitest";

import type { ResolvedLiveRetention } from "../../../../shared/live-stream";
import type { ShardDOState } from "../../src/shard-do";
import { ShardDO } from "../../src/shard-do";
import { LIVE_ENV, signedControl } from "./live-signing";
import createSqliteExec from "./node-sqlite";
import type { SseBlock } from "./sse-reader";
import { SseReader } from "./sse-reader";

/**
 * Fixtures for the retained-live-topic suites (`shard-do.live-retention*.test.ts`): shards that declare a retained `feed` and
 * `big` topic and a `plain` one, a connect/subscribe/publish vocabulary over them, and a SQLite database per test.
 */

/** The streams a generated shard would hold: `s` and `other` both retain `feed`; neither retains `plain`. */
const declaration = (retention: ResolvedLiveRetention) => {
    return {
        retention: (topic: string): ResolvedLiveRetention | undefined => (topic === "feed" || topic === "big" ? retention : undefined),
        validatePublish: (topic: string, payload: unknown): unknown => {
            if (topic !== "feed" && topic !== "big" && topic !== "plain") {
                throw new LunoraError("BAD_REQUEST", `refused ${topic}`, { status: 400 });
            }

            return payload;
        },
    };
};

let database: ReturnType<typeof createSqliteExec>;

/** The topics `declaration` retains: what a worker holding the same declaration would send as the subscribe's `retention`. */
const RETAINED_TOPICS: ReadonlySet<string> = new Set(["big", "feed"]);

export const T0 = 1_700_000_000_000;

export type Block = SseBlock<{ data?: unknown; follow?: number; latest?: number; seq?: number; topic?: string }>;

/**
 * The SSE reader of the retention suites: it skips comments and treats the end of the stream as an error, so a test that expects
 * a frame never silently reads past a closed connection.
 */
export class RetentionSseReader extends SseReader<Block["data"]> {
    public override async next(): Promise<Block> {
        for (;;) {
            // eslint-disable-next-line no-await-in-loop -- sequential read off one stream
            const block = await super.next();

            if (block.event === "eof") {
                throw new Error("live stream ended");
            }

            if (block.event !== "comment") {
                return block as Block;
            }
        }
    }

    /** The next `count` blocks. */
    public async take(count: number): Promise<Block[]> {
        const blocks: Block[] = [];

        for (let index = 0; index < count; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- sequential read off one stream
            blocks.push(await this.next());
        }

        return blocks;
    }
}

/** A hibernated socket for the WebSocket grant path: it holds an attachment and nothing else. */
export class GrantSocket {
    public attachment: unknown = { connectionId: "ws-a", subs: {}, userId: "user-a" };

    // eslint-disable-next-line class-methods-use-this -- stub socket: the grant path never closes it
    public close(): void {}

    public deserializeAttachment(): unknown {
        return this.attachment;
    }

    // eslint-disable-next-line class-methods-use-this -- stub socket: a control call sends it nothing
    public send(): void {}

    public serializeAttachment(value: unknown): void {
        this.attachment = value;
    }
}

export const KEEP: ResolvedLiveRetention = { maxAgeMs: 60 * 60_000, maxMessages: 3 };

export class RetainingShard extends ShardDO {
    public retention: ResolvedLiveRetention = KEEP;

    // eslint-disable-next-line class-methods-use-this -- abstract stub; the live path never dispatches an RPC
    public override handleRpc(): Promise<unknown> {
        return Promise.resolve({});
    }

    protected override liveStreams(): Readonly<Record<string, ReturnType<typeof declaration>>> {
        return { other: declaration(this.retention), s: declaration(this.retention) };
    }
}

/** A shard that holds no stream until a publish asks for it, as the generated lazy shard does. */
export class LazyRetainingShard extends RetainingShard {
    public loads = 0;

    private loaded = false;

    protected override loadLiveStream(): Promise<void> | undefined {
        if (this.loaded) {
            return undefined;
        }

        this.loads += 1;

        this.loaded = true;

        return Promise.resolve();
    }

    protected override liveStreams(): Readonly<Record<string, ReturnType<typeof declaration>>> {
        return this.loaded ? super.liveStreams() : {};
    }
}

/**
 * A shard whose stream load is held until the test opens its gate, so the test fixes the order in which a publish reaches its
 * synchronous block relative to a subscribe. Once `openAll` is set a load resolves at once.
 */
export class GatedRetainingShard extends RetainingShard {
    public readonly gates: (() => void)[] = [];

    public openAll = false;

    private readonly waiters: { count: number; resolve: () => void }[] = [];

    /** Resolves once `count` loads are waiting on their gates. */
    public reached(count: number): Promise<void> {
        if (this.gates.length >= count) {
            return Promise.resolve();
        }

        return new Promise<void>((resolve) => {
            this.waiters.push({ count, resolve });
        });
    }

    protected override loadLiveStream(): Promise<void> | undefined {
        if (this.openAll) {
            return undefined;
        }

        return new Promise<void>((resolve) => {
            this.gates.push(resolve);

            for (const waiter of this.waiters.filter(({ count }) => this.gates.length >= count)) {
                waiter.resolve();
            }
        });
    }
}

/** The SQLite database of the running test: a fresh one per test, opened by `setUpRetention`. */
export const sqlDatabase = (): ReturnType<typeof createSqliteExec> => database;

/** What each test of a retention suite starts with: a database, and `Date` frozen at `T0`. Call it from a `beforeEach`. */
export const setUpRetention = (): void => {
    database = createSqliteExec();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(T0);
};

/** Undo `setUpRetention`. Call it from an `afterEach`. */
export const tearDownRetention = (): void => {
    vi.useRealTimers();
    database.close();
};

export const makeShard = <Shard extends RetainingShard>(Type: new (state: ShardDOState, env: unknown) => Shard): Shard => {
    const state = { acceptWebSocket() {}, getWebSockets: () => [], storage: { sql: database.sql } } as unknown as ShardDOState;

    return new Type(state, LIVE_ENV);
};

export const connect = async (shard: ShardDO, userId?: string): Promise<{ connectionId: string; reader: RetentionSseReader }> => {
    const response = await shard.fetch(
        new Request("https://x/_lunora/live/connect", { headers: userId === undefined ? {} : { "x-lunora-userid": userId }, method: "GET" }),
    );
    const connectionId = response.headers.get("x-lunora-live-connection");

    if (connectionId === null) {
        throw new Error("no connection id header");
    }

    return { connectionId, reader: new RetentionSseReader(response) };
};

/**
 * A subscribe as the worker sends it: the topic's retention comes from the declaration (`null` for a topic that keeps nothing).
 * A test that needs another value, or none, names `retention` itself; `undefined` leaves the field off the wire.
 */
export const subscribe = async (
    shard: ShardDO,
    connectionId: string,
    body: { follow?: unknown; retention?: unknown; since?: number; stream?: string; subscriptionId?: string; topic?: string } = {},
    userId?: string,
): Promise<Response> =>
    shard.fetch(
        new Request(
            "https://x/_lunora/live/control",
            await signedControl(
                {
                    action: "subscribe",
                    connectionId,

                    retention: RETAINED_TOPICS.has(body.topic ?? "feed") ? ((shard as RetainingShard).retention ?? KEEP) : null,
                    stream: "s",
                    subscriptionId: "sub-1",
                    topic: "feed",
                    ...body,
                },
                userId === undefined ? {} : { "x-lunora-userid": userId },
            ),
        ),
    );

export const publish = (shard: ShardDO, text: string, topic = "feed", stream = "s"): Promise<Response> =>
    shard.fetch(new Request("https://x/_lunora/live/publish", { body: JSON.stringify({ data: encodeWire({ text }), stream, topic }), method: "POST" }));

/** Publish `texts` one after another, a millisecond apart, returning each message's position. */
export const publishAll = async (shard: ShardDO, texts: string[], topic = "feed", stream = "s"): Promise<number[]> => {
    const positions: number[] = [];

    for (const text of texts) {
        vi.setSystemTime(Date.now() + 1);
        // eslint-disable-next-line no-await-in-loop -- each publish must land before the next to fix the order
        await publish(shard, text, topic, stream);
        positions.push(Date.now());
    }

    return positions;
};

export const textOf = (block: Block): unknown => (block.data.data as { text?: string } | undefined)?.text;

export const textsOf = (blocks: Block[]): unknown[] => blocks.map((block) => textOf(block));

export const eventsOf = (blocks: Block[]): string[] => blocks.map((block) => block.event);

export const statusOf = (response: Promise<Response>): Promise<number> => response.then(({ status }) => status);

/** Everything on the stream up to, and not including, the first message that says `marker`. */
export const readUntil = async (reader: RetentionSseReader, marker: string): Promise<Block[]> => {
    const seen: Block[] = [];
    let block = await reader.next();

    while (textOf(block) !== marker) {
        seen.push(block);
        // eslint-disable-next-line no-await-in-loop -- sequential read off one stream
        block = await reader.next();
    }

    return seen;
};
