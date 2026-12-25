import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SqlExec } from "../src/ctx-db";
import type { RelayHost } from "../src/relay-hub";
import { createRelayLink, OwnerRelay, RelayMember } from "../src/relay-hub";
import { deriveShapeCheckpointKey, shapeCheckpointScope, verifyCheckpointFor } from "../src/shape-checkpoint";
import type { ShardSocketLike, SocketAttachment, SubscriptionIdentity } from "../src/types";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * Two ways a relayed shape subscriber goes silently stale on rows it will never
 * be told about again. Both are invisible from the client (its socket stays
 * open, its subscription stays registered, it simply stops hearing) and both are
 * invisible from the owner (a best-effort POST and an eviction each leave no
 * trace), so they are pinned here rather than left to the workerd e2e.
 *
 * The tier is driven through its real `/_lunora/relay` control channel and a
 * `RelayHost` double, the same way the engine conformance suite drives it — a
 * hand-built `OwnerRelay` would not exercise the seed→register→multicast wiring
 * that is where both defects actually live.
 */
const OWNER_KEY = "room-1";
/** Identity-blind, so the RLS-uniform gate admits it to the cohort multicast. */
const OPEN_SHAPE = { args: {}, name: "lobby-messages" };
/** Reads a claim, so the gate refuses the cohort and the owner registers a per-socket proxy instead. */
const SCOPED_SHAPE = { args: {}, name: "my-orders" };

/** An answer body the owner may cancel: `cancelled` flips and `settled` resolves at that moment, so a test awaits the cancel itself. */
const trackedBody = (): { cancel: () => void; cancelled: boolean; settled: Promise<void> } => {
    let markSettled: () => void = () => undefined;
    const settled = new Promise<void>((resolve) => {
        markSettled = resolve;
    });
    const body = {
        cancel: (): void => {
            body.cancelled = true;
            markSettled();
        },
        cancelled: false,
        settled,
    };

    return body;
};

/** A relay whose control-channel POSTs are recorded, and optionally made to fail the way an unreachable sibling DO does. */
interface RelayDouble {
    /** When set, every answer carries a body stream, and this records whether the owner cancelled it. */
    body?: ReturnType<typeof trackedBody>;
    /** `true` once this relay should start rejecting (the transient cross-DO failure `requestRelayMessage` swallows). */
    down: boolean;
    /** The status this relay answers a forwarded whisper, live frame or shape poke with; `410` when it holds no sockets. Defaults to `204`. */
    frameStatus?: number;
    /** When set, every answer waits for this to settle, so a test can answer after the owner's deadline has passed. */
    gate?: Promise<void>;
    /** The status this relay answers a forwarded live control call with; `404` when it holds no socket for it. Defaults to `204`. */
    liveStatus?: number;
    posts: Record<string, unknown>[];
    /** How many grants this relay reports ending for a forwarded live revoke. Defaults to `0`. */
    revoked?: number;
    /** The status this relay answers a forwarded live revoke with. Defaults to `200`. */
    revokeStatus?: number;
    /** `true` to accept a forwarded request and never answer it. */
    stalled?: boolean;
}

/** A relay's answer to a forwarded live revoke: its count, or (with a tracked `body`) a stream the owner may cancel, once its `gate` opens. */
const revokeAnswer = async (relay: RelayDouble): Promise<Response> => {
    await (relay.gate ?? Promise.resolve());

    const status = relay.revokeStatus ?? 200;
    const tracked = relay.body;

    if (tracked === undefined) {
        return Response.json({ revoked: relay.revoked ?? 0 }, { status });
    }

    return new Response(
        new ReadableStream({
            cancel: () => {
                tracked.cancel();
            },
        }),
        { status },
    );
};

const ownerFor = (
    sql: SqlExec,
    relays: Map<number, RelayDouble>,
    /** The op-log cursor the owner computes each seed at — mutable, so a test can move it between two subscribes the way an unrelated write does. */
    seed?: { cursor: number },
    /** Shape name → table this build resolves it to. Unlisted shapes read `messages`; a test passes a different map to model a deploy that re-points one. */
    tables: Record<string, string> = {},
    /** The host's env, read on each call, so a test can lower `LUNORA_MAX_RELAYS` between two frames the way a deploy does. */
    env: Record<string, string> = {},
    /** The key the owner signs shape checkpoints with; absent models a deployment with none. */
    signingKey?: Uint8Array,
    /** The host's shape diff; `undefined` models a range whose changed keys the log cannot attribute to a subscriber. */
    diff: () => unknown[] | undefined = () => [{ key: "r1", op: "upsert", table: "messages", value: {} }],
    /** Tables this build's codegen lists a read policy for, so the relay-uniform gate refuses their shapes. */
    policyTables: string[] = [],
): {
    owner: NonNullable<ReturnType<typeof createRelayLink>>;
    resolvedUnder: (undefined | SubscriptionIdentity)[];
} => {
    const seedCursor = seed ?? { cursor: 5 };
    const resolvedUnder: (undefined | SubscriptionIdentity)[] = [];

    const stubFor = (name: string) => {
        // `room-1::relay::N` → N; the owner addresses its relays by name.
        const index = Number(name.slice(name.lastIndexOf("::") + 2));
        const relay = relays.get(index);

        return {
            fetch: (_url: string, init?: { body?: string }) => {
                if (relay === undefined || relay.down) {
                    return Promise.reject(new Error("sibling unreachable"));
                }

                const message = JSON.parse(init?.body ?? "{}") as Record<string, unknown>;

                relay.posts.push(message);

                // A stalled relay accepts the request and never answers, as an unresponsive sibling does.
                if (relay.stalled === true) {
                    return new Promise<Response>(() => {
                        // Never settles: the relay is stalled.
                    });
                }

                if (message["type"] === "relay_live_revoke") {
                    return revokeAnswer(relay);
                }

                const isFrame = message["type"] === "relay_frame" || message["type"] === "relay_live_frame" || message["type"] === "relay_shape_poke";
                let status = 204;

                if (message["type"] === "relay_live_control") {
                    status = relay.liveStatus ?? 204;
                } else if (isFrame) {
                    status = relay.frameStatus ?? 204;
                }

                const { body } = relay;
                const stream =
                    body === undefined
                        ? undefined
                        : new ReadableStream({
                              cancel: () => {
                                  body.cancel();
                              },
                          });

                return (relay.gate ?? Promise.resolve()).then(() => new Response(stream, { status }));
            },
        };
    };

    const host = {
        // Non-empty for every range, so every flush of the shape's table produces a poke.
        buildShapeDiff: diff,
        computeOpLogShapeSeed: () => {
            return { baseCheckpoint: undefined, cursor: seedCursor.cursor, epoch: "e1", rowsPatch: [] };
        },
        currentCdcEpoch: () => "e1",
        deliverWhisperLocal: () => 0,
        dropIfLapsed: () => false,
        doName: () => OWNER_KEY,
        env: () => {
            return { ...env, SHARD: { get: (id: string) => stubFor(id), getByName: (name: string) => stubFor(name), idFromName: (id: string) => id } };
        },
        getWebSockets: () => [],
        maskMetadata: () => {
            return { columns: [] };
        },
        nextPokeId: () => "poke-1",
        readAttachment: () => {
            return {};
        },
        recordShapePokeFanout: () => {},
        resolveShape: (shapeName: string, _args: unknown, identity?: SubscriptionIdentity) => {
            resolvedUnder.push(identity);

            return shapeName === SCOPED_SHAPE.name
                ? { columns: ["id"], effectiveWhere: { org: identity?.identity?.["org"] ?? "anonymous" }, global: false, table: "orders" }
                : { columns: ["id"], effectiveWhere: { room: "lobby" }, global: false, table: tables[shapeName] ?? "messages" };
        },
        rlsMetadata: () => {
            return {
                policies: policyTables.map((table) => {
                    return { on: "read", table };
                }),
            };
        },
        shapeCheckpointKey: () => signingKey,
        shardBinding: () => "SHARD",
        shardJurisdiction: () => undefined,
        sql: () => sql,
    } as unknown as RelayHost;

    const owner = createRelayLink(host);

    if (owner === undefined) {
        throw new Error("expected an owner link for an un-suffixed DO name");
    }

    return { owner, resolvedUnder };
};

/** The owner's seed reply: the memo cursor it hands the relay, plus the frames the subscriber is sent. */
interface SeedReply {
    cursor?: number;
    error?: { code: string; message: string };
    frames?: string[];
}

const subscribe = async (
    owner: NonNullable<ReturnType<typeof createRelayLink>>,
    shape: { args: Record<string, unknown>; name: string },
    relayIndex: number | undefined,
    /** `null` omits it from the frame the way a socket with no recorded connection id does. */
    connectionId: null | string = "c-alice",
): Promise<SeedReply> => {
    const response = await owner.handleControl(
        new Request("https://owner.internal/_lunora/relay", {
            body: JSON.stringify({
                ...shape,
                connectionId: connectionId ?? undefined,
                identity: { org: "acme" },
                relayIndex,
                subId: "s1",
                type: "relay_shape_subscribe",
                userId: "u1",
            }),
            headers: { "content-type": "application/json" },
            method: "POST",
        }),
    );

    return (await response.json()) as SeedReply;
};

/** The `pokeEnd` envelope inside a seed reply's frames — it carries the checkpoint the client records. */
const seedPokeEnd = (reply: SeedReply): Record<string, unknown> => {
    for (const frame of reply.frames ?? []) {
        const parsed = JSON.parse(frame) as Record<string, unknown>;

        if (parsed["type"] === "pokeEnd") {
            return parsed;
        }
    }

    throw new Error("seed reply carried no pokeEnd frame");
};

/** The double for relay `index`, or a hard failure — a missing one means the fixture and the assertion disagree about the topology. */
const relayAt = (relays: Map<number, RelayDouble>, index: number): RelayDouble => {
    const relay = relays.get(index);

    if (relay === undefined) {
        throw new Error(`no relay double at index ${String(index)}`);
    }

    return relay;
};

const pokesIn = (relay: RelayDouble): Record<string, unknown>[] => relay.posts.filter((post) => post["type"] === "relay_shape_poke");

/** A relay member (the `::relay::N` role) over a host double; its frames to the owner go through the host's sibling stub. */
const memberOf = (host: RelayHost): RelayMember => {
    const link = createRelayLink(host);

    if (!(link instanceof RelayMember)) {
        throw new TypeError("expected a relay member for a `::relay::` DO name");
    }

    return link;
};

/** Hand one captured relay frame to a DO's control channel, as the owner or the relay would receive it. */
const deliver = (link: { handleControl: (request: Request) => Promise<Response> }, body: string): Promise<Response> =>
    link.handleControl(
        new Request("https://owner.internal/_lunora/relay", {
            body,
            headers: { "content-type": "application/json" },
            method: "POST",
        }),
    );

