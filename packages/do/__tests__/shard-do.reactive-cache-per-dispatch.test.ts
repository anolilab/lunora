/**
 * A cache hit skips the dispatch callback, and with it the handler's middleware chain, so a cached query with `.use(rateLimit(...))`
 * would be unmetered. `isCacheableQuery` must refuse such a function; this pins what the base class does with each answer.
 */
import { describe, expect, it, vi } from "vitest";

import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";

const createFakeState = (): ShardDOState => {
    return {
        acceptWebSocket() {},
        getWebSockets: () => [],
        storage: { sql: { exec: vi.fn<(query: string) => unknown>() } },
    };
};

/**
 * Stands in for what the emitter produces for a procedure built as
 * `query.use(rateLimit(limiter, "feed")).query(...)`: the limiter is consumed by
 * the middleware chain, which `registered.handler` runs before the user handler
 * — all of it inside `handleRpc`, i.e. inside the cache callback.
 *
 * `cacheable` mirrors the emitted `isCacheableQuery`: the paths it admits are
 * memoized, the paths it refuses dispatch every time.
 */
class MeteredShard extends ShardDO {
    /** Units the limiter has been charged, per function path. */
    public charged = new Map<string, number>();

    private readonly cacheable: (functionPath: string) => boolean;

    public constructor(state: ShardDOState, cacheable: (functionPath: string) => boolean) {
        super(state, {}, { reactiveCache: {} });
        this.cacheable = cacheable;
    }

    public override handleRpc(functionPath: string): Promise<unknown> {
        // `.use(rateLimit(...))` — runs as part of the handler, so it runs only
        // when the handler runs.
        this.charged.set(functionPath, (this.charged.get(functionPath) ?? 0) + 1);

        return Promise.resolve({ ok: true });
    }

    protected override isCacheableQuery(functionPath: string): boolean {
        return this.cacheable(functionPath);
    }
}

/** A lazy procedure whose builder reveals that its middleware is per-dispatch only after loading. */
class LazyMeteredShard extends ShardDO {
    public charged = 0;
    private prepared = false;

    public constructor(state: ShardDOState) {
        super(state, {}, { reactiveCache: {} });
    }

    public override handleRpc(): Promise<unknown> {
        this.charged += 1;

        return Promise.resolve({ ok: true });
    }

    protected override async prepareFunction(): Promise<void> {
        await Promise.resolve();
        this.prepared = true;
    }

    protected override isCacheableQuery(): boolean {
        return !this.prepared;
    }
}

const rpc = async (shard: ShardDO, functionPath: string): Promise<void> => {
    await shard.fetch(
        new Request("https://shard.internal/rpc", {
            body: JSON.stringify({ args: {}, functionPath }),
            headers: { "content-type": "application/json" },
            method: "POST",
        }),
    );
};

describe("reactive cache + per-dispatch middleware", () => {
    it("consumes no limiter budget on a hit when the path is admitted to the cache", async () => {
        expect.hasAssertions();

        // Admitted to the cache, the second and third dispatches are answered
        // from the memo and the limiter never sees them.
        const shard = new MeteredShard(createFakeState(), () => true);

        await rpc(shard, "posts:feed");
        await rpc(shard, "posts:feed");
        await rpc(shard, "posts:feed");

        expect(shard.charged.get("posts:feed")).toBe(1);
    });

    it("charges the limiter on every dispatch of a path the cache refuses", async () => {
        expect.hasAssertions();

        const shard = new MeteredShard(createFakeState(), () => false);

        await rpc(shard, "posts:feed");
        await rpc(shard, "posts:feed");
        await rpc(shard, "posts:feed");

        expect(shard.charged.get("posts:feed")).toBe(3);
    });

    it("prepares a lazy function before deciding whether the reactive cache can skip its middleware", async () => {
        expect.hasAssertions();

        const shard = new LazyMeteredShard(createFakeState());

        await rpc(shard, "posts:feed");
        await rpc(shard, "posts:feed");
        await rpc(shard, "posts:feed");

        expect(shard.charged).toBe(3);
    });
});
