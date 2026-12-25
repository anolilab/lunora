import type { RelayHost, ShardSocketLike, SocketAttachment, SubscriptionIdentity } from "@lunora/shard-engine";
import { createRelayLink } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import createSqliteExec from "../../shard-engine/__tests__/_helpers/node-sqlite";
import { composeShapeReadWhere, definePolicies, definePolicy, defineShape, rls, v } from "../src/index";

/**
 * Drives the real owner seed -> cohort register -> multicast -> relay delivery path with a `resolveShape` that is the
 * emitted body (codegen/src/emit/shard-shapes.ts): ctx readers fire `onCallerRead`, and the shape's own read policies go
 * through the REAL `composeShapeReadWhere`, which reports the caller read itself because a policy receives the caller's
 * auth. A shape governed by a read policy must therefore never be multicast to a cohort of relay-held sockets.
 */
type Row = { id: string; published: boolean; room: string; seq: number };

// The documented pattern: roles derived on the identity claim, read by a shape-named policy (a denylist-style narrowing).
const guard = rls(
    definePolicies([
        definePolicy({
            on: "read",
            table: "docs",
            when: ({ auth }) => (auth.roles.includes("restricted") ? { published: true } : true),
        }),
    ]),
);

const policyShape = defineShape({
    args: { room: v.string() },
    table: "docs",
    use: [guard],
    where: (_ctx, args) => {
        return { room: args.room };
    },
});
// Same narrowing written in the shape's where via ctx.auth, which the ctx getters report as a caller read.
const whereShape = defineShape({
    args: { room: v.string() },
    table: "docs",
    use: [],
    where: (ctx, args) => {
        const roles = (ctx as { auth: { identity?: { roles?: string[] } } }).auth.identity?.roles ?? [];

        return roles.includes("restricted") ? { AND: [{ room: args.room }, { published: true }] } : { room: args.room };
    },
});
// No read policy on the table and a caller-independent where: stays on the multicast path.
const plainShape = defineShape({
    args: { room: v.string() },
    table: "docs",
    use: [],
    where: (_ctx, args) => {
        return { room: args.room };
    },
});
const SHAPES: Record<string, typeof policyShape> = { docsByPolicy: policyShape, docsByWhere: whereShape, docsPlain: plainShape };

const matches = (where: unknown, row: Row): boolean => {
    const w = where as Record<string, unknown>;

    if (Array.isArray(w["AND"])) {
        return (w["AND"] as unknown[]).every((part) => matches(part, row));
    }

    return Object.entries(w).every(([key, value]) => (row as unknown as Record<string, unknown>)[key] === value);
};

const OWNER = "room-1";
const RESTRICTED = { identity: { roles: ["restricted"] }, userId: "u-restricted" };