describe("relay hub", () => {
    /**
     * One in-memory SQLite per test. The relay tier's whole state — the owner's
     * relay set and shape registry, a relay's cohort memos — is durable, so a
     * database shared across tests would carry a previous test's rows into the
     * next one's admission decisions.
     */
    let database: ReturnType<typeof createSqliteExec>;

    beforeEach(() => {
        database = createSqliteExec();
    });

    afterEach(() => {
        database.close();
    });

    it("resends a change notice a relay missed with the D1 bookmarks of every write it reports", async () => {
        expect.assertions(3);

        const relays = new Map<number, RelayDouble>([[0, { down: true, posts: [] }]]);
        const { owner } = ownerFor(database.sql, relays);
        const relay = relays.get(0) as RelayDouble;

        await deliver(owner, JSON.stringify({ relayIndex: 0, type: "relay_attach" }));
        await owner.onFlush(new Set(["profiles"]), 1, new Map([["profiles", []]]), "bookmark-1");

        expect(owner.owesChanges()).toBe(true);

        relay.down = false;
        await owner.onFlush(new Set(["settings"]), 2, undefined, "bookmark-2");

        // `profiles` goes without its keys now, so every query that reads it re-runs.
        expect(relay.posts).toStrictEqual([
            { bookmarks: ["bookmark-2", "bookmark-1"], changed: ["settings", "profiles"], keys: [], type: "relay_tables_changed" },
        ]);
        expect(owner.owesChanges()).toBe(false);
    });

    describe("owner cohort cursor vs. a multicast leg that never landed", () => {
        it("keeps the cohort frontier where the delivery reached, not where the send was attempted", async () => {
            expect.assertions(3);

            const relays = new Map<number, RelayDouble>([
                [0, { down: false, posts: [] }],
                [1, { down: true, posts: [] }],
            ]);
            const { owner } = ownerFor(database.sql, relays);

            await subscribe(owner, OPEN_SHAPE, 0);
            await subscribe(owner, OPEN_SHAPE, 1, "c-bob");

            await owner.onFlush(new Set(["messages"]), 20);

            // Relay 0 got the delta; relay 1's POST threw, so every socket on it is
            // still memoing the seed cursor. Advancing the shared frontier to 20
            // anyway is what froze them: no later poke's `fromCursor` could ever
            // equal 5 again.
            expect(pokesIn(relayAt(relays, 0))[0]?.["fromCursor"]).toBe(5);
            expect(owner.minShapeCursor()).toBe(5);

            // ...so the next write re-sends the whole range, to everyone.
            relayAt(relays, 1).down = false;
            await owner.onFlush(new Set(["messages"]), 30);

            expect(pokesIn(relayAt(relays, 1))[0]).toMatchObject({ checkpoint: 30, fromCursor: 5 });
        });

        it("drops a relay that answers a shape poke as idle, without rewinding the shape", async () => {
            expect.assertions(2);

            const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);
            const { owner } = ownerFor(database.sql, relays);

            await subscribe(owner, OPEN_SHAPE, 0);

            // The relay's last socket has gone, and only shape traffic reaches it.
            relayAt(relays, 0).frameStatus = 410;
            await owner.onFlush(new Set(["messages"]), 20);
            await owner.onFlush(new Set(["messages"]), 30);

            expect(pokesIn(relayAt(relays, 0))).toHaveLength(1);
            expect(owner.minShapeCursor()).not.toBe(5);
        });

        it("rewinds a per-socket proxy the same way", async () => {
            expect.assertions(2);

            const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);
            const { owner } = ownerFor(database.sql, relays);

            await subscribe(owner, SCOPED_SHAPE, 0);

            relayAt(relays, 0).down = true;
            await owner.onFlush(new Set(["orders"]), 20);

            expect(owner.minShapeCursor()).toBe(5);

            relayAt(relays, 0).down = false;
            await owner.onFlush(new Set(["orders"]), 30);

            expect(pokesIn(relayAt(relays, 0))[0]).toMatchObject({ fromCursor: 5, targetConnectionId: "c-alice" });
        });
    });

    describe("a range the owner cannot diff without naming keys", () => {
        it("multicasts a reseed with no rows instead of a delta; a diffable range still multicasts rows", async () => {
            expect.assertions(4);

            const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);
            const undiffable = { current: false };
            const { owner } = ownerFor(database.sql, relays, undefined, {}, {}, undefined, () =>
                undiffable.current ? undefined : [{ key: "r1", op: "upsert", table: "messages", value: {} }],
            );

            await subscribe(owner, OPEN_SHAPE, 0);
            await owner.onFlush(new Set(["messages"]), 20);

            expect(pokesIn(relayAt(relays, 0))[0]).toMatchObject({ rowsPatch: [{ key: "r1" }] });
            expect(pokesIn(relayAt(relays, 0))[0]?.["reseed"]).toBeUndefined();

            undiffable.current = true;
            await owner.onFlush(new Set(["messages"]), 30);

            expect(pokesIn(relayAt(relays, 0))[1]).toMatchObject({ checkpoint: 30, fromCursor: 20, reseed: true, rowsPatch: [] });
            expect(owner.minShapeCursor()).toBe(30);
        });

        it("targets a per-socket proxy's reseed at its own connection", async () => {
            expect.assertions(1);

            const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);
            const { owner } = ownerFor(database.sql, relays, undefined, {}, {}, undefined, () => undefined);

            await subscribe(owner, SCOPED_SHAPE, 0);
            await owner.onFlush(new Set(["orders"]), 20);

            expect(pokesIn(relayAt(relays, 0))[0]).toMatchObject({ reseed: true, targetConnectionId: "c-alice" });
        });
    });

    describe("signed shape checkpoints", () => {
        it("signs the seed it builds for a relayed socket at the cohort cursor the frame reports, and ships the shape's scope with each poke", async () => {
            expect.assertions(4);

            const key = deriveShapeCheckpointKey("a-shared-secret");
            const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);
            const { owner } = ownerFor(database.sql, relays, undefined, {}, {}, key);
            const reply = await subscribe(owner, OPEN_SHAPE, 0);
            const part = JSON.parse(reply.frames?.find((frame) => (JSON.parse(frame) as Record<string, unknown>)["type"] === "pokePart") ?? "{}") as Record<
                string,
                unknown
            >;
            const scope = shapeCheckpointScope(OPEN_SHAPE.name, OPEN_SHAPE.args, { effectiveWhere: { room: "lobby" }, table: "messages" });

            // The frame's own checkpoint, not the cursor the owner computed the rows at.
            expect(
                verifyCheckpointFor(
                    key,
                    part["checkpointSig"],
                    { identity: { org: "acme" }, userId: "u1" },
                    scope,
                    seedPokeEnd(reply)["checkpoint"] as number,
                    "e1",
                ),
            ).toBe(true);
            // CONTROL pair: not another subscriber's.
            expect(
                verifyCheckpointFor(
                    key,
                    part["checkpointSig"],
                    { identity: { org: "acme" }, userId: "u2" },
                    scope,
                    seedPokeEnd(reply)["checkpoint"] as number,
                    "e1",
                ),
            ).toBe(false);

            await owner.onFlush(new Set(["messages"]), 20);

            expect(pokesIn(relayAt(relays, 0))[0]?.["scope"]).toBe(scope);
            expect(scope).toStrictEqual(expect.any(String));
        });

        it("signs nothing without a key", async () => {
            expect.assertions(1);

            const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);
            const { owner } = ownerFor(database.sql, relays);
            const reply = await subscribe(owner, OPEN_SHAPE, 0);

            expect(reply.frames?.join("")).not.toContain("checkpointSig");
        });
    });

    describe("owner shape registry across an eviction", () => {
        it("still multicasts a cohort shape after the owner is evicted and re-created", async () => {
            expect.assertions(3);

            const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);

            await subscribe(ownerFor(database.sql, relays).owner, OPEN_SHAPE, 0);

            // A brand-new collaborator over the SAME storage: an owner in relay mode
            // holds no sockets of its own, so this is its steady state between
            // writes, not an edge case.
            const { owner: evicted } = ownerFor(database.sql, relays);

            expect(evicted.minShapeCursor()).toBe(5);

            await evicted.onFlush(new Set(["messages"]), 20);

            const pokes = pokesIn(relayAt(relays, 0));

            expect(pokes).toHaveLength(1);
            expect(pokes[0]).toMatchObject({ checkpoint: 20, fromCursor: 5, name: OPEN_SHAPE.name });
        });

        it("restores a per-socket proxy with the identity its diff must be computed under", async () => {
            expect.assertions(3);

            const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);

            await subscribe(ownerFor(database.sql, relays).owner, SCOPED_SHAPE, 0);

            const { owner: evicted, resolvedUnder } = ownerFor(database.sql, relays);

            await evicted.onFlush(new Set(["orders"]), 20);

            const pokes = pokesIn(relayAt(relays, 0));

            expect(pokes).toHaveLength(1);
            expect(pokes[0]?.["targetConnectionId"]).toBe("c-alice");

            // A restored proxy resolved anonymously would be a cross-tenant leak,
            // not merely a missing poke — the identity has to come back with it.
            expect(resolvedUnder.some((identity) => identity?.userId === "u1" && identity.identity?.["org"] === "acme")).toBe(true);
        });

        it("drops the registry rows when the last relay detaches, so nothing pins the retention floor", async () => {
            expect.assertions(2);

            const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);
            const { owner } = ownerFor(database.sql, relays);

            await subscribe(owner, OPEN_SHAPE, 0);
            await owner.handleControl(
                new Request("https://owner.internal/_lunora/relay", {
                    body: JSON.stringify({ relayIndex: 0, type: "relay_detach" }),
                    headers: { "content-type": "application/json" },
                    method: "POST",
                }),
            );

            expect(owner.minShapeCursor()).toBeUndefined();

            // And the rows are gone for the NEXT owner too, not just this instance.
            expect(ownerFor(database.sql, relays).owner.minShapeCursor()).toBeUndefined();
        });
    });

    describe("relay-shape registry reclamation per socket", () => {
        const unsubscribe = async (
            owner: NonNullable<ReturnType<typeof createRelayLink>>,
            body: { connectionId: string; relayIndex: number; subId?: string },
        ): Promise<void> => {
            await owner.handleControl(
                new Request("https://owner.internal/_lunora/relay", {
                    body: JSON.stringify({ ...body, type: "relay_shape_unsubscribe" }),
                    headers: { "content-type": "application/json" },
                    method: "POST",
                }),
            );
        };

        it("drops a departed socket's proxy row, so it stops pinning the op-log retention floor", async () => {
            expect.assertions(3);

            const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);
            const seed = { cursor: 5 };
            const { owner } = ownerFor(database.sql, relays, seed);

            await subscribe(owner, SCOPED_SHAPE, 0, "c-alice");

            // A later socket on the SAME relay, seeded further along.
            seed.cursor = 50;
            await subscribe(owner, SCOPED_SHAPE, 0, "c-bob");

            expect(owner.minShapeCursor()).toBe(5);

            // Alice's socket goes away. `connectionId` is minted fresh per upgrade,
            // so nothing will ever reclaim her registration on its own: the relay
            // stays up (bob is still on it), and detach is the only reclamation the
            // table had. One orphan on a quiet table holds `__cdc_log` retention at
            // its cursor forever while the operator's retention setting appears to
            // do nothing.
            await unsubscribe(owner, { connectionId: "c-alice", relayIndex: 0 });

            expect(owner.minShapeCursor()).toBe(50);
            // Durable too, not just this instance's cache — an evicted owner
            // rehydrates the registry from the table.
            expect(ownerFor(database.sql, relays).owner.minShapeCursor()).toBe(50);
        });

        it("scopes the drop to one subscription when the frame names a subId", async () => {
            expect.assertions(2);

            const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);
            const seed = { cursor: 5 };
            const { owner } = ownerFor(database.sql, relays, seed);

            await subscribe(owner, SCOPED_SHAPE, 0, "c-alice");
            seed.cursor = 50;
            await subscribe(owner, SCOPED_SHAPE, 0, "c-bob");

            // A subId this connection never registered leaves its row alone.
            await unsubscribe(owner, { connectionId: "c-alice", relayIndex: 0, subId: "s-other" });

            expect(owner.minShapeCursor()).toBe(5);

            await unsubscribe(owner, { connectionId: "c-alice", relayIndex: 0, subId: "s1" });

            expect(owner.minShapeCursor()).toBe(50);
        });

        it("has the relay send the release for its socket, addressed by connection", async () => {
            expect.assertions(2);

            const posts: Record<string, unknown>[] = [];
            const attachment: SocketAttachment = { connectionId: "c-alice", shapes: { s1: OPEN_SHAPE }, subs: {} };
            const socket = { send: () => {} } as unknown as ShardSocketLike;
            const ownerStub = {
                fetch: (_url: string, init?: { body?: string }) => {
                    posts.push(JSON.parse(init?.body ?? "{}") as Record<string, unknown>);

                    return Promise.resolve(new Response(undefined, { status: 204 }));
                },
            };

            const relay = createRelayLink({
                doName: () => `${OWNER_KEY}::relay::2`,
                env: () => {
                    return { SHARD: { get: () => ownerStub, getByName: () => ownerStub, idFromName: (id: string) => id } };
                },
                getWebSockets: () => [socket],
                readAttachment: () => attachment,
                shardBinding: () => "SHARD",
                shardJurisdiction: () => undefined,
                // A release also drops this socket's durable cohort memos.
                sql: () => database.sql,
                dropIfLapsed: () => false,
            } as unknown as RelayHost);

            // eslint-disable-next-line vitest/no-conditional-in-test -- fixture narrowing, not an assertion: `createRelayLink` is typed `RelayLink | undefined` and the rest of the test needs the link
            if (relay === undefined) {
                throw new Error("expected a relay link for a `::relay::` DO name");
            }

            // The socket-close shape: no subId, so the owner drops every shape this
            // connection held.
            await relay.releaseRelayShapes(socket);

            expect(posts).toHaveLength(1);
            expect(posts[0]).toStrictEqual({ connectionId: "c-alice", relayIndex: 2, type: "relay_shape_unsubscribe" });
        });
    });

    describe("relay-side delivery gate", () => {
        /** A relay DO's collaborator, with one socket holding one shape subscription. */
        const relayFor = (seedCursor: number, whileOwnerAnswers?: (lapse: { now: boolean }) => void) => {
            const frames: string[] = [];
            const fanout: { delivered: number }[] = [];
            const attachment: SocketAttachment = { connectionId: "c-alice", shapes: { s1: OPEN_SHAPE }, subs: {}, userId: "alice" };
            /** The key the relay host signs checkpoints with; a test sets it to model a deployment with a shared secret. */
            const signingKey: { current: Uint8Array | undefined } = { current: undefined };
            /** Flipped by a test to model a socket whose outbound buffer is gone — `send` throws, which is the only delivery-failure signal the runtime exposes. */
            const sending = { broken: false };
            /** Flipped by a test: the host's lapse check then drops every socket it is asked about. */
            const lapse = { now: false };
            const dropped: ShardSocketLike[] = [];
            const socket = {
                send: (frame: string) => {
                    if (sending.broken) {
                        throw new Error("socket closed");
                    }

                    return frames.push(frame);
                },
            } as unknown as ShardSocketLike;

            /** Every frame this relay posted to its owner. */
            const toOwner: Record<string, unknown>[] = [];
            const ownerStub = {
                fetch: (_url: string, init?: { body?: string }) => {
                    toOwner.push(JSON.parse(init?.body ?? "{}") as Record<string, unknown>);
                    whileOwnerAnswers?.(lapse);

                    return Promise.resolve(Response.json({ cursor: seedCursor, epoch: "e1", frames: ["seed"] }));
                },
            };

            const host = {
                currentCdcEpoch: () => "e1",
                deliverWhisperLocal: () => 0,
                dropIfLapsed: (ws: ShardSocketLike) => {
                    if (lapse.now) {
                        dropped.push(ws);
                    }

                    return lapse.now;
                },
                doName: () => `${OWNER_KEY}::relay::0`,
                env: () => {
                    return { SHARD: { get: () => ownerStub, getByName: () => ownerStub, idFromName: (id: string) => id } };
                },
                getWebSockets: () => [socket],
                nextPokeId: () => "poke-1",
                readAttachment: () => attachment,
                recordShapePokeFanout: (_iterated: number, delivered: number) => fanout.push({ delivered }),
                shapeCheckpointKey: () => signingKey.current,
                shardBinding: () => "SHARD",
                shardJurisdiction: () => undefined,
                sql: () => database.sql,
            } as unknown as RelayHost;

            const linkFor = (): NonNullable<ReturnType<typeof createRelayLink>> => {
                const link = createRelayLink(host);

                if (link === undefined) {
                    throw new Error("expected a relay link for a `::relay::` DO name");
                }

                return link;
            };

            return { attachment, dropped, fanout, frames, lapse, linkFor, relay: linkFor(), sending, signingKey, socket, toOwner };
        };

        const poke = (relay: NonNullable<ReturnType<typeof createRelayLink>>, fromCursor: number, checkpoint: number, scope?: string): Promise<Response> =>
            relay.handleControl(
                new Request("https://relay.internal/_lunora/relay", {
                    body: JSON.stringify({
                        ...OPEN_SHAPE,
                        checkpoint,
                        epoch: "e1",
                        fromCursor,
                        rowsPatch: [],
                        scope,
                        type: "relay_shape_poke",
                    }),
                    headers: { "content-type": "application/json" },
                    method: "POST",
                }),
            );

        it("delivers a poke whose range the socket has partly applied (the owner's rewind re-opened it)", async () => {
            expect.assertions(3);

            const { frames, relay, socket } = relayFor(10);

            await relay.seedRelayShape(socket, "s1", OPEN_SHAPE, {});

            expect(frames).toStrictEqual(["seed"]);

            // The owner rewound this shape to 5 after a failed leg, so the next poke
            // covers `(5, 20]` while this socket already sits at 10. Dropping it
            // (the old equality test) meant it never heard anything again.
            await poke(relay, 5, 20);

            // `buildPokeFrames` may split one poke across several frames; what
            // matters is that the socket heard anything at all beyond its seed.
            expect(frames.length).toBeGreaterThan(1);

            // ...and that the base it is stamped with is where this socket actually
            // is (10), not where the poke's range opens (5). Stamping `fromCursor`
            // on a socket the range admits but does not start at is a base the
            // client is not at, which fails its divergence check and re-seeds it —
            // undoing the delivery this same admission rule exists to allow.
            const part = frames
                // The seed frame is the owner's opaque string, not JSON this fixture built.
                .filter((frame) => frame !== "seed")
                .map((frame) => JSON.parse(frame) as Record<string, unknown>)
                .find((frame) => frame["type"] === "pokePart");

            expect(part?.["baseCheckpoint"]).toBe(10);
        });

        it("signs the checkpoint it pokes a socket with, for that socket's claims and the shape's scope", async () => {
            expect.assertions(4);

            const { frames, relay, signingKey, socket } = relayFor(10);
            const key = deriveShapeCheckpointKey("a-shared-secret");

            signingKey.current = key;
            await relay.seedRelayShape(socket, "s1", OPEN_SHAPE, {});
            await poke(relay, 10, 20, "scope-1");

            const part = frames
                .filter((frame) => frame !== "seed")
                .map((frame) => JSON.parse(frame) as Record<string, unknown>)
                .find((frame) => frame["type"] === "pokePart");
            const signature = part?.["checkpointSig"];

            expect(signature).toStrictEqual(expect.any(String));
            expect(verifyCheckpointFor(key, signature, { userId: "alice" }, "scope-1", 20, "e1")).toBe(true);
            // CONTROL pair: the same token is no use to another subscriber or against another shape.
            expect(verifyCheckpointFor(key, signature, { userId: "bob" }, "scope-1", 20, "e1")).toBe(false);
            expect(verifyCheckpointFor(key, signature, { userId: "alice" }, "scope-2", 20, "e1")).toBe(false);
        });

        const reseedPoke = (relay: NonNullable<ReturnType<typeof createRelayLink>>, fromCursor: number, checkpoint: number): Promise<Response> =>
            relay.handleControl(
                new Request("https://relay.internal/_lunora/relay", {
                    body: JSON.stringify({ ...OPEN_SHAPE, checkpoint, epoch: "e1", fromCursor, reseed: true, rowsPatch: [], type: "relay_shape_poke" }),
                    headers: { "content-type": "application/json" },
                    method: "POST",
                }),
            );

        it("re-seeds a socket from the owner under that socket's own identity when the poke is a reseed, and sends no rows from the poke", async () => {
            expect.assertions(5);

            const { attachment, frames, relay, socket, toOwner } = relayFor(10);

            attachment.identity = { org: "acme" };
            await relay.seedRelayShape(socket, "s1", OPEN_SHAPE, { identity: attachment.identity, userId: "alice" });

            const response = await reseedPoke(relay, 10, 20);
            const seeds = toOwner.filter((frame) => frame["type"] === "relay_shape_subscribe");

            expect(response.status).toBe(204);
            expect(seeds).toHaveLength(2);
            // The socket's own claims, and a full seed: no checkpoint of the client's choosing.
            expect(seeds[1]).toMatchObject({ connectionId: "c-alice", identity: { org: "acme" }, name: OPEN_SHAPE.name, subId: "s1", userId: "alice" });
            expect(seeds[1]?.["sinceSeq"]).toBeUndefined();
            expect(frames).toStrictEqual(["seed", "seed"]);
        });

        it("does not re-seed a socket whose memo is behind the poke's range: it was never owed that range", async () => {
            expect.assertions(2);

            const { relay, socket, toOwner } = relayFor(10);

            await relay.seedRelayShape(socket, "s1", OPEN_SHAPE, {});

            const response = await reseedPoke(relay, 30, 40);

            expect(response.status).toBe(204);
            expect(toOwner.filter((frame) => frame["type"] === "relay_shape_subscribe")).toHaveLength(1);
        });

        it("signs nothing when the relay holds no key, so its sockets reconnect with a full seed", async () => {
            expect.assertions(2);

            const { frames, relay, socket } = relayFor(10);

            await relay.seedRelayShape(socket, "s1", OPEN_SHAPE, {});
            await poke(relay, 10, 20, "scope-1");

            const part = frames
                .filter((frame) => frame !== "seed")
                .map((frame) => JSON.parse(frame) as Record<string, unknown>)
                .find((frame) => frame["type"] === "pokePart");

            expect(part).toBeDefined();
            expect(part).not.toHaveProperty("checkpointSig");
        });

        it("has the host close a socket past its deadline instead of poking it, so it reconnects rather than sitting silent", async () => {
            expect.assertions(3);

            const { dropped, frames, lapse, relay, socket } = relayFor(10);

            await relay.seedRelayShape(socket, "s1", OPEN_SHAPE, {});
            lapse.now = true;
            await poke(relay, 10, 20);

            // Only the seed went out, and the host was asked to drop the socket.
            expect(frames).toStrictEqual(["seed"]);
            expect(dropped).toStrictEqual([socket]);
            expect(lapse.now).toBe(true);
        });

        it("sends no seed frame to a socket that lapsed while the owner was answering", async () => {
            expect.assertions(3);

            const { dropped, frames, relay, socket } = relayFor(10, (lapse) => {
                // The deadline passes during the cross-DO round trip and the drain that follows it.
                Object.assign(lapse, { now: true });
            });
            const outcome = await relay.seedRelayShape(socket, "s1", OPEN_SHAPE, {});

            expect(frames).toStrictEqual([]);
            expect(dropped).toStrictEqual([socket]);
            expect(outcome).not.toBe("ok");
        });

        it("still refuses a poke the socket is genuinely behind, rather than skipping the gap", async () => {
            expect.assertions(1);

            const { frames, relay, socket } = relayFor(3);

            await relay.seedRelayShape(socket, "s1", OPEN_SHAPE, {});
            await poke(relay, 5, 20);

            // Applying `(5, 20]` to a socket at 3 would silently swallow everything
            // that changed in `(3, 5]`.
            expect(frames).toStrictEqual(["seed"]);
        });

        it("keeps poking a socket whose send threw once, rather than pinning its memo out of every future range", async () => {
            expect.assertions(3);

            const { fanout, frames, relay, sending, socket } = relayFor(10);

            await relay.seedRelayShape(socket, "s1", OPEN_SHAPE, {});

            // The socket's outbound buffer was gone for this one delivery.
            sending.broken = true;
            await poke(relay, 10, 20);

            expect(frames).toStrictEqual(["seed"]);

            // Nothing left the socket, so nothing may be counted as fanned out — the
            // metric is the only place a relay's delivery work is visible.
            expect(fanout.at(-1)?.delivered).toBe(0);

            // The NEXT poke, not a re-send of the same one. `buildShapePoke` opens
            // each range where the last closed, so consecutive pokes are `(10, 20]`
            // then `(20, 30]` — a memo held back at 10 is BEHIND 20, which
            // `pokeAppliesToMemo` refuses, and refuses for every poke after it. That
            // is the permanent silent freeze, and only a memo that advanced to 20 is
            // still inside a range the relay will ever deliver.
            sending.broken = false;
            await poke(relay, 20, 30);

            expect(frames.length).toBeGreaterThan(1);
        });

        it("reports an undelivered poke to the owner, so the frontier it advanced can be rewound", async () => {
            expect.assertions(2);

            const { relay, sending, socket } = relayFor(10);

            await relay.seedRelayShape(socket, "s1", OPEN_SHAPE, {});

            // A 204 here is what let the owner treat a poke nothing received as
            // delivered: it rewinds on a non-ok response and on nothing else, and
            // the relay itself never retries.
            sending.broken = true;

            const undelivered = await poke(relay, 10, 20);

            expect(undelivered.ok).toBe(false);

            sending.broken = false;

            const delivered = await poke(relay, 20, 30);

            expect(delivered.ok).toBe(true);
        });

        it("still delivers after the relay is evicted and re-created, with the memo it seeded at", async () => {
            expect.assertions(4);

            const { fanout, frames, linkFor, relay, socket } = relayFor(10);

            await relay.seedRelayShape(socket, "s1", OPEN_SHAPE, {});

            expect(frames).toStrictEqual(["seed"]);

            // A brand-new collaborator over the SAME host and storage: a relay whose
            // sockets are all idle is evicted freely (the keepalive answers pings
            // from the hibernation auto-response without waking the DO), and
            // `ShardDO` builds a fresh `RelayMember` on every wake while the sockets
            // and their attachments survive. An in-memory-only memo is gone by then,
            // and the owner still gets its 204 — so it advances the cohort frontier
            // and no later poke can ever reopen this range.
            const woken = linkFor();

            await poke(woken, 10, 20);

            expect(frames.length).toBeGreaterThan(1);
            expect(fanout.at(-1)?.delivered).toBe(1);

            // Restored at the seed's frontier, not at the poke's range opening — a
            // base the client is not at fails its divergence check and re-seeds it.
            const part = frames
                .filter((frame) => frame !== "seed")
                .map((frame) => JSON.parse(frame) as Record<string, unknown>)
                .find((frame) => frame["type"] === "pokePart");

            expect(part?.["baseCheckpoint"]).toBe(10);
        });
    });

    describe("relay cohort memo reclamation", () => {
        /** How many `__lunora_relay_memos` rows the relay is holding right now. */
        const memoRows = (): number => database.raw("SELECT connection_id FROM __lunora_relay_memos").length;

        it("clears the memos of a socket the server closed, once the relay drains", async () => {
            expect.assertions(3);

            // Two sockets, one of which will be dropped SERVER-side. `ws.close(4001)`
            // (`dropExpiredCredentialSocket`) does not make the runtime dispatch
            // `webSocketClose`, so `releaseRelayShapes` — the only reclamation these
            // rows had — never runs for it.
            const attachments = new Map<ShardSocketLike, SocketAttachment>();
            const sockets: ShardSocketLike[] = [];

            for (const connectionId of ["c-alice", "c-bob"]) {
                const socket = { send: () => 1 } as unknown as ShardSocketLike;

                attachments.set(socket, { connectionId, shapes: { s1: OPEN_SHAPE }, subs: {} });
                sockets.push(socket);
            }

            const ownerStub = { fetch: () => Promise.resolve(Response.json({ cursor: 10, epoch: "e1", frames: ["seed"] })) };
            const live = new Set(sockets);

            const relay = createRelayLink({
                currentCdcEpoch: () => "e1",
                doName: () => `${OWNER_KEY}::relay::0`,
                env: () => {
                    return { SHARD: { get: () => ownerStub, getByName: () => ownerStub, idFromName: (id: string) => id } };
                },
                getWebSockets: () => [...live],
                nextPokeId: () => "poke-1",
                readAttachment: (ws: ShardSocketLike) => attachments.get(ws),
                shardBinding: () => "SHARD",
                shardJurisdiction: () => undefined,
                sql: () => database.sql,
                dropIfLapsed: () => false,
            } as unknown as RelayHost);

            // eslint-disable-next-line vitest/no-conditional-in-test -- fixture narrowing, not an assertion: `createRelayLink` is typed `RelayLink | undefined` and the rest of the test needs the link
            if (relay === undefined) {
                throw new Error("expected a relay link for a `::relay::` DO name");
            }

            await relay.seedRelayShape(sockets[0]!, "s1", OPEN_SHAPE, {});
            await relay.seedRelayShape(sockets[1]!, "s1", OPEN_SHAPE, {});

            expect(memoRows()).toBe(2);

            // Alice is dropped with a `4001`: she leaves the socket set and nothing
            // else about her close is dispatched.
            live.delete(sockets[0]!);

            expect(memoRows()).toBe(2);

            // Bob then closes normally. He is the last socket, so every remaining row
            // is provably dead — including the one nothing was ever going to reclaim.
            await relay.releaseRelayShapes(sockets[1]!);
            await relay.announceDrain(sockets[1]!);

            expect(memoRows()).toBe(0);
        });

        it("drains once the last admitted socket closes, even while a pending socket is still open", async () => {
            expect.assertions(2);

            // A pending socket has not proved its credential. Left open, it must not keep the relay attached.
            // A dropped socket (server-side close, no release) leaves a memo row that only the drain clears.
            const attachments = new Map<ShardSocketLike, SocketAttachment>();
            const dropped = { send: () => 1 } as unknown as ShardSocketLike;
            const admitted = { send: () => 1 } as unknown as ShardSocketLike;
            const pending = { send: () => 1 } as unknown as ShardSocketLike;

            attachments.set(dropped, { connectionId: "c-dropped", shapes: { s1: OPEN_SHAPE }, subs: {} });
            attachments.set(admitted, { connectionId: "c-alice", shapes: { s1: OPEN_SHAPE }, subs: {} });
            attachments.set(pending, { authenticated: false, connectionId: "c-pending", subs: {} });

            const ownerStub = { fetch: () => Promise.resolve(Response.json({ cursor: 10, epoch: "e1", frames: ["seed"] })) };
            const live = new Set([admitted, dropped, pending]);

            const relay = createRelayLink({
                currentCdcEpoch: () => "e1",
                doName: () => `${OWNER_KEY}::relay::0`,
                env: () => {
                    return { SHARD: { get: () => ownerStub, getByName: () => ownerStub, idFromName: (id: string) => id } };
                },
                getWebSockets: () => [...live],
                nextPokeId: () => "poke-1",
                readAttachment: (ws: ShardSocketLike) => attachments.get(ws),
                shardBinding: () => "SHARD",
                shardJurisdiction: () => undefined,
                sql: () => database.sql,
                dropIfLapsed: () => false,
            } as unknown as RelayHost);

            // eslint-disable-next-line vitest/no-conditional-in-test -- fixture narrowing, not an assertion: `createRelayLink` is typed `RelayLink | undefined` and the rest of the test needs the link
            if (relay === undefined) {
                throw new Error("expected a relay link for a `::relay::` DO name");
            }

            await relay.seedRelayShape(dropped, "s1", OPEN_SHAPE, {});
            await relay.seedRelayShape(admitted, "s1", OPEN_SHAPE, {});

            expect(memoRows()).toBe(2);

            // The dropped socket leaves without a release. Alice closes; only the pending socket is left.
            live.delete(dropped);
            live.delete(admitted);
            await relay.releaseRelayShapes(admitted);
            await relay.announceDrain(admitted);

            expect(memoRows()).toBe(0);
        });
    });

    describe("owner seed reply", () => {
        it("stamps the seed at the cohort frontier it memos, not at the cursor it read", async () => {
            expect.assertions(2);

            const relays = new Map<number, RelayDouble>([
                [0, { down: false, posts: [] }],
                [1, { down: false, posts: [] }],
            ]);
            const seed = { cursor: 5 };
            const { owner } = ownerFor(database.sql, relays, seed);

            await subscribe(owner, OPEN_SHAPE, 0);

            // An unrelated table moves the op-log on. The cohort frontier does not
            // follow it — it only advances on a multicast poke for THIS shape.
            seed.cursor = 12;

            const reply = await subscribe(owner, OPEN_SHAPE, 1, "c-bob");

            // The relay memos `cursor`, and the next multicast stamps that memo as
            // the poke's base. Telling the client 12 while memoing 5 made the
            // joiner fail its own base check on the very first poke and re-seed.
            expect(reply.cursor).toBe(5);
            expect(seedPokeEnd(reply)["checkpoint"]).toBe(5);
        });

        it("refuses a per-socket shape it has no route for, rather than acking a subscription it can never poke", async () => {
            expect.assertions(2);

            const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);
            const { owner } = ownerFor(database.sql, relays);

            // `connectionId` is optional on the attachment. A non-uniform shape is
            // routed per socket, so without it the owner can register nothing —
            // returning frames anyway left the subscriber with one snapshot and
            // silence for the life of the socket.
            const reply = await subscribe(owner, SCOPED_SHAPE, 0, null);

            expect(reply.error?.code).toBe("RELAY_SHAPE_UNROUTABLE");
            expect(reply.frames).toBeUndefined();
        });
    });

    /**
     * A relay's shape control frames reach the owner in the order the client sent
     * them.
     *
     * `releaseRelayShapes` runs under `waitUntil` — the unsubscribe handler must not
     * block on a cross-DO POST — while `seedRelayShape` is awaited by the
     * `shape_subscribe` handler. Two independent posts, so an unsubscribe the client
     * sent FIRST can reach the owner second, and `onShapeUnsubscribe` deletes the
     * `relayIndex:connectionId:subId` proxy entry the resubscribe just wrote. The
     * socket keeps its subscription and simply stops being poked, for the life of
     * that subscription, with nothing logged on either side.
     */
    describe("relay shape control frames vs. a resubscribe on the same subId", () => {
        /** A relay member whose owner-bound posts are recorded, with `relay_shape_unsubscribe` held back by a macrotask. */
        const memberWithSlowUnsubscribe = (): { member: NonNullable<ReturnType<typeof createRelayLink>>; posts: string[] } => {
            const posts: string[] = [];

            const host = {
                doName: () => `${OWNER_KEY}::relay::0`,
                env: () => {
                    const stub = {
                        fetch: async (_url: string, init?: { body?: string }) => {
                            const frame = JSON.parse(init?.body ?? "{}") as { type: string };

                            // The unsubscribe takes the slow path to the owner. One
                            // macrotask is enough: every double here answers within
                            // microtasks, so an unqueued subscribe finishes its whole
                            // round trip before this one lands — exactly the real race.
                            if (frame.type === "relay_shape_unsubscribe") {
                                await new Promise((resolve) => {
                                    setImmediate(resolve);
                                });
                            }

                            posts.push(frame.type);

                            return Response.json(
                                { cursor: 5, epoch: "e1", frames: [] },
                                {
                                    headers: { "content-type": "application/json" },
                                    status: 200,
                                },
                            );
                        },
                    };

                    return { SHARD: { get: () => stub, getByName: () => stub, idFromName: (id: string) => id } };
                },
                getWebSockets: () => [],
                readAttachment: () => {
                    return { connectionId: "c-alice" };
                },
                shardBinding: () => "SHARD",
                shardJurisdiction: () => undefined,
                // A seed memos its cohort baseline durably.
                sql: () => database.sql,
                dropIfLapsed: () => false,
            } as unknown as RelayHost;

            const member = createRelayLink(host);

            if (member === undefined) {
                throw new Error("expected a relay link for a ::relay::-suffixed DO name");
            }

            return { member, posts };
        };

        it("does not let a slow unsubscribe overtake the resubscribe that followed it", async () => {
            expect.assertions(2);

            const { member, posts } = memberWithSlowUnsubscribe();
            const ws = {} as unknown as ShardSocketLike;
            const identity = { identity: { org: "acme" }, userId: "u1" } as unknown as SubscriptionIdentity;

            // The client unsubscribes and immediately resubscribes on the same
            // `subId`. `shard-do` hands the release to `waitUntil` and does not await
            // it, so both are in flight at once.
            const released = member.releaseRelayShapes(ws, "s1");

            await member.seedRelayShape(ws, "s1", OPEN_SHAPE, identity);
            await released;

            expect(posts.filter((type) => type.startsWith("relay_shape"))).toStrictEqual(["relay_shape_unsubscribe", "relay_shape_subscribe"]);

            // …and the seed still returns the owner's answer rather than being
            // starved by the frame queued ahead of it.
            expect(posts).toContain("relay_attach");
        });
    });

    /**
     * That queue is scoped to a CONNECTION, not to the relay.
     *
     * The hazard it exists for is the `relayIndex:connectionId:subId` proxy key, one
     * per connection. A relay only exists past the promotion threshold, so a single
     * chain per member would put thousands of sockets in one line: every seed is a
     * cross-DO round trip with no timeout, `shape_subscribe` awaits it, and
     * `webSocketClose` awaits the release — so on a relay wake or a mass disconnect
     * the last socket waits N x RTT, and one stalled owner POST stalls every
     * subsequent subscribe and every socket close on that relay.
     */
    describe("relay shape control queue scope", () => {
        /** A relay member whose owner-bound posts are recorded as `type:connectionId`, with `stall` deciding which frames are held and for how long. */
        const memberWithOwner = (
            stall: (frame: { connectionId?: string; type: string }) => Promise<void> | undefined,
        ): {
            connections: WeakMap<ShardSocketLike, string>;
            member: NonNullable<ReturnType<typeof createRelayLink>>;
            posts: string[];
        } => {
            const posts: string[] = [];
            const connections = new WeakMap<ShardSocketLike, string>();

            const host = {
                doName: () => `${OWNER_KEY}::relay::0`,
                env: () => {
                    const stub = {
                        fetch: async (_url: string, init?: { body?: string }) => {
                            const frame = JSON.parse(init?.body ?? "{}") as { connectionId?: string; type: string };

                            await stall(frame);
                            posts.push(`${frame.type}:${frame.connectionId ?? "-"}`);

                            return Response.json(
                                { cursor: 5, epoch: "e1", frames: [] },
                                {
                                    headers: { "content-type": "application/json" },
                                    status: 200,
                                },
                            );
                        },
                    };

                    return { SHARD: { get: () => stub, getByName: () => stub, idFromName: (id: string) => id } };
                },
                getWebSockets: () => [],
                readAttachment: (ws: ShardSocketLike) => ({ connectionId: connections.get(ws) }) as unknown as SocketAttachment,
                shardBinding: () => "SHARD",
                shardJurisdiction: () => undefined,
                // A seed memos its cohort baseline durably.
                sql: () => database.sql,
                dropIfLapsed: () => false,
            } as unknown as RelayHost;

            const member = createRelayLink(host);

            if (member === undefined) {
                throw new Error("expected a relay link for a ::relay::-suffixed DO name");
            }

            return { connections, member, posts };
        };

        const IDENTITY = { identity: { org: "acme" }, userId: "u1" } as unknown as SubscriptionIdentity;

        it("seeds a second socket while the first socket's seed is still waiting on the owner", async () => {
            expect.assertions(3);

            let openTheGate = (): void => {};
            const gate = new Promise<void>((resolve) => {
                openTheGate = resolve;
            });
            const { connections, member, posts } = memberWithOwner((frame) => (frame.connectionId === "c-alice" ? gate : undefined));

            const first = {} as unknown as ShardSocketLike;
            const alice = {} as unknown as ShardSocketLike;
            const bob = {} as unknown as ShardSocketLike;

            connections.set(first, "c-first");
            connections.set(alice, "c-alice");
            connections.set(bob, "c-bob");

            // A warm relay: the announce latch is already set, so neither seed below
            // pays the attach hop. Without this the two seeds would be spaced apart
            // by their own `announce()` microtasks rather than by the queue, and the
            // over-broad lock would go undetected.
            await member.seedRelayShape(first, "s0", OPEN_SHAPE, IDENTITY);

            // Alice's seed is stuck on an owner that has not answered — a relay wake,
            // a reconnect storm, a slow owner. `requestRelayMessage` has no timeout,
            // so it stays stuck for as long as the owner takes.
            const stalled = member.seedRelayShape(alice, "s1", OPEN_SHAPE, IDENTITY);
            const seeded = member.seedRelayShape(bob, "s1", OPEN_SHAPE, IDENTITY);

            // Bob shares the relay, not the hazard: his proxy key is his own
            // `connectionId`, so nothing about Alice's in-flight seed orders against
            // it. One chain per member would hold him — and every socket behind him —
            // until Alice's owner POST answered, which is only after this await: the
            // test timeout reports that.
            await expect(seeded).resolves.toBe("ok");
            expect(posts).toContain("relay_shape_subscribe:c-bob");

            openTheGate();

            await expect(stalled).resolves.toBe("ok");
        });

        it("keeps a subscribe ahead of the unsubscribe that followed it, across the announce hop", async () => {
            expect.assertions(1);

            // The relay has not announced yet, so the seed's first act is a real
            // cross-DO `relay_attach`. Held until the release the client sent
            // afterwards has reached the queue, so it arrives while the attach is in flight.
            const attach = Promise.withResolvers<undefined>();
            const { connections, member, posts } = memberWithOwner((frame) => (frame.type === "relay_attach" ? attach.promise : undefined));

            const ws = {} as unknown as ShardSocketLike;

            connections.set(ws, "c-alice");

            const seeded = member.seedRelayShape(ws, "s1", OPEN_SHAPE, IDENTITY);
            // Takes its queue slot synchronously: nothing before `queueShapeControl` awaits.
            const released = member.releaseRelayShapes(ws, "s1");

            attach.resolve(undefined);

            await seeded;
            await released;

            // Taking the queue slot only AFTER `announce()` resolved put the
            // unsubscribe ahead of the subscribe it followed, and the owner then
            // deleted the proxy registration the subscribe had just written — the
            // socket keeps its subscription and stops being poked until it detaches.
            expect(posts.filter((post) => post.startsWith("relay_shape"))).toStrictEqual(["relay_shape_subscribe:c-alice", "relay_shape_unsubscribe:c-alice"]);
        });
    });

    describe("flush short-circuit on the changed-table set", () => {
        it("does not resolve any seeded shape when the flushed table is one none of them read", async () => {
            expect.assertions(2);

            const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);
            const { owner, resolvedUnder } = ownerFor(database.sql, relays);

            await subscribe(owner, OPEN_SHAPE, 0);
            await subscribe(owner, { args: {}, name: "lobby-presence" }, 0, "c-bob");
            await subscribe(owner, SCOPED_SHAPE, 0);

            const seeded = resolvedUnder.length;

            await owner.onFlush(new Set(["invoices"]), 20);

            expect(resolvedUnder).toHaveLength(seeded);
            expect(pokesIn(relayAt(relays, 0))).toHaveLength(0);
        });

        it("re-resolves a shape a deploy re-pointed to another table after the owner rehydrates", async () => {
            expect.assertions(1);

            const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);

            // The first owner seeds `lobby-presence` on `messages`.
            const { owner } = ownerFor(database.sql, relays);

            await subscribe(owner, OPEN_SHAPE, 0);
            await subscribe(owner, { args: {}, name: "lobby-presence" }, 0, "c-bob");

            // The deploy re-points it to `presence`. A fresh owner rehydrates the registry from SQL, and a write to the new table must still reach
            // the subscriber: the stored registry no longer carries the table, so the flush resolves it under the new code.
            const { owner: deployed } = ownerFor(database.sql, relays, undefined, { "lobby-presence": "presence" });

            await deployed.onFlush(new Set(["presence"]), 20);

            expect(new Set(pokesIn(relayAt(relays, 0)).map((poke) => poke["name"]))).toStrictEqual(new Set(["lobby-presence"]));
        });
    });

    describe("cohort registry written by an earlier build", () => {
        it("drops a stored cohort row this build's gate refuses, so no multicast reaches its sockets", async () => {
            expect.assertions(2);

            const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);
            const { owner } = ownerFor(database.sql, relays);

            await subscribe(owner, OPEN_SHAPE, 0);

            // The deploy puts a read policy on the shape's table: the stored cohort row would otherwise keep multicasting the
            // anonymous resolve to sockets this build routes per socket.
            const { owner: deployed } = ownerFor(database.sql, relays, undefined, {}, {}, undefined, undefined, ["messages"]);

            await deployed.onFlush(new Set(["messages"]), 20);

            expect(pokesIn(relayAt(relays, 0)).filter((poke) => poke["targetConnectionId"] === undefined)).toHaveLength(0);
            expect(database.sql.exec("SELECT key FROM __lunora_relay_shapes WHERE relay_idx IS NULL").toArray()).toHaveLength(0);
        });

        it("keeps a stored cohort row the gate still admits", async () => {
            expect.assertions(1);

            const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);
            const { owner } = ownerFor(database.sql, relays);

            await subscribe(owner, OPEN_SHAPE, 0);

            const { owner: deployed } = ownerFor(database.sql, relays);

            await deployed.onFlush(new Set(["messages"]), 20);

            expect(pokesIn(relayAt(relays, 0)).filter((poke) => poke["targetConnectionId"] === undefined).length).toBeGreaterThan(0);
        });
    });

    describe("relay index validation", () => {
        const relaysRows = (): number[] =>
            database.sql
                .exec<{ idx: bigint | number }>("SELECT idx FROM __lunora_relays ORDER BY idx")
                .toArray()
                .map((row) => Number(row.idx));

        it("rejects an attach, detach, unsubscribe or room event that omits relayIndex", async () => {
            expect.assertions(5);

            const { owner } = ownerFor(database.sql, new Map());

            await deliver(owner, JSON.stringify({ relayIndex: 0, type: "relay_attach" }));

            const frames = [
                { type: "relay_attach" },
                { type: "relay_detach" },
                { connectionId: "c1", type: "relay_shape_unsubscribe" },
                { attachment: {}, connectionId: "c1", kind: "join", topic: "t", type: "relay_room_event" },
            ];

            for (const frame of frames) {
                // eslint-disable-next-line no-await-in-loop -- each frame is checked in order against the same owner
                const response = await deliver(owner, JSON.stringify(frame));

                expect(response.status).toBe(400);
            }

            expect(relaysRows()).toStrictEqual([0]);
        });

        it.each([1.5, -1, Number.NaN])("rejects a frame carrying relayIndex %s and leaves the relay set untouched", async (relayIndex) => {
            expect.assertions(6);

            const { owner } = ownerFor(database.sql, new Map());

            await deliver(owner, JSON.stringify({ relayIndex: 0, type: "relay_attach" }));

            const frames = [
                { relayIndex, type: "relay_attach" },
                { relayIndex, type: "relay_detach" },
                { connectionId: "c1", relayIndex, type: "relay_shape_unsubscribe" },
                { attachment: {}, connectionId: "c1", kind: "join", relayIndex, topic: "t", type: "relay_room_event" },
                { ...OPEN_SHAPE, connectionId: "c1", relayIndex, subId: "s1", type: "relay_shape_subscribe" },
            ];

            for (const frame of frames) {
                // eslint-disable-next-line no-await-in-loop -- each frame is checked in order against the same owner
                const response = await deliver(owner, JSON.stringify(frame));

                expect(response.status).toBe(400);
            }

            expect(relaysRows()).toStrictEqual([0]);
        });

        it("rejects an attach or shape subscribe at or past LUNORA_MAX_RELAYS", async () => {
            expect.assertions(2);

            const { owner } = ownerFor(database.sql, new Map());

            // The table is created by the first attach, so one relay is attached to make the set readable.
            await deliver(owner, JSON.stringify({ relayIndex: 0, type: "relay_attach" }));

            const attach = await deliver(owner, JSON.stringify({ relayIndex: 8, type: "relay_attach" }));
            const subscribeAtCap = await deliver(
                owner,
                JSON.stringify({ ...OPEN_SHAPE, connectionId: "c1", relayIndex: 8, subId: "s1", type: "relay_shape_subscribe" }),
            );

            expect([attach.status, subscribeAtCap.status]).toStrictEqual([400, 400]);
            expect(relaysRows()).toStrictEqual([0]);
        });

        it("still detaches and unsubscribes a relay that a lowered LUNORA_MAX_RELAYS no longer covers", async () => {
            expect.assertions(2);

            const env: Record<string, string> = {};
            const { owner } = ownerFor(database.sql, new Map(), undefined, {}, env);

            await deliver(owner, JSON.stringify({ relayIndex: 5, type: "relay_attach" }));

            // A deploy lowers the cap below the relay's index; its sockets must still be able to tear down.
            env["LUNORA_MAX_RELAYS"] = "2";

            const unsubscribe = await deliver(owner, JSON.stringify({ connectionId: "c1", relayIndex: 5, type: "relay_shape_unsubscribe" }));
            const detach = await deliver(owner, JSON.stringify({ relayIndex: 5, type: "relay_detach" }));

            expect([unsubscribe.status, detach.status]).toStrictEqual([204, 204]);
            expect(relaysRows()).toStrictEqual([]);
        });
    });

    describe("live publish and grant fan-out", () => {
        /** The owner side of the tier: `createRelayLink` is typed as either role, and only the owner forwards live frames. */
        const ownerOf = (relays: Map<number, RelayDouble>): OwnerRelay => {
            const { owner } = ownerFor(database.sql, relays);

            if (!(owner instanceof OwnerRelay)) {
                throw new TypeError("expected an owner relay for an un-suffixed DO name");
            }

            return owner;
        };

        const attach = (owner: OwnerRelay, relayIndex: number): Promise<Response> =>
            owner.handleControl(
                new Request("https://owner.internal/_lunora/relay", {
                    body: JSON.stringify({ relayIndex, type: "relay_attach" }),
                    headers: { "content-type": "application/json" },
                    method: "POST",
                }),
            );

        const liveFramesIn = (relay: RelayDouble): Record<string, unknown>[] => relay.posts.filter((post) => post["type"] === "relay_live_frame");

        const grant = async (owner: OwnerRelay, connectionId = "c-alice"): Promise<void> => {
            await owner.forwardLiveControl({ action: "subscribe", callerId: "u1", connectionId, key: "k1", subscriptionId: "s1" });
        };

        it("hands the relay that holds the socket the worker's signature over the subscribe's retention", async () => {
            expect.assertions(1);

            const relays = new Map<number, RelayDouble>([[0, { down: false, liveStatus: 200, posts: [] }]]);
            const owner = ownerOf(relays);

            await attach(owner, 0);
            await owner.forwardLiveControl({
                action: "subscribe",
                callerId: "u1",
                connectionId: "c-alice",
                key: "k1",
                retention: null,
                retentionSignature: "worker-signature",
                subscriptionId: "s1",
            });

            expect(relays.get(0)?.posts.find((post) => post["type"] === "relay_live_control")).toMatchObject({
                control: { retention: null, retentionSignature: "worker-signature" },
            });
        });

        it("makes no relay call for a publish when no relay has ever held a grant", async () => {
            expect.assertions(4);

            // Both relays answer 404, as a relay does for a connection it does not hold.
            const relays = new Map<number, RelayDouble>([
                [0, { down: false, liveStatus: 404, posts: [] }],
                [1, { down: false, liveStatus: 404, posts: [] }],
            ]);
            const owner = ownerOf(relays);

            await attach(owner, 0);
            await attach(owner, 1);

            await owner.forwardLiveFrame("feed", "k1", "{}");

            expect(relayAt(relays, 0).posts).toStrictEqual([]);
            expect(relayAt(relays, 1).posts).toStrictEqual([]);

            // An unsubscribe for a connection no relay holds is not fanned out either.
            await expect(
                owner.forwardLiveControl({ action: "unsubscribe", callerId: "u1", connectionId: "c-ghost", key: "k1", subscriptionId: "s1" }),
            ).resolves.toBeUndefined();

            expect(relayAt(relays, 0).posts).toStrictEqual([]);
        });

        it("sends a re-auth for a relay-held socket to its holding relay only", async () => {
            expect.assertions(3);

            const relays = new Map<number, RelayDouble>([
                [0, { down: false, liveStatus: 404, posts: [] }],
                [1, { down: false, liveStatus: 200, posts: [] }],
                [2, { down: false, liveStatus: 404, posts: [] }],
            ]);
            const owner = ownerOf(relays);

            await attach(owner, 0);
            await attach(owner, 1);
            await attach(owner, 2);

            const response = await owner.forwardLiveControl({ action: "reauth", callerId: "u1", connectionId: "r1.c-alice", key: "", subscriptionId: "" });

            expect(response?.status).toBe(200);
            expect(relayAt(relays, 1).posts.map((post) => post["type"])).toStrictEqual(["relay_live_control"]);
            expect([relayAt(relays, 0).posts, relayAt(relays, 2).posts]).toStrictEqual([[], []]);
        });

        it("answers nothing, calling no other relay, when the holding relay of a re-auth is unreachable", async () => {
            expect.assertions(2);

            const relays = new Map<number, RelayDouble>([
                [0, { down: false, liveStatus: 200, posts: [] }],
                [1, { down: true, posts: [] }],
            ]);
            const owner = ownerOf(relays);

            await attach(owner, 0);
            await attach(owner, 1);

            await expect(
                owner.forwardLiveControl({ action: "reauth", callerId: "u1", connectionId: "r1.c-alice", key: "", subscriptionId: "" }),
            ).resolves.toBeUndefined();

            expect(relayAt(relays, 0).posts).toStrictEqual([]);
        });

        it("still fans a re-auth out for an id that names no attached relay", async () => {
            expect.assertions(2);

            const relays = new Map<number, RelayDouble>([
                [0, { down: false, liveStatus: 404, posts: [] }],
                [1, { down: false, liveStatus: 200, posts: [] }],
            ]);
            const owner = ownerOf(relays);

            await attach(owner, 0);
            await attach(owner, 1);

            // A socket accepted before ids named their relay, and an id naming a relay this owner never attached.
            const legacy = await owner.forwardLiveControl({ action: "reauth", callerId: "u1", connectionId: "c-alice", key: "", subscriptionId: "" });
            const forged = await owner.forwardLiveControl({ action: "reauth", callerId: "u1", connectionId: "r9.c-alice", key: "", subscriptionId: "" });

            expect([legacy?.status, forged?.status]).toStrictEqual([200, 200]);
            expect(relayAt(relays, 0).posts).toHaveLength(2);
        });

        it("delivers a publish only to the relay that answered a grant with a non-404", async () => {
            expect.assertions(3);

            const relays = new Map<number, RelayDouble>([
                [0, { down: false, posts: [] }],
                [1, { down: false, liveStatus: 404, posts: [] }],
            ]);
            const owner = ownerOf(relays);

            await attach(owner, 0);
            await attach(owner, 1);
            await grant(owner);

            await owner.forwardLiveFrame("feed", "k1", "{}");

            expect(liveFramesIn(relayAt(relays, 0))).toHaveLength(1);
            expect(liveFramesIn(relayAt(relays, 1))).toHaveLength(0);
            expect(relayAt(relays, 1).posts.map((post) => post["type"])).toStrictEqual(["relay_live_control"]);
        });

        it("does not record a relay as a grant holder when it refused the grant", async () => {
            expect.assertions(2);

            // A 403 is a refusal: the relay stored no grant, so a publish must not be forwarded to it.
            const relays = new Map<number, RelayDouble>([[0, { down: false, liveStatus: 403, posts: [] }]]);
            const owner = ownerOf(relays);

            await attach(owner, 0);
            await grant(owner);
            await owner.forwardLiveFrame("feed", "k1", "{}");

            expect(liveFramesIn(relayAt(relays, 0))).toHaveLength(0);
            expect(relayAt(relays, 0).posts.map((post) => post["type"])).toStrictEqual(["relay_live_control"]);
        });

        it("cancels the bodies of every relay answer but the winner's", async () => {
            expect.assertions(4);

            const relays = new Map<number, RelayDouble>([
                [0, { body: trackedBody(), down: false, liveStatus: 404, posts: [] }],
                [1, { body: trackedBody(), down: false, liveStatus: 200, posts: [] }],
                [2, { body: trackedBody(), down: false, liveStatus: 404, posts: [] }],
            ]);
            const owner = ownerOf(relays);

            await attach(owner, 0);
            await attach(owner, 1);
            await attach(owner, 2);

            const winner = await owner.forwardLiveControl({ action: "subscribe", callerId: "u1", connectionId: "c-alice", key: "k1", subscriptionId: "s1" });

            // The loser bodies are released off the winner's path, so wait for each cancel rather than for a tick.
            await Promise.all([relayAt(relays, 0).body?.settled, relayAt(relays, 2).body?.settled]);

            expect([relayAt(relays, 0).body?.cancelled, relayAt(relays, 2).body?.cancelled]).toStrictEqual([true, true]);
            expect(winner?.status).toBe(200);
            expect(relayAt(relays, 1).body?.cancelled).toBe(false);
            expect(winner?.bodyUsed).toBe(false);
        });

        it("resolves a grant on the first relay that answers, without waiting for a stalled one", async () => {
            expect.assertions(1);

            const relays = new Map<number, RelayDouble>([
                [0, { down: false, stalled: true, posts: [] }],
                [1, { down: false, posts: [] }],
            ]);
            const owner = ownerOf(relays);

            await attach(owner, 0);
            await attach(owner, 1);

            const response = await owner.forwardLiveControl({
                action: "subscribe",
                callerId: "u1",
                connectionId: "c-alice",
                key: "k1",
                subscriptionId: "s1",
            });

            expect(response?.status).toBe(204);
        });

        it("treats every relay as absent once its deadline passes, rather than waiting on it", async () => {
            expect.assertions(1);

            const relays = new Map<number, RelayDouble>([[0, { down: false, stalled: true, posts: [] }]]);
            const owner = ownerOf(relays);

            await attach(owner, 0);
            vi.useFakeTimers();

            try {
                const pending = owner.forwardLiveControl({ action: "subscribe", callerId: "u1", connectionId: "c-alice", key: "k1", subscriptionId: "s1" });

                await vi.advanceTimersByTimeAsync(2000);

                await expect(pending).resolves.toBeUndefined();
            } finally {
                vi.useRealTimers();
            }
        });

        it("does not record a relay as a grant holder for an OK unsubscribe", async () => {
            expect.assertions(1);

            const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);
            const owner = ownerOf(relays);

            await attach(owner, 0);
            await owner.forwardLiveControl({ action: "unsubscribe", callerId: "u1", connectionId: "c-alice", key: "k1", subscriptionId: "s1" });
            // The unsubscribe reaches relay 0 only as a holder, so drive one past it as the pending-subscribe path would.
            await (owner as unknown as { liveControlAnswer: (index: number, control: unknown) => Promise<unknown> }).liveControlAnswer(0, {
                action: "unsubscribe",
                callerId: "u1",
                connectionId: "c-alice",
                key: "k1",
                subscriptionId: "s1",
            });

            expect(database.raw("SELECT idx FROM __lunora_relay_grants")).toHaveLength(0);
        });

        it("sends an unsubscribe to a relay whose subscribe is still unanswered past the deadline", async () => {
            expect.assertions(1);

            const relays = new Map<number, RelayDouble>([
                [
                    0,
                    {
                        down: false,
                        gate: new Promise<void>(() => {
                            // Never settles: the relay never answers.
                        }),
                        posts: [],
                    },
                ],
            ]);
            const owner = ownerOf(relays);

            await attach(owner, 0);
            vi.useFakeTimers();

            try {
                const subscribed = owner.forwardLiveControl({ action: "subscribe", callerId: "u1", connectionId: "c-alice", key: "k1", subscriptionId: "s1" });

                await vi.advanceTimersByTimeAsync(2000);
                await subscribed;

                // The relay has not answered, so it is no grant holder yet, but it may still store the grant.
                const unsubscribed = owner.forwardLiveControl({
                    action: "unsubscribe",
                    callerId: "u1",
                    connectionId: "c-alice",
                    key: "k1",
                    subscriptionId: "s1",
                });

                await vi.advanceTimersByTimeAsync(2000);
                await unsubscribed;
            } finally {
                vi.useRealTimers();
            }

            const actions = relayAt(relays, 0)
                .posts.filter((post) => post["type"] === "relay_live_control")
                .map((post) => (post["control"] as { action: string }).action);

            expect(actions).toStrictEqual(["subscribe", "unsubscribe"]);
        });

        it("records a relay whose grant answer lands after the deadline, so its later publishes reach it", async () => {
            // `vi.waitFor` retries its assertion, so the count is not fixed.
            expect.hasAssertions();

            let releaseAnswer: () => void = () => undefined;
            const gate = new Promise<void>((resolve) => {
                releaseAnswer = resolve;
            });
            const relays = new Map<number, RelayDouble>([[0, { down: false, gate, posts: [] }]]);
            const owner = ownerOf(relays);

            await attach(owner, 0);
            vi.useFakeTimers();

            try {
                const pending = owner.forwardLiveControl({ action: "subscribe", callerId: "u1", connectionId: "c-alice", key: "k1", subscriptionId: "s1" });

                await vi.advanceTimersByTimeAsync(2000);

                await expect(pending).resolves.toBeUndefined();

                // The relay stores the grant only now, after the owner has already reported a miss.
                releaseAnswer();
                await vi.waitFor(() => {
                    expect(database.raw("SELECT idx FROM __lunora_relay_grants")).toHaveLength(1);
                });
            } finally {
                vi.useRealTimers();
            }

            await owner.forwardLiveFrame("feed", "k1", "{}");

            expect(liveFramesIn(relayAt(relays, 0))).toHaveLength(1);
        });

        it("still forwards to a grant holder after the owner wakes, because the holder set is durable", async () => {
            expect.assertions(1);

            const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);
            const first = ownerOf(relays);

            await attach(first, 0);
            await grant(first);

            // A fresh owner over the same SQLite is what a hibernation wake looks like.
            const woken = ownerOf(relays);

            await woken.forwardLiveFrame("feed", "k1", "{}");

            expect(liveFramesIn(relayAt(relays, 0))).toHaveLength(1);
        });

        it("forgets a relay's grants when it detaches", async () => {
            expect.assertions(1);

            const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);
            const owner = ownerOf(relays);

            await attach(owner, 0);
            await grant(owner);
            await owner.handleControl(
                new Request("https://owner.internal/_lunora/relay", {
                    body: JSON.stringify({ relayIndex: 0, type: "relay_detach" }),
                    headers: { "content-type": "application/json" },
                    method: "POST",
                }),
            );
            await attach(owner, 0);
            await owner.forwardLiveFrame("feed", "k1", "{}");

            expect(liveFramesIn(relayAt(relays, 0))).toHaveLength(0);
        });

        describe("live revoke", () => {
            const revokeCall = { key: "k1", reason: "removed", stream: "s", topic: "feed", userId: "u1" };
            const revokesIn = (relay: RelayDouble): Record<string, unknown>[] => relay.posts.filter((post) => post["type"] === "relay_live_revoke");

            it("asks every relay that holds a grant and adds up their counts, so one user's sockets on two relays both end", async () => {
                expect.assertions(3);

                const relays = new Map<number, RelayDouble>([
                    [0, { down: false, posts: [], revoked: 2 }],
                    [1, { down: false, posts: [], revoked: 1 }],
                ]);
                const owner = ownerOf(relays);

                await attach(owner, 0);
                await attach(owner, 1);
                await grant(owner);

                await expect(owner.forwardLiveRevoke(revokeCall)).resolves.toBe(3);

                expect(revokesIn(relayAt(relays, 0))).toStrictEqual([{ ...revokeCall, type: "relay_live_revoke" }]);
                expect(revokesIn(relayAt(relays, 1))).toHaveLength(1);
            });

            it("skips a relay that never held a grant", async () => {
                expect.assertions(2);

                const relays = new Map<number, RelayDouble>([
                    [0, { down: false, posts: [], revoked: 1 }],
                    // Answers 404 to the grant, as a relay does for a connection it does not hold.
                    [1, { down: false, liveStatus: 404, posts: [] }],
                ]);
                const owner = ownerOf(relays);

                await attach(owner, 0);
                await attach(owner, 1);
                await grant(owner);

                await expect(owner.forwardLiveRevoke(revokeCall)).resolves.toBe(1);

                expect(revokesIn(relayAt(relays, 1))).toStrictEqual([]);
            });

            it("answers 0 without a relay call when no relay holds a grant", async () => {
                expect.assertions(2);

                const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);
                const owner = ownerOf(relays);

                await attach(owner, 0);

                await expect(owner.forwardLiveRevoke(revokeCall)).resolves.toBe(0);

                expect(relayAt(relays, 0).posts).toStrictEqual([]);
            });

            it("rejects when a relay that holds a grant is unreachable, rather than report a count that missed it", async () => {
                expect.assertions(2);

                const relays = new Map<number, RelayDouble>([
                    [0, { down: false, posts: [], revoked: 1 }],
                    [1, { down: false, posts: [] }],
                ]);
                const owner = ownerOf(relays);

                await attach(owner, 0);
                await attach(owner, 1);
                await grant(owner);
                relayAt(relays, 1).down = true;

                await expect(owner.forwardLiveRevoke(revokeCall)).rejects.toThrow("did not confirm");

                // The reachable relay was still asked: one down relay does not leave the others standing.
                expect(revokesIn(relayAt(relays, 0))).toHaveLength(1);
            });

            it("rejects when a relay answers with an error status", async () => {
                expect.assertions(1);

                const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);
                const owner = ownerOf(relays);

                await attach(owner, 0);
                await grant(owner);
                relayAt(relays, 0).revokeStatus = 500;

                await expect(owner.forwardLiveRevoke(revokeCall)).rejects.toThrow("did not confirm");
            });

            it("rejects, rather than wait for ever, when a relay holding a grant never answers", async () => {
                expect.assertions(1);

                const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);
                const owner = ownerOf(relays);

                await attach(owner, 0);
                await grant(owner);
                relayAt(relays, 0).stalled = true;

                vi.useFakeTimers();

                try {
                    await Promise.all([expect(owner.forwardLiveRevoke(revokeCall)).rejects.toThrow("did not confirm"), vi.advanceTimersByTimeAsync(2000)]);
                } finally {
                    vi.useRealTimers();
                }
            });

            it("releases the body of an answer that lands after the deadline", async () => {
                expect.assertions(2);

                const body = trackedBody();
                const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);
                const owner = ownerOf(relays);

                await attach(owner, 0);
                await grant(owner);

                let releaseAnswer: () => void = () => undefined;
                const late = relayAt(relays, 0);

                late.body = body;
                late.gate = new Promise<void>((resolve) => {
                    releaseAnswer = resolve;
                });

                vi.useFakeTimers();

                try {
                    await Promise.all([expect(owner.forwardLiveRevoke(revokeCall)).rejects.toThrow("did not confirm"), vi.advanceTimersByTimeAsync(2000)]);
                } finally {
                    vi.useRealTimers();
                }

                // The relay answers only now, past the deadline: nobody reads it, so the owner must cancel it.
                releaseAnswer();
                await body.settled;

                expect(body.cancelled).toBe(true);
            });

            it("reaches a relay whose first grant is still in flight, since it may store the grant after the revoke", async () => {
                expect.assertions(1);

                const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [], revoked: 1 }]]);
                const owner = ownerOf(relays);

                await attach(owner, 0);

                let releaseAnswer: () => void = () => undefined;

                relayAt(relays, 0).gate = new Promise<void>((resolve) => {
                    releaseAnswer = resolve;
                });

                const subscribing = owner.forwardLiveControl({ action: "subscribe", callerId: "u1", connectionId: "c-alice", key: "k1", subscriptionId: "s1" });
                const revoking = owner.forwardLiveRevoke(revokeCall);

                releaseAnswer();
                await subscribing;

                await expect(revoking).resolves.toBe(1);
            });

            it("still asks a relay whose first grant was stored but whose answer never reached the owner", async () => {
                expect.assertions(2);

                const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [], revoked: 1 }]]);
                const owner = ownerOf(relays);

                await attach(owner, 0);

                // The relay stores the grant, but the owner sees only a dropped request.
                relayAt(relays, 0).down = true;
                await owner.forwardLiveControl({ action: "subscribe", callerId: "u1", connectionId: "c-alice", key: "k1", subscriptionId: "s1" });
                relayAt(relays, 0).down = false;

                await expect(owner.forwardLiveRevoke(revokeCall)).resolves.toBe(1);
                expect(revokesIn(relayAt(relays, 0))).toHaveLength(1);
            });

            it("does not wait on an unreachable relay that the connection id rules out as the holder", async () => {
                expect.assertions(2);

                const relays = new Map<number, RelayDouble>([
                    [0, { down: false, posts: [], revoked: 1 }],
                    [1, { down: false, posts: [] }],
                ]);
                const owner = ownerOf(relays);

                await attach(owner, 0);
                await attach(owner, 1);

                // The socket lives on relay 0, so relay 1 failing the fan-out says nothing about a grant it cannot hold.
                relayAt(relays, 1).down = true;
                await grant(owner, "r0.c-alice");
                relayAt(relays, 1).down = false;

                await expect(owner.forwardLiveRevoke(revokeCall)).resolves.toBe(1);
                expect(revokesIn(relayAt(relays, 1))).toHaveLength(0);
            });
        });

        it("refuses a subscribe that the owner sent before an unsubscribe the relay already applied", async () => {
            expect.assertions(2);

            // The relay never answers, so the owner's subscribe passes its deadline without an answer, as a slow relay does.
            const relays = new Map<number, RelayDouble>([
                [
                    0,
                    {
                        down: false,
                        gate: new Promise<void>(() => {
                            // Never settles: the relay never answers.
                        }),
                        posts: [],
                    },
                ],
            ]);
            const owner = ownerOf(relays);

            await attach(owner, 0);
            vi.useFakeTimers();

            try {
                const subscribed = owner.forwardLiveControl({ action: "subscribe", callerId: "u1", connectionId: "c-alice", key: "k1", subscriptionId: "s1" });

                await vi.advanceTimersByTimeAsync(2000);
                await subscribed;

                const unsubscribed = owner.forwardLiveControl({
                    action: "unsubscribe",
                    callerId: "u1",
                    connectionId: "c-alice",
                    key: "k1",
                    subscriptionId: "s1",
                });

                await vi.advanceTimersByTimeAsync(2000);
                await unsubscribed;
            } finally {
                vi.useRealTimers();
            }

            // The relay receives the two captured frames in the reverse order: the unsubscribe first, then the late subscribe.
            const [subscribeFrame, unsubscribeFrame] = relayAt(relays, 0).posts.filter((post) => post["type"] === "relay_live_control");
            const liveControl = vi.fn<(control: unknown) => Promise<Response>>(() => Promise.resolve(new Response(undefined, { status: 200 })));
            const member = memberOf({
                doName: () => `${OWNER_KEY}::relay::0`,
                env: () => {
                    return {};
                },
                getWebSockets: () => [],
                liveControl,
                readAttachment: () => {
                    return {};
                },
                shardBinding: () => "SHARD",
                shardJurisdiction: () => undefined,
                sql: () => database.sql,
                dropIfLapsed: () => false,
            } as unknown as RelayHost);

            await deliver(member, JSON.stringify(unsubscribeFrame));

            const lateSubscribe = await deliver(member, JSON.stringify(subscribeFrame));

            expect(lateSubscribe.status).toBe(409);
            expect(liveControl).toHaveBeenCalledTimes(1);
        });
    });

    describe("a relay applying a forwarded live revoke", () => {
        const relayHost = (liveRevoke: RelayHost["liveRevoke"]): RelayHost =>
            ({
                doName: () => `${OWNER_KEY}::relay::0`,
                env: () => {
                    return {};
                },
                getWebSockets: () => [],
                liveRevoke,
                readAttachment: () => {
                    return {};
                },
                shardBinding: () => "SHARD",
                shardJurisdiction: () => undefined,
                sql: () => database.sql,
            }) as unknown as RelayHost;
        const frame = (overrides: Record<string, unknown> = {}): string =>
            JSON.stringify({ key: "k1", reason: "removed", stream: "s", topic: "feed", type: "relay_live_revoke", userId: "u1", ...overrides });

        it("ends the grants on its own sockets and answers how many ended", async () => {
            expect.assertions(3);

            const liveRevoke = vi.fn<RelayHost["liveRevoke"]>(() => 2);
            const response = await deliver(memberOf(relayHost(liveRevoke)), frame());

            expect(response.status).toBe(200);
            await expect(response.json()).resolves.toStrictEqual({ revoked: 2 });
            expect(liveRevoke).toHaveBeenCalledWith({ key: "k1", reason: "removed", stream: "s", topic: "feed", userId: "u1" });
        });

        it("refuses a revoke that names no user, rather than end every anonymous socket's grant", async () => {
            expect.assertions(2);

            const liveRevoke = vi.fn<RelayHost["liveRevoke"]>(() => 9);
            const response = await deliver(memberOf(relayHost(liveRevoke)), frame({ userId: "" }));

            expect(response.status).toBe(400);
            expect(liveRevoke).not.toHaveBeenCalled();
        });
    });

    describe("relay live control records", () => {
        const memberWithLiveControl = (): RelayMember =>
            memberOf({
                doName: () => `${OWNER_KEY}::relay::0`,
                env: () => {
                    return {};
                },
                getWebSockets: () => [],
                liveControl: () => Promise.resolve(new Response(undefined, { status: 200 })),
                readAttachment: () => {
                    return {};
                },
                shardBinding: () => "SHARD",
                shardJurisdiction: () => undefined,
                sql: () => database.sql,
            } as unknown as RelayHost);
        const control = (action: string, subscriptionId: string, seq: number): string =>
            JSON.stringify({ control: { action, callerId: "u1", connectionId: "c1", key: "k1", seq, subscriptionId }, type: "relay_live_control" });

        it("prunes records older than the late-frame window, so a long-lived socket holds only its recent calls", async () => {
            expect.assertions(1);

            const member = memberWithLiveControl();

            vi.useFakeTimers();

            try {
                // A long-lived socket that subscribes and unsubscribes 200 distinct subscriptions.
                for (let index = 0; index < 200; index += 1) {
                    // eslint-disable-next-line no-await-in-loop -- each call is applied in order, as the owner sends them
                    await deliver(member, control("unsubscribe", `s${String(index)}`, index + 1));
                }

                vi.advanceTimersByTime(31_000);
                await deliver(member, control("subscribe", "fresh", 1000));
            } finally {
                vi.useRealTimers();
            }

            const records = (member as unknown as { liveControlSeqs: Map<string, unknown> }).liveControlSeqs;

            expect(records.size).toBe(1);
        });

        it("expires an idle socket's records when another connection's call arrives", async () => {
            expect.assertions(1);

            const member = memberWithLiveControl();
            const otherConnection = JSON.stringify({
                control: { action: "subscribe", callerId: "u2", connectionId: "c2", key: "k1", seq: 5000, subscriptionId: "x" },
                type: "relay_live_control",
            });

            vi.useFakeTimers();

            try {
                for (let index = 0; index < 50; index += 1) {
                    // eslint-disable-next-line no-await-in-loop -- applied in order, as the owner sends them
                    await deliver(member, control("unsubscribe", `s${String(index)}`, index + 1));
                }

                // c1 goes quiet; only c2 sends anything after the window.
                vi.advanceTimersByTime(31_000);
                await deliver(member, otherConnection);
            } finally {
                vi.useRealTimers();
            }

            expect((member as unknown as { liveControlSeqs: Map<string, unknown> }).liveControlSeqs.size).toBe(1);
        });

        it("refuses a late call within the window even after many other subscriptions' calls, and admits a delayed first call", async () => {
            expect.assertions(2);

            const member = memberWithLiveControl();

            await deliver(member, control("unsubscribe", "a", 100));

            for (let index = 0; index < 100; index += 1) {
                // eslint-disable-next-line no-await-in-loop -- applied in order, as the owner sends them
                await deliver(member, control("unsubscribe", `s${String(index)}`, 101 + index));
            }

            // A's delayed subscribe, stamped before its unsubscribe, is still refused...
            const late = await deliver(member, control("subscribe", "a", 50));
            // ...while another subscription's delayed first call, superseded by nothing, still applies.
            const first = await deliver(member, control("subscribe", "b", 60));

            expect(late.status).toBe(409);
            expect(first.status).toBe(200);
        });
    });

    describe("relay announce", () => {
        const announcingRelay = (status: number): RelayMember => {
            const owner = { fetch: () => Promise.resolve(new Response(undefined, { status })) };

            return memberOf({
                doName: () => `${OWNER_KEY}::relay::0`,
                env: () => {
                    return { SHARD: { get: () => owner, getByName: () => owner, idFromName: (id: string) => id } };
                },
                shardBinding: () => "SHARD",
                shardJurisdiction: () => undefined,
                sql: () => database.sql,
                dropIfLapsed: () => false,
            } as unknown as RelayHost);
        };

        /** The `type` of a control frame posted to the owner, read from its JSON body. */
        const frameType = (init: RequestInit | undefined): string => (typeof init?.body === "string" ? (JSON.parse(init.body) as { type: string }).type : "");

        it("reports a failed attach, so the connect handler does not advertise the socket as grant-ready", async () => {
            expect.assertions(1);

            await expect(announcingRelay(503).announce()).resolves.toBe(false);
        });

        it("reports a successful attach, and a later announce is a no-op that still reports success", async () => {
            expect.assertions(2);

            const relay = announcingRelay(200);

            await expect(relay.announce()).resolves.toBe(true);
            await expect(relay.announce()).resolves.toBe(true);
        });

        it("re-attaches after a drain, even when the attach begun before it answers late", async () => {
            expect.assertions(3);

            // Each attach is held until the test answers it, so the drain can land while it is in flight.
            const answers: ((response: Response) => void)[] = [];
            const owner = {
                fetch: (_url: string, init?: RequestInit) => {
                    if (frameType(init) !== "relay_attach") {
                        return Promise.resolve(new Response());
                    }

                    return new Promise<Response>((resolve) => {
                        answers.push(resolve);
                    });
                },
            };
            const link = memberOf({
                doName: () => `${OWNER_KEY}::relay::0`,
                env: () => {
                    return { SHARD: { get: () => owner, getByName: () => owner, idFromName: (id: string) => id } };
                },
                getWebSockets: () => [],
                shardBinding: () => "SHARD",
                shardJurisdiction: () => undefined,
                sql: () => database.sql,
                dropIfLapsed: () => false,
            } as unknown as RelayHost);

            const first = link.announce();

            // The last socket closes while the attach is held; the drain's detach waits for the attach's answer.
            await vi.waitFor(() => {
                if (answers.length !== 1) {
                    throw new Error("the first attach has not been sent yet");
                }
            });

            const drained = link.announceDrain({} as ShardSocketLike);

            answers[0]!(new Response());
            await first;
            await drained;

            // The next socket must attach again rather than trust a latch the drain already cleared.
            const second = link.announce();

            await vi.waitFor(() => {
                if (answers.length !== 2) {
                    throw new Error("the second attach has not been sent yet");
                }
            });

            expect(answers).toHaveLength(2);

            answers[1]!(new Response());

            await expect(second).resolves.toBe(true);
            await expect(link.announce()).resolves.toBe(true);
        });

        it("lets a reconnecting socket attach when the drain's detach is never answered", async () => {
            expect.assertions(2);

            const sent: string[] = [];
            const owner = {
                fetch: (_url: string, init?: RequestInit) => {
                    const type = frameType(init);

                    sent.push(type);

                    if (type === "relay_detach") {
                        return new Promise<Response>(() => {
                            // The owner never answers the detach.
                        });
                    }

                    return Promise.resolve(new Response());
                },
            };
            const link = memberOf({
                doName: () => `${OWNER_KEY}::relay::0`,
                env: () => {
                    return { SHARD: { get: () => owner, getByName: () => owner, idFromName: (id: string) => id } };
                },
                getWebSockets: () => [],
                shardBinding: () => "SHARD",
                shardJurisdiction: () => undefined,
                sql: () => database.sql,
                dropIfLapsed: () => false,
            } as unknown as RelayHost);

            vi.useFakeTimers();

            try {
                const drained = link.announceDrain({} as ShardSocketLike);
                const attached = link.announce();

                await vi.advanceTimersByTimeAsync(2000);
                await drained;

                await expect(attached).resolves.toBe(true);
                expect(sent).toStrictEqual(["relay_detach", "relay_attach"]);
            } finally {
                vi.useRealTimers();
            }
        });

        it("orders a second drain's detach behind the first", async () => {
            expect.assertions(2);

            const sent: string[] = [];
            const detaches: ((response: Response) => void)[] = [];
            const owner = {
                fetch: (_url: string, init?: RequestInit) => {
                    const type = frameType(init);

                    sent.push(type);

                    if (type === "relay_detach") {
                        return new Promise<Response>((resolve) => {
                            detaches.push(resolve);
                        });
                    }

                    return Promise.resolve(new Response());
                },
            };
            const link = memberOf({
                doName: () => `${OWNER_KEY}::relay::0`,
                env: () => {
                    return { SHARD: { get: () => owner, getByName: () => owner, idFromName: (id: string) => id } };
                },
                getWebSockets: () => [],
                shardBinding: () => "SHARD",
                shardJurisdiction: () => undefined,
                sql: () => database.sql,
                dropIfLapsed: () => false,
            } as unknown as RelayHost);

            // Two close handlers both find no socket left.
            const first = link.announceDrain({} as ShardSocketLike);
            const second = link.announceDrain({} as ShardSocketLike);

            await vi.waitFor(() => {
                if (detaches.length === 0) {
                    throw new Error("the first detach has not been sent yet");
                }
            });
            await new Promise((resolve) => {
                setImmediate(resolve);
            });

            expect(sent).toStrictEqual(["relay_detach"]);

            detaches[0]?.(new Response());
            await vi.waitFor(() => {
                if (detaches.length < 2) {
                    throw new Error("the second detach has not been sent yet");
                }
            });
            detaches[1]?.(new Response());
            await Promise.all([first, second]);

            expect(sent).toStrictEqual(["relay_detach", "relay_detach"]);
        });

        it("gives up on an attach the owner never answers, so later sockets are not held behind it", async () => {
            expect.assertions(2);

            const sent: string[] = [];
            const owner = {
                fetch: (_url: string, init?: RequestInit) => {
                    sent.push(frameType(init));

                    return new Promise<Response>(() => {
                        // The owner never answers.
                    });
                },
            };
            const link = memberOf({
                doName: () => `${OWNER_KEY}::relay::0`,
                env: () => {
                    return { SHARD: { get: () => owner, getByName: () => owner, idFromName: (id: string) => id } };
                },
                getWebSockets: () => [],
                shardBinding: () => "SHARD",
                shardJurisdiction: () => undefined,
                sql: () => database.sql,
                dropIfLapsed: () => false,
            } as unknown as RelayHost);

            vi.useFakeTimers();

            try {
                const first = link.announce();

                await vi.advanceTimersByTimeAsync(2000);

                await expect(first).resolves.toBe(false);

                // The next socket attaches afresh instead of waiting on the stalled one.
                const second = link.announce();

                await vi.advanceTimersByTimeAsync(2000);
                await second;

                expect(sent).toStrictEqual(["relay_attach", "relay_attach"]);
            } finally {
                vi.useRealTimers();
            }
        });

        it("sends a drain's detach only after an attach already in flight has been answered", async () => {
            expect.assertions(2);

            const sent: string[] = [];
            const attach: { answer?: (response: Response) => void } = {};
            const owner = {
                fetch: (_url: string, init?: RequestInit) => {
                    const type = frameType(init);

                    sent.push(type);

                    if (type === "relay_attach") {
                        return new Promise<Response>((resolve) => {
                            attach.answer = resolve;
                        });
                    }

                    return Promise.resolve(new Response());
                },
            };
            const link = memberOf({
                doName: () => `${OWNER_KEY}::relay::0`,
                env: () => {
                    return { SHARD: { get: () => owner, getByName: () => owner, idFromName: (id: string) => id } };
                },
                getWebSockets: () => [],
                shardBinding: () => "SHARD",
                shardJurisdiction: () => undefined,
                sql: () => database.sql,
                dropIfLapsed: () => false,
            } as unknown as RelayHost);

            const attached = link.announce();

            await vi.waitFor(() => {
                if (!sent.includes("relay_attach")) {
                    throw new Error("the attach has not been sent yet");
                }
            });

            // The last socket closes while the attach is still unanswered.
            const drained = link.announceDrain({} as ShardSocketLike);

            await new Promise((resolve) => {
                setImmediate(resolve);
            });

            expect(sent).toStrictEqual(["relay_attach"]);

            attach.answer?.(new Response());
            await attached;
            await drained;

            expect(sent).toStrictEqual(["relay_attach", "relay_detach"]);
        });

        it("sends an attach that follows a drain only after the owner has answered the drain's detach", async () => {
            expect.assertions(2);

            // The detach is held, so a socket can arrive while the owner has not yet dropped the relay.
            const sent: string[] = [];
            const detach: { answer?: (response: Response) => void } = {};
            const owner = {
                fetch: (_url: string, init?: RequestInit) => {
                    const type = frameType(init);

                    sent.push(type);

                    if (type === "relay_detach") {
                        return new Promise<Response>((resolve) => {
                            detach.answer = resolve;
                        });
                    }

                    return Promise.resolve(new Response());
                },
            };
            const link = memberOf({
                doName: () => `${OWNER_KEY}::relay::0`,
                env: () => {
                    return { SHARD: { get: () => owner, getByName: () => owner, idFromName: (id: string) => id } };
                },
                getWebSockets: () => [],
                shardBinding: () => "SHARD",
                shardJurisdiction: () => undefined,
                sql: () => database.sql,
                dropIfLapsed: () => false,
            } as unknown as RelayHost);

            const drained = link.announceDrain({} as ShardSocketLike);

            await vi.waitFor(() => {
                if (!sent.includes("relay_detach")) {
                    throw new Error("the detach has not been sent yet");
                }
            });

            const attached = link.announce();

            // Give a wrongly ordered attach every chance to go out first.
            await new Promise((resolve) => {
                setImmediate(resolve);
            });

            expect(sent).toStrictEqual(["relay_detach"]);

            detach.answer?.(new Response());
            await drained;
            await attached;

            expect(sent).toStrictEqual(["relay_detach", "relay_attach"]);
        });

        it("refuses a detach that lands after the relay's next attach, so the owner keeps a relay with live sockets", async () => {
            expect.assertions(2);

            // The relay's frames to its owner, in the order the relay sent them.
            const sent: string[] = [];
            const ownerStub = {
                fetch: (_url: string, init?: RequestInit) => {
                    sent.push(typeof init?.body === "string" ? init.body : "");

                    // The detach is never answered in time, so the drain gives up on it and the next socket attaches again.
                    return frameType(init) === "relay_detach"
                        ? new Promise<Response>(() => {
                              // Never settles: the owner is slow past the deadline.
                          })
                        : Promise.resolve(new Response(undefined, { status: 204 }));
                },
            };
            const link = memberOf({
                doName: () => `${OWNER_KEY}::relay::0`,
                env: () => {
                    return { SHARD: { get: () => ownerStub, getByName: () => ownerStub, idFromName: (id: string) => id } };
                },
                getWebSockets: () => [],
                readAttachment: () => {
                    return {};
                },
                shardBinding: () => "SHARD",
                shardJurisdiction: () => undefined,
                sql: () => database.sql,
                dropIfLapsed: () => false,
            } as unknown as RelayHost);
            const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);

            vi.useFakeTimers();

            try {
                await link.announce();

                const drained = link.announceDrain({} as ShardSocketLike);

                await vi.advanceTimersByTimeAsync(2000);
                await drained;
                await link.announce();
            } finally {
                vi.useRealTimers();
            }

            const [firstAttach, lateDetach, secondAttach] = sent;

            // The owner sees the attach, then the second attach, and only then the detach that was held back.
            const { owner } = ownerFor(database.sql, relays);

            await deliver(owner, firstAttach ?? "");
            await deliver(owner, secondAttach ?? "");

            // A fresh owner over the same SQLite is what a hibernation wake looks like, so the sequence must be durable.
            const woken = ownerFor(database.sql, relays).owner;
            const lateResponse = await deliver(woken, lateDetach ?? "");

            expect(lateResponse.status).toBe(409);

            await woken.forwardWhisper("feed", "{}");

            expect(relayAt(relays, 0).posts.map((post) => post["type"])).toContain("relay_frame");
        });

        it("drops a relay that answers a forwarded frame as idle, so a stale registration heals", async () => {
            expect.assertions(1);

            // A late attach left relay 0 registered after its last socket closed: it answers forwarded frames as idle.
            const relays = new Map<number, RelayDouble>([[0, { down: false, frameStatus: 410, posts: [] }]]);
            const { owner } = ownerFor(database.sql, relays);

            await deliver(owner, JSON.stringify({ relayIndex: 0, seq: 1_000_000, type: "relay_attach" }));
            await owner.forwardWhisper("feed", "{}");
            await owner.forwardWhisper("feed", "{}");

            // The first forward finds it idle and drops it; the second no longer reaches it.
            expect(relayAt(relays, 0).posts.filter((post) => post["type"] === "relay_frame")).toHaveLength(1);
        });

        it("keeps a relay whose attach lands while its idle answer is in flight", async () => {
            expect.assertions(1);

            let release: () => void = () => undefined;
            const gate = new Promise<void>((resolve) => {
                release = resolve;
            });
            const relays = new Map<number, RelayDouble>([[0, { down: false, frameStatus: 410, gate, posts: [] }]]);
            const { owner } = ownerFor(database.sql, relays);

            await deliver(owner, JSON.stringify({ relayIndex: 0, seq: 1_000_000, type: "relay_attach" }));

            const forwarded = owner.forwardWhisper("feed", "{}");

            // A socket attaches on the relay before its idle answer to that frame arrives.
            await deliver(owner, JSON.stringify({ relayIndex: 0, seq: 2_000_000, type: "relay_attach" }));
            release();
            await forwarded;

            relayAt(relays, 0).frameStatus = 204;
            await owner.forwardWhisper("feed", "{}");

            expect(relayAt(relays, 0).posts.filter((post) => post["type"] === "relay_frame")).toHaveLength(2);
        });

        it("answers a forwarded frame as idle once a relay has no sockets", async () => {
            expect.assertions(1);

            const member = memberOf({
                doName: () => `${OWNER_KEY}::relay::0`,
                env: () => {
                    return {};
                },
                getWebSockets: () => [],
                shardBinding: () => "SHARD",
                shardJurisdiction: () => undefined,
                sql: () => database.sql,
                dropIfLapsed: () => false,
            } as unknown as RelayHost);

            const response = await deliver(member, JSON.stringify({ frame: "{}", topic: "feed", type: "relay_frame" }));

            expect(response.status).toBe(410);
        });

        it("applies an attach whose sequence fell below the owner's mark, so a woken relay is not stranded", async () => {
            expect.assertions(2);

            const relays = new Map<number, RelayDouble>([[0, { down: false, posts: [] }]]);
            const { owner } = ownerFor(database.sql, relays);
            const frame = (type: string, seq: number): string => JSON.stringify({ relayIndex: 0, seq, type });

            await deliver(owner, frame("relay_attach", 2_000_000));
            await deliver(owner, frame("relay_detach", 3_000_000));

            // The relay woke with a clock behind the owner's mark: its attach still registers it.
            const reattach = await deliver(owner, frame("relay_attach", 1_000_000));

            expect(reattach.status).toBe(204);

            await owner.forwardWhisper("feed", "{}");

            expect(relayAt(relays, 0).posts.map((post) => post["type"])).toContain("relay_frame");
        });
    });
});

describe("owner relay binding read-back", () => {
    /** An owner over a host with no live binding, whose SQL answers through `exec`. */
    const ownerReading = (exec: (query: string) => unknown[]): { bindingName: () => string | undefined; resendOwedChanges: () => Promise<boolean> } => {
        const link = createRelayLink({
            doName: () => OWNER_KEY,
            env: () => {
                return {};
            },
            shardJurisdiction: () => undefined,
            shardBinding: () => "",
            sql: () => {
                return {
                    exec: (query: string) => {
                        return { toArray: () => exec(query) };
                    },
                };
            },
        } as unknown as RelayHost);

        if (!(link instanceof OwnerRelay)) {
            throw new TypeError("expected an owner link for an un-suffixed DO name");
        }

        // `bindingName` is protected; the read-back is the behaviour under test.
        return link as unknown as { bindingName: () => string | undefined; resendOwedChanges: () => Promise<boolean> };
    };

    it("has the alarm try again while the binding cannot be read, and not once it is known to be absent", async () => {
        expect.assertions(2);

        let failNext = true;
        const owner = ownerReading(() => {
            if (failNext) {
                failNext = false;

                throw new Error("SQLITE_BUSY");
            }

            return [];
        });

        await expect(owner.resendOwedChanges()).resolves.toBe(true);
        await expect(owner.resendOwedChanges()).resolves.toBe(false);
    });

    it("reads the recorded binding again after a read that failed", () => {
        expect.assertions(2);

        let failNext = true;
        const owner = ownerReading((query) => {
            if (failNext) {
                failNext = false;

                throw new Error("SQLITE_BUSY");
            }

            return query.includes("sqlite_master") ? [{ 1: 1 }] : [{ binding: "SHARD" }];
        });

        expect(owner.bindingName()).toBeUndefined();
        expect(owner.bindingName()).toBe("SHARD");
    });

    it("reads once per wake when nothing was ever recorded", () => {
        expect.assertions(2);

        let reads = 0;
        const owner = ownerReading(() => {
            reads += 1;

            return [];
        });

        owner.bindingName();
        owner.bindingName();

        expect(owner.bindingName()).toBeUndefined();
        expect(reads).toBe(1);
    });
});