describe("relay delivery of a shape governed by a read policy", () => {
    let database: ReturnType<typeof createSqliteExec>;

    beforeEach(() => {
        database = createSqliteExec();
    });

    afterEach(() => {
        database.close();
    });

    const ownerFor = (sql: ReturnType<typeof createSqliteExec>["sql"], rows: Row[], posts: Record<string, unknown>[], policyTables: string[] = []) => {
        const stub = {
            fetch: (_url: string, init?: { body?: string }) => {
                posts.push(JSON.parse(init?.body ?? "{}") as Record<string, unknown>);

                return Promise.resolve(new Response(null, { status: 204 }));
            },
        };
        const host = {
            buildShapeDiff: (resolved: { effectiveWhere: unknown }, from: number, to: number) =>
                rows
                    .filter((row) => row.seq > from && row.seq <= to && matches(resolved.effectiveWhere, row))
                    .map((row) => {
                        return { key: row.id, op: "upsert", table: "docs", value: { ...row } };
                    }),
            computeOpLogShapeSeed: (_request: unknown, resolved: { effectiveWhere: unknown }) => {
                return {
                    baseCheckpoint: undefined,
                    cursor: 5,
                    epoch: "e1",
                    rowsPatch: rows
                        .filter((row) => row.seq <= 5 && matches(resolved.effectiveWhere, row))
                        .map((row) => {
                            return { key: row.id, op: "upsert", table: "docs", value: { ...row } };
                        }),
                };
            },
            currentCdcEpoch: () => "e1",
            deliverWhisperLocal: () => 0,
            doName: () => OWNER,
            dropIfLapsed: () => false,
            env: () => {
                return { SHARD: { get: () => stub, getByName: () => stub, idFromName: (id: string) => id } };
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
            // Mirrors the emitted resolveShape body.
            resolveShape: (name: string, args: Record<string, unknown>, identity?: SubscriptionIdentity) => {
                const shape = SHAPES[name];

                if (shape === undefined) {
                    return undefined;
                }

                const auth = {
                    get identity() {
                        identity?.onCallerRead?.();

                        return identity?.identity;
                    },
                    get userId() {
                        identity?.onCallerRead?.();

                        return identity?.userId;
                    },
                };
                const ctx = { auth };
                const shapeWhere = shape.compileWhere(ctx, args, {});
                const effectiveWhere = composeShapeReadWhere(shape.rlsRegistry, {
                    ctx,
                    identity: identity?.identity ?? null,
                    onCallerRead: identity?.onCallerRead,
                    rlsRequired: false,
                    shapeWhere,
                    softDeleteField: undefined,
                    table: "docs",
                    tablePublic: false,
                    userId: identity?.userId ?? null,
                });

                return { effectiveWhere, global: false, table: "docs" };
            },
            rlsMetadata: () => {
                return {
                    policies: policyTables.map((table) => {
                        return { file: "x.ts", on: "read", procedure: "p", table };
                    }),
                    roles: [],
                };
            },
            shapeCheckpointKey: () => undefined,
            shardBinding: () => "SHARD",
            shardJurisdiction: () => undefined,
            sql: () => sql,
        } as unknown as RelayHost;
        const owner = createRelayLink(host);

        if (owner === undefined) {
            throw new Error("no owner link");
        }

        return owner;
    };

    const subscribe = async (owner: NonNullable<ReturnType<typeof createRelayLink>>, name: string) => {
        const response = await owner.handleControl(
            new Request("https://owner.internal/_lunora/relay", {
                body: JSON.stringify({
                    args: { room: "r1" },
                    connectionId: "c-restricted",
                    name,
                    relayIndex: 0,
                    subId: "s1",
                    type: "relay_shape_subscribe",
                    ...RESTRICTED,
                }),
                headers: { "content-type": "application/json" },
                method: "POST",
            }),
        );

        const body: { cursor?: number; frames?: string[] } = await response.json();

        return body;
    };

    const relayDeliver = async (pokeBody: Record<string, unknown>, name: string, memoCursor: number): Promise<string[]> => {
        const frames: string[] = [];
        const socket = { send: (frame: string) => frames.push(frame) } as unknown as ShardSocketLike;
        const attachment: SocketAttachment = {
            connectionId: "c-restricted",
            identity: RESTRICTED.identity,
            shapes: { s1: { args: { room: "r1" }, name } },
            subs: {},
            userId: RESTRICTED.userId,
        };
        const ownerStub = { fetch: () => Promise.resolve(Response.json({ cursor: memoCursor, epoch: "e1", frames: ["seed"] })) };
        const host = {
            currentCdcEpoch: () => "e1",
            deliverWhisperLocal: () => 0,
            doName: () => `${OWNER}::relay::0`,
            dropIfLapsed: () => false,
            env: () => {
                return { SHARD: { get: () => ownerStub, getByName: () => ownerStub, idFromName: (id: string) => id } };
            },
            getWebSockets: () => [socket],
            nextPokeId: () => "poke-1",
            readAttachment: () => attachment,
            recordShapePokeFanout: () => {},
            shapeCheckpointKey: () => undefined,
            shardBinding: () => "SHARD",
            shardJurisdiction: () => undefined,
            sql: () => database.sql,
        } as unknown as RelayHost;
        const relay = createRelayLink(host);

        if (relay === undefined) {
            throw new Error("no relay link");
        }

        await relay.seedRelayShape(socket, "s1", { args: { room: "r1" }, name }, {});
        await relay.handleControl(
            new Request("https://relay.internal/_lunora/relay", {
                body: JSON.stringify(pokeBody),
                headers: { "content-type": "application/json" },
                method: "POST",
            }),
        );

        return frames.filter((frame) => frame !== "seed");
    };

    const run = async (name: string, policyTables: string[] = []) => {
        const rows: Row[] = [
            { id: "pub0", published: true, room: "r1", seq: 1 },
            { id: "draft0", published: false, room: "r1", seq: 2 },
        ];
        const posts: Record<string, unknown>[] = [];
        const owner = ownerFor(database.sql, rows, posts, policyTables);
        const seed = await subscribe(owner, name);

        rows.push({ id: "draft1", published: false, room: "r1", seq: 10 });
        await owner.onFlush(new Set(["docs"]), 10);

        const poke = posts.find((post) => post["type"] === "relay_shape_poke");
        const delivered = poke === undefined ? [] : await relayDeliver(poke, name, seed.cursor ?? 5);

        return { delivered, poke, seed };
    };

    it("routes a policy-governed shape per socket so a restricted socket never receives a draft", async () => {
        expect.assertions(4);

        const { delivered, poke, seed } = await run("docsByPolicy");

        expect(JSON.stringify(seed.frames)).toContain("pub0");
        expect(JSON.stringify(seed.frames)).not.toContain("draft0");
        // Per-socket proxy: the diff is computed under the restricted identity, so a draft yields no cohort poke.
        expect(poke === undefined || poke["targetConnectionId"] === "c-restricted").toBe(true);
        expect(delivered.join("\n")).not.toContain("draft1");
    });

    it("keeps the cohort multicast for a shape with no read policy and a caller-independent where", async () => {
        expect.assertions(2);

        const { poke } = await run("docsPlain");

        expect(poke?.["targetConnectionId"]).toBeUndefined();
        expect(JSON.stringify(poke?.["rowsPatch"])).toContain("draft1");
    });

    it("routes a where that narrows through ctx.auth per socket so the draft never reaches it", async () => {
        expect.assertions(3);

        const { delivered, poke, seed } = await run("docsByWhere");

        expect(JSON.stringify(seed.frames)).not.toContain("draft0");
        // Per-socket proxy: diff computed under the restricted identity, so no draft row -> no poke at all.
        expect(poke === undefined || poke["targetConnectionId"] === "c-restricted").toBe(true);
        expect(delivered.join("\n")).not.toContain("draft1");
    });

    it("routes per socket when codegen's rlsMetadata lists a read policy on the table, the policy shape is routed per socket", async () => {
        expect.assertions(2);

        const { delivered, poke } = await run("docsByPolicy", ["docs"]);

        expect(poke === undefined || poke["targetConnectionId"] === "c-restricted").toBe(true);
        expect(delivered.join("\n")).not.toContain("draft1");
    });
});
